<script lang="ts">
  import { tick } from 'svelte';
  import { FLOW, SHARED, fileOf } from '../engine/names.ts';
  import { badEmojiName, badId, findRefs } from '../engine/project.ts';
  import { app } from '../state/editor.svelte.ts';
  import { groupsOf, SHARED_SCREENS, UNREACHED } from '../state/board.ts';
  import { emojiUrl } from '../state/where.ts';
  import { COLORS, DOING } from './agents.ts';
  import Icon from './Icon.svelte';
  import { openMenu, under, type Item } from './Menu.svelte';

  let query = $state('');
  let kind = $state<'message' | 'modal'>('message');
  let trashOpen = $state(false);
  let dragged = $state<string>();
  let line = $state<{ id: string; after: boolean }>();
  let tree: HTMLElement;
  let picker: HTMLInputElement;
  let emojiAsk = $state<{ file: File; url: string; name: string; reason?: string }>();
  /** The row that holds the list's one tab stop. */
  let at = $state<string>();

  const match = (...words: string[]) => words.some((w) => w.toLowerCase().includes(query.trim().toLowerCase()));
  const title = (id: string) => app.screens[id]?.title ?? '';
  const shown = $derived(app.project.order.filter((id) => match(id, title(id))));
  const groups = $derived.by(() => {
    if (!app.grouped || new Set(app.commands.map((c) => c.name)).size < 2) return undefined;
    // Looking for a command finds all of its screens.
    return groupsOf(app.project.order, app.commands, app.screens)
      .map((g) => ({ ...g, ids: match(g.name) ? g.ids : g.ids.filter((id) => shown.includes(id)) }))
      .filter((g) => !query || g.ids.length || match(g.name));
  });
  const isCommand = (name: string) => name !== SHARED_SCREENS && name !== UNREACHED;
  const keyOf = (name: string) => `in:${name}`;
  /** Open anyway while something in it is looked for or named. */
  const isShut = (name: string) => Boolean(app.folded[keyOf(name)]) && !query && !groups?.find((g) => g.name === name)?.ids.includes(app.naming?.id ?? app.naming?.after ?? '');
  /** The screens a row can change places with. */
  const beside = (id: string) => groups?.find((g) => g.ids.includes(id))?.ids ?? app.project.order;
  const lineOf = (name: string) => commands.find((c) => c.name === name)?.line ?? 1;
  const foldAll = (shut: boolean) => groups?.forEach((g) => (app.folded[keyOf(g.name)] = shut));
  const listMenu = (): Item[] => [
    ...(groups ? [{ label: '모두 접기', run: () => foldAll(true) }, { label: '모두 펼치기', run: () => foldAll(false) }] : []),
    { label: app.grouped ? '묶지 않고 순서대로 보기' : '명령별로 묶어 보기', run: () => (app.grouped = !app.grouped) },
    { label: '명령 추가', run: () => app.current && app.addCommand(app.current) },
  ];
  const commands = $derived.by(() => {
    const lines = findRefs(app.texts[FLOW] ?? '').refs;
    return app.commands.map((c, i) => ({ ...c, line: lines[i]?.line ?? 1 })).filter((c) => match(c.name, c.to));
  });
  const count = $derived.by(() => {
    const all: Record<string, { errors: string[]; warnings: string[] }> = {};
    for (const r of app.rows) (all[r.file] ??= { errors: [], warnings: [] })[r.level === 'error' ? 'errors' : 'warnings'].push(r.message);
    return all;
  });
  const said = (id: string) => {
    const c = count[fileOf(id)];
    const state = app.errors[fileOf(id)] ? '멈춤' : c?.errors.length ? `오류 ${c.errors.length}개` : c?.warnings.length ? `경고 ${c.warnings.length}개` : '';
    return [id, title(id), app.screens[id]?.modal ? '입력창' : '메시지', state].filter(Boolean).join(', ');
  };
  const stop = $derived(at ?? app.current);

  // Whatever leads to a screen, its row comes into view.
  $effect(() => {
    const id = app.current;
    if (id) void tick().then(() => tree?.querySelector(`[data-row="${CSS.escape(`s:${id}`)}"]`)?.scrollIntoView({ block: 'nearest' }));
  });

  $effect(() => {
    if (app.naming) void tick().then(() => tree?.querySelector<HTMLInputElement>('.naming input')?.select());
  });

  // ---- naming a screen: a new one, or one that exists
  let name = $state('');
  let asked: unknown;
  $effect.pre(() => {
    if (app.naming && app.naming !== asked) name = app.naming.start ?? app.naming.id ?? '';
    asked = app.naming;
  });
  const reason = $derived(app.naming ? (name === '' && !app.naming.id ? undefined : badId(app.project, name.normalize('NFC'), app.naming.id)) : undefined);
  async function commit() {
    const { naming } = app;
    if (!naming || !name || reason) return;
    const id = name.normalize('NFC');
    app.naming = undefined;
    try {
      if (naming.reason !== undefined) await app.restore(naming.start!, { as: id, at: naming.at });
      else if (naming.id) await app.rename(naming.id, id);
      else await app.add(id, kind, { after: naming.after });
      if (naming.id) focusRow(`s:${id}`);
    } catch (error) {
      app.fail(error);
    }
  }
  function nameKeys(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.isComposing) return; // This Enter ends a Korean letter, not the name.
    if (e.key === 'Enter') void commit();
    if (e.key === 'Escape') {
      const back = app.naming?.id ?? app.naming?.after;
      app.naming = undefined;
      if (back) focusRow(`s:${back}`);
    }
  }

  function focusRow(key: string) {
    at = key;
    void tick().then(() => tree?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`)?.focus());
  }

  const menuFor = (id: string): Item[] => [
    { label: '이름 바꾸기', keys: 'F2', run: () => (app.naming = { id }) },
    { label: '제목 고치기', run: () => app.editTitle(id) },
    { label: '복제', run: () => void app.duplicate(id).catch((e) => app.fail(e)) },
    { label: '이 화면을 여는 명령 추가', run: () => app.addCommand(id) },
    { label: '위로 옮기기', keys: 'Alt+↑', disabled: beside(id)[0] === id, run: () => shift(id, -1) },
    { label: '아래로 옮기기', keys: 'Alt+↓', disabled: beside(id).at(-1) === id, run: () => shift(id, 1) },
    { label: '지우기', keys: 'Delete', run: () => erase(id) },
  ];
  const commandMenu = (name: string, line: number): Item[] => [
    { label: '코드 보기', run: () => app.open(FLOW, { line, keep: true, focus: true }) },
    { label: '이 명령의 흐름만 보기', run: () => ((app.view = 'flow'), (app.only = name), (app.showPicture = true)) },
    { label: 'zip으로 받기', run: () => void app.exportCommand(name).catch((e) => app.fail(e)) },
  ];
  function shift(id: string, by: number) {
    const near = beside(id);
    const other = near[near.indexOf(id) + by];
    if (!other) return;
    const rest = app.project.order.filter((o) => o !== id);
    void app.reorder(rest.toSpliced(rest.indexOf(other) + (by > 0 ? 1 : 0), 0, id)).catch((e) => app.fail(e));
    focusRow(`s:${id}`);
  }
  function erase(id: string) {
    const { order } = app.project;
    const next = order[order.indexOf(id) + 1] ?? order[order.indexOf(id) - 1];
    app.remove(id).then(
      () => next && focusRow(`s:${next}`),
      (e) => app.fail(e),
    );
  }

  function keys(e: KeyboardEvent) {
    const rows = [...tree.querySelectorAll<HTMLElement>('[data-row]')];
    const here = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-row]');
    if (!here) return;
    const key = here.dataset.row!;
    const id = key.startsWith('s:') ? key.slice(2) : undefined;
    const i = rows.indexOf(here);
    const go = (el?: HTMLElement) => el && focusRow(el.dataset.row!);
    if (e.altKey && id && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      if (!query) shift(id, e.key === 'ArrowUp' ? -1 : 1);
    } else if (e.ctrlKey || e.metaKey) {
      if (e.code === 'KeyZ' && !e.shiftKey) app.undoLast();
      else return;
    } else if (e.key === 'ArrowDown') go(rows[i + 1]);
    else if (e.key === 'ArrowUp') go(rows[i - 1]);
    else if (e.key === 'Home') go(rows[0]);
    else if (e.key === 'End') go(rows.at(-1));
    else if (e.key === 'ArrowLeft' && here.ariaExpanded === 'true') here.click();
    else if (e.key === 'ArrowLeft') go(rows.slice(0, i).findLast((r) => r.ariaExpanded !== null));
    else if (e.key === 'ArrowRight' && here.ariaExpanded === 'false') here.click();
    else if (e.key === ' ') here.click();
    else if (e.key === 'Enter') here.ariaExpanded === null ? here.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) : here.click();
    else if (id && e.key === 'F2') app.naming = { id };
    else if (id && e.key === 'Delete') erase(id);
    else if (id && ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu')) openMenu(under(here), menuFor(id));
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** A name that has been taken since is asked for again, with the reason. */
  function bring(id: string, at: number) {
    app.restore(id, { at }).catch((e: Error) => {
      if (app.project.order.some((o) => o.toLowerCase() === id.toLowerCase())) app.naming = { start: id, reason: e.message, at };
      else app.fail(e);
    });
  }

  // ---- dragging a row
  function over(e: DragEvent, id: string) {
    if (!dragged || !beside(id).includes(dragged)) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    line = { id, after: e.clientY > r.top + r.height / 2 };
  }
  function drop() {
    if (dragged && line && dragged !== line.id) {
      const rest = app.project.order.filter((id) => id !== dragged);
      void app.reorder(rest.toSpliced(rest.indexOf(line.id) + (line.after ? 1 : 0), 0, dragged)).catch((e) => app.fail(e));
    }
    dragged = line = undefined;
  }

  // ---- emoji
  function pick(files: FileList | null | undefined) {
    const file = files?.[0];
    if (!file) return;
    const base = file.name.replace(/\.\w+$/, '').replace(/\W+/g, '_').slice(0, 32);
    emojiAsk = { file, url: URL.createObjectURL(file), name: /^\w{2,}$/.test(base) ? base : 'emoji' };
    picker.value = '';
    void tick().then(() => document.querySelector<HTMLInputElement>('.emoji-ask input')?.select());
  }
  const emojiReason = $derived(emojiAsk ? (emojiAsk.reason ?? badEmojiName(emojiAsk.name) ?? (emojiAsk.name in app.project.emojis ? `${emojiAsk.name} 이모지가 이미 있어요.` : undefined)) : undefined);
  async function upload() {
    if (!emojiAsk || emojiReason) return;
    const { file, name, url } = emojiAsk;
    try {
      await app.addEmoji(name, file);
      URL.revokeObjectURL(url);
      emojiAsk = undefined;
      app.say({ text: `이모지를 올렸어요. 코드에는 emoji('${name}')처럼 적어요.` });
    } catch (error) {
      if (emojiAsk) emojiAsk.reason = (error as Error).message;
    }
  }
  let emojiId = $state<{ name: string; id: string }>();
  async function saveEmojiId() {
    if (!emojiId) return;
    try {
      await app.emojiOp({ type: 'emoji-id', name: emojiId.name, id: emojiId.id.trim() });
      emojiId = undefined;
    } catch (error) {
      app.fail(error);
    }
  }
  const emojiMenu = (name: string): Item[] => [
    { label: '코드에 넣기', run: () => app.insertEmoji(name) },
    {
      label: '디스코드 ID 정하기',
      run: () => {
        emojiId = { name, id: app.project.emojis[name]?.id ?? '' };
        void tick().then(() => document.querySelector<HTMLInputElement>('.emoji-id input')?.select());
      },
    },
    { label: '지우기', run: () => void app.emojiOp({ type: 'emoji-delete', name }).catch((e) => app.fail(e)) },
  ];
</script>

{#snippet agents(file: string)}
  {#each app.agents.filter((a) => a.file === file) as a (a.name)}<i class="agent" style:background={COLORS[a.color]} title={a.busy ? `${a.name}: ${DOING[a.act]}` : a.name}></i>{/each}
{/snippet}

{#snippet naming()}
  <div class="naming" role="presentation">
    {#if !app.naming?.id && app.naming?.reason === undefined}
      <div class="kinds">
        {#each [['message', '메시지'], ['modal', '입력창']] as const as [value, label] (value)}
          <button class={{ on: kind === value }} aria-pressed={kind === value} onclick={() => ((kind = value), tree.querySelector<HTMLInputElement>('.naming input')?.focus())}><Icon name={value} />{label}</button>
        {/each}
      </div>
    {/if}
    <input class="field id" aria-label="화면 이름" placeholder="화면 이름 (예: queue)" bind:value={name} onkeydown={nameKeys} aria-invalid={Boolean(reason)} aria-describedby="name-reason" autocomplete="off" spellcheck="false" onblur={() => (!name || name === app.naming?.id) && (app.naming = undefined)} />
    <p class="reason" id="name-reason" role="status">{reason ?? app.naming?.reason ?? ''}</p>
  </div>
{/snippet}

{#snippet group(key: string, label: string, add?: { label: string; icon?: 'more'; run: (e: MouseEvent) => void })}
  <div class="head">
    <div class="group" role="treeitem" aria-selected="false" aria-level="1" aria-expanded={!app.folded[key]} data-row="g:{key}" tabindex={stop === `g:${key}` ? 0 : -1} onclick={() => ((app.folded[key] = !app.folded[key]), (at = `g:${key}`))} onkeydown={() => {}}>
      <span class={['arrow', { shut: app.folded[key] }]}><Icon name="down" size={12} /></span>{label}
    </div>
    {#if add}<button class="icon-btn" title={add.label} aria-label={add.label} tabindex="-1" onclick={add.run}><Icon name={add.icon ?? 'plus'} /></button>{/if}
  </div>
{/snippet}

{#snippet screenRow(id: string)}
  {@const c = count[fileOf(id)]}
  <div
    class={['row', { inner: groups, current: app.current === id, before: line?.id === id && !line.after, after: line?.id === id && line.after }]}
    role="treeitem"
    aria-level={groups ? 3 : 2}
    aria-selected={app.current === id}
    aria-label={said(id)}
    data-row="s:{id}"
    tabindex={stop === `s:${id}` || (stop === id && !at) ? 0 : -1}
    title="{id}{title(id) ? `\n${title(id)}` : ''}"
    draggable={!query}
    ondragstart={(e) => ((dragged = id), e.dataTransfer?.setData('text/plain', id))}
    ondragover={(e) => over(e, id)}
    ondrop={drop}
    ondragend={() => (dragged = line = undefined)}
    onclick={() => app.show(id)}
    ondblclick={() => app.open(fileOf(id), { keep: true, focus: true })}
    oncontextmenu={(e) => (e.preventDefault(), focusRow(`s:${id}`), openMenu({ x: e.clientX, y: e.clientY }, menuFor(id)))}
    onkeydown={() => {}}
  >
    <Icon name={app.screens[id]?.modal ? 'modal' : 'message'} /><span class="name cut id">{id}</span><span class="title cut">{title(id)}</span>
  {@render agents(fileOf(id))}
    <span class="state">
      {#if app.errors[fileOf(id)]}<b title={app.errors[fileOf(id)]!.message}>멈춤</b>
      {:else if c?.errors.length}<b title={c.errors.join('\n')}>{c.errors.length}</b>
      {:else if c?.warnings.length}<i title="경고 {c.warnings.length}개&#10;{c.warnings.join('\n')}"></i>{/if}
    </span>
    <button class="icon-btn more" tabindex="-1" aria-hidden="true" title="더 보기" onclick={(e) => (e.stopPropagation(), openMenu(under(e.currentTarget), menuFor(id)))}><Icon name="more" /></button>
  </div>
{/snippet}

<section aria-label="프로젝트">
  <div class="find">
    <span><Icon name="search" /></span>
    <input class="field" type="search" placeholder="화면 찾기" aria-label="화면 찾기" bind:value={query} onkeydown={(e) => e.key === 'Escape' && (query = '')} />
    <button class="btn main" title="화면 만들기 (Alt+N)" aria-label="화면 만들기" onclick={() => (app.naming = { after: app.current })}><Icon name="plus" /></button>
  </div>

  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="tree" role="tree" aria-label="화면 목록" bind:this={tree} onkeydown={keys} onfocusin={(e) => (at = (e.target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row ?? at)}>
    {#if !groups}
      {@render group('commands', '명령', { label: '명령 추가', run: () => app.current && app.addCommand(app.current) })}
      {#if !app.folded.commands}
        {#each commands as c, i (i)}
          <div class="row" role="treeitem" aria-level="2" aria-selected="false" data-row="c:{i}" tabindex={stop === `c:${i}` ? 0 : -1} title={c.when ?? ''} onclick={() => app.open(FLOW, { line: c.line })} ondblclick={() => app.open(FLOW, { line: c.line, keep: true, focus: true })} oncontextmenu={(e) => (e.preventDefault(), openMenu({ x: e.clientX, y: e.clientY }, commandMenu(c.name, c.line)))} onkeydown={() => {}}>
            <Icon name="command" /><span class="cut">{c.name}</span><span class="title cut id">{c.to}</span>
            <button class="icon-btn more" tabindex="-1" aria-hidden="true" title="더 보기" onclick={(e) => (e.stopPropagation(), openMenu(under(e.currentTarget), commandMenu(c.name, c.line)))}><Icon name="more" /></button>
          </div>
        {/each}
      {/if}
    {/if}

    {@render group('screens', `화면 ${app.project.order.length}`, { label: '목록 보기 방식', icon: 'more', run: (e) => openMenu(under(e.currentTarget as Element), listMenu()) })}
    {#if !app.folded.screens}
      {#if app.naming && !app.naming.id && !app.naming.after}{@render naming()}{/if}
      {#each groups ?? [{ name: '', ids: shown }] as g (g.name)}
        {#if groups}
          {@const shut = isShut(g.name)}
          {@const wrong = g.ids.reduce((n, id) => n + (count[fileOf(id)]?.errors.length ?? 0), 0)}
          <div class={['row sub', { holds: shut && app.current && g.ids.includes(app.current) }]} role="treeitem" aria-level="2" aria-selected="false" aria-expanded={!shut} data-row="g:{keyOf(g.name)}" tabindex={stop === `g:${keyOf(g.name)}` ? 0 : -1} title={g.name} onclick={() => ((app.folded[keyOf(g.name)] = !shut), (at = `g:${keyOf(g.name)}`))} oncontextmenu={(e) => isCommand(g.name) && (e.preventDefault(), openMenu({ x: e.clientX, y: e.clientY }, commandMenu(g.name, lineOf(g.name))))} onkeydown={() => {}}>
            <span class={['arrow', { shut }]}><Icon name="down" size={12} /></span><span class="cut">{g.name}</span><span class="many">{g.ids.length || (query ? '' : '함께 쓰는 화면')}</span>
            {#if shut}{#each g.ids as id (id)}{@render agents(fileOf(id))}{/each}{#if wrong}<span class="state"><b title="오류 {wrong}개">{wrong}</b></span>{/if}{/if}
            {#if isCommand(g.name)}<button class="icon-btn more" tabindex="-1" aria-hidden="true" title="더 보기" onclick={(e) => (e.stopPropagation(), openMenu(under(e.currentTarget), commandMenu(g.name, lineOf(g.name))))}><Icon name="more" /></button>{/if}
          </div>
        {/if}
        {#each groups && isShut(g.name) ? [] : g.ids as id (id)}
          {#if app.naming?.id === id}
            {@render naming()}
          {:else}
            {@render screenRow(id)}
          {/if}
          {#if app.naming && !app.naming.id && app.naming.after === id}{@render naming()}{/if}
        {/each}
      {/each}
      {#if !(groups ? groups.length : shown.length)}
        <p class="none">{query ? '맞는 화면이 없어요.' : '화면이 없어요. 위의 더하기 버튼으로 만들어 보세요.'}</p>
      {/if}
      {#if app.naming && !app.naming.id && app.naming.after && !shown.includes(app.naming.after)}{@render naming()}{/if}
    {/if}

    {@render group('files', '파일')}
    {#if !app.folded.files}
      {#each [[FLOW, '명령 연결'], [SHARED, '같이 쓰는 값']] as const as [file, about] (file)}
        <div class={['row', { current: app.active === file }]} role="treeitem" aria-level="2" aria-selected={app.active === file} data-row="f:{file}" tabindex={stop === `f:${file}` ? 0 : -1} onclick={() => app.open(file)} ondblclick={() => app.open(file, { keep: true, focus: true })} onkeydown={() => {}}>
          <Icon name="file" /><span class="name id">{file}</span><span class="title cut">{about}</span>
          {@render agents(file)}
          <span class="state">{#if app.errors[file]}<b title={app.errors[file]!.message}>멈춤</b>{:else if count[file]?.errors.length}<b title={count[file]!.errors.join('\n')}>{count[file]!.errors.length}</b>{/if}</span>
        </div>
      {/each}
    {/if}

    {@render group('emoji', '이모지', { label: '이모지 올리기', run: () => picker.click() })}
    <input type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" bind:this={picker} onchange={() => pick(picker.files)} />
    {#if !app.folded.emoji}
      {#if emojiAsk}
        <div class="emoji-ask naming">
          <div class="pair">
            <img src={emojiAsk.url} alt="" />
            <input class="field id" aria-label="이모지 이름" bind:value={emojiAsk.name} oninput={() => emojiAsk && (emojiAsk.reason = undefined)} aria-invalid={Boolean(emojiReason)} onkeydown={(e) => (e.stopPropagation(), e.key === 'Enter' && !e.isComposing && upload(), e.key === 'Escape' && (emojiAsk = undefined))} />
            <button class="btn main" disabled={Boolean(emojiReason)} onclick={upload}>올리기</button>
          </div>
          <p class="reason" role="status">{emojiReason ?? ''}</p>
        </div>
      {/if}
      {#if emojiId}
        <div class="emoji-id naming">
          <div class="pair">
            <img src={emojiUrl(emojiId.name)} alt="" />
            <input class="field id" aria-label="{emojiId.name} 이모지의 디스코드 ID" placeholder="디스코드 ID (숫자)" inputmode="numeric" bind:value={emojiId.id} onkeydown={(e) => (e.stopPropagation(), e.key === 'Enter' && saveEmojiId(), e.key === 'Escape' && (emojiId = undefined))} />
            <button class="btn main" onclick={saveEmojiId}>저장</button>
          </div>
        </div>
      {/if}
      {#if Object.keys(app.project.emojis).length}
        <div class="emojis" role="group" aria-label="이모지">
          {#each Object.keys(app.project.emojis) as e (e)}
            <button title="{e}{app.project.emojis[e]!.id ? '' : '\n디스코드 ID가 아직 없어요.'}" aria-label={e} onclick={(ev) => openMenu(under(ev.currentTarget), emojiMenu(e))}><img src={emojiUrl(e)} alt="" draggable="false" /></button>
          {/each}
        </div>
      {:else if !emojiAsk}<p class="none">올린 이모지가 없어요.</p>{/if}
    {/if}

    {#if app.project.trash.length}
      <div class="head">
        <div class="group" role="treeitem" aria-level="1" aria-selected="false" aria-expanded={trashOpen} data-row="g:trash" tabindex={stop === 'g:trash' ? 0 : -1} onclick={() => (trashOpen = !trashOpen)} onkeydown={() => {}}>
          <span class={['arrow', { shut: !trashOpen }]}><Icon name="down" size={12} /></span>지운 화면 {app.project.trash.length}개
        </div>
        {#if trashOpen}<button class="btn bare" tabindex="-1" onclick={() => confirm('지운 화면을 모두 비울까요? 다시 되살릴 수 없어요.') && app.emptyTrash().catch((e) => app.fail(e))}>모두 비우기</button>{/if}
      </div>
      {#if trashOpen}
        {#each app.project.trash.toReversed() as d, i (d.id + d.at)}
          <div class="row gone" role="treeitem" aria-level="2" aria-selected="false" data-row="t:{i}" tabindex={stop === `t:${i}` ? 0 : -1} onkeydown={() => {}} ondblclick={() => bring(d.id, d.at)}>
            <Icon name="trash" /><span class="name cut id">{d.id}</span>
            <button class="btn bare" tabindex="-1" onclick={() => bring(d.id, d.at)}>되살리기</button>
          </div>
        {/each}
      {/if}
    {/if}
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--panel);
  }
  .find {
    position: relative;
    display: flex;
    gap: 6px;
    padding: 8px;
  }
  .find > span {
    position: absolute;
    left: 15px;
    top: 14px;
    color: var(--muted);
    pointer-events: none;
  }
  .find input {
    padding-left: 28px;
    border-color: var(--line);
    min-width: 0;
  }
  .find .btn {
    padding: 0;
    width: 28px;
    flex: none;
  }
  .tree {
    flex: 1;
    overflow: auto;
    padding: 0 6px 16px;
  }
  .head {
    display: flex;
    align-items: center;
    margin-top: 10px;
  }
  .group {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    border-radius: 6px;
    font-weight: 600;
    font-size: 12px;
    color: var(--muted);
    cursor: pointer;
    user-select: none;
  }
  .arrow.shut {
    transform: rotate(-90deg);
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 7px;
    height: 28px;
    padding: 0 4px 0 8px;
    border-radius: 6px;
    cursor: pointer;
    user-select: none;
  }
  .row > :global(svg) {
    color: var(--muted);
  }
  .name {
    flex: 0 1 auto;
    max-width: 75%;
  }
  .title {
    flex: 1 1 0;
    color: var(--muted);
    font-size: 12px;
  }
  .current {
    background: var(--accent-soft);
  }
  .row.inner {
    padding-left: 18px;
  }
  .sub {
    gap: 4px;
    margin-top: 2px;
    font-weight: 600;
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--panel);
  }
  .sub.holds {
    background: var(--accent-soft);
  }
  .many {
    flex: 1;
    font-weight: 400;
    font-size: 12px;
    color: var(--muted);
  }
  .row.before::before,
  .row.after::before {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    height: 2px;
    background: var(--accent);
    top: -1px;
  }
  .row.after::before {
    top: auto;
    bottom: -1px;
  }
  .agent {
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: 50%;
  }
  .state b {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--bad);
    background: var(--bad-soft);
    border-radius: 5px;
    padding: 1px 6px;
  }
  .state i {
    display: block;
    width: 7px;
    height: 7px;
    margin: 0 6px;
    border-radius: 50%;
    background: var(--warn);
  }
  .more {
    display: none;
    width: 22px;
    height: 22px;
  }
  @media (hover: hover) {
    .row:hover:not(.current),
    .group:hover {
      background: var(--hover);
    }
    .row:hover .more {
      display: grid;
    }
  }
  .gone .name {
    flex: 1;
    max-width: none;
    color: var(--muted);
  }
  .gone .btn {
    height: 22px;
    color: var(--accent);
  }
  .none {
    margin: 4px 8px;
    color: var(--muted);
    font-size: 12px;
  }
  .naming {
    padding: 4px;
  }
  .naming .reason:empty {
    display: none;
  }
  .kinds {
    display: flex;
    gap: 4px;
    margin-bottom: 4px;
  }
  .kinds button {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 26px;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: var(--muted);
  }
  .kinds .on {
    border-color: var(--accent);
    color: var(--text);
    background: var(--accent-soft);
  }
  .pair {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .pair img {
    width: 28px;
    height: 28px;
    object-fit: contain;
  }
  .emojis {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 0 6px;
  }
  .emojis button {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border-radius: 6px;
  }
  .emojis button:hover {
    background: var(--hover);
  }
  .emojis img {
    width: 22px;
    height: 22px;
    object-fit: contain;
  }
</style>
