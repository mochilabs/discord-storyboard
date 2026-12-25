<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { css, renderScreen } from '../../../src/index.ts';
  import type { Link } from '../engine/run.ts';
  import { app } from '../state/editor.svelte.ts';
  import Icon from './Icon.svelte';

  type Entry = { key: number; command: string } | { key: number; screen: string; edited: boolean };
  /** Where a press can lead when the code names several situations. */
  interface Choice {
    title: string;
    ways: Array<{ label: string; go: () => void }>;
  }

  let log = $state.raw<Entry[]>([]);
  let modal = $state.raw<{ screen: string; from: number } | undefined>();
  let choice = $state.raw<Choice | undefined>();
  let note = $state('');
  let draft = $state('');
  let at = $state(0);
  let made = 0;
  let list: HTMLElement;
  let box: HTMLInputElement;

  const names = $derived([...new Set(app.commands.map((c) => c.name))]);
  const offered = $derived(draft.startsWith('/') || !draft ? names.filter((n) => n.toLowerCase().includes(draft.trim().toLowerCase())) : []);
  const started = $derived(log.length > 0);

  onMount(() => box.focus());

  function scroll() {
    void tick().then(() => list.scrollTo({ top: list.scrollHeight }));
  }
  function restart() {
    log = [];
    modal = choice = undefined;
    note = draft = '';
    box.focus();
  }

  function run(name: string) {
    const calls = app.commands.filter((c) => c.name === name);
    if (!calls.length) return void (note = `${name || '/'} 명령이 없어요. flow.ts에 적은 명령만 쓸 수 있어요.`);
    draft = '';
    at = 0;
    const go = (to: string) => {
      log = [...log, { key: ++made, command: name }];
      arrive(to);
    };
    pick(
      `${name} 명령의 상황을 골라 주세요`,
      calls.map((c) => ({ label: c.when ?? '보통 때', go: () => go(c.to) })),
    );
  }
  /** One way is taken at once. */
  function pick(title: string, ways: Choice['ways']) {
    note = '';
    choice = undefined;
    if (ways.length === 1) ways[0]!.go();
    else choice = { title, ways };
  }

  /** Discord changes the message in place, or answers with a new one when only one of the two is private. */
  function arrive(screen: string, from?: number) {
    choice = undefined;
    const next = app.screens[screen];
    if (!next) return void (note = `${screen} 화면이 ${app.project.order.includes(screen) ? '아직 그려지지 않았어요. 코드 오류를 고쳐 주세요.' : '없어요. 화면을 만들거나 연결을 고쳐 주세요.'}`);
    if (next.modal) return void (modal = { screen, from: from ?? made });
    modal = undefined;
    const source = log.find((e) => e.key === from);
    const same = source && 'screen' in source && app.screens[source.screen]?.ephemeral === next.ephemeral;
    if (same) log = log.map((e) => (e === source ? { key: e.key, screen, edited: true } : e));
    else log = [...log, { key: ++made, screen, edited: false }];
    if (!same || source === log.at(-1)) scroll();
  }
  function follow(links: Link[], from: number, what: string) {
    if (!links.length) return void (note = `${what}에 아직 갈 화면이 없어요. 속성에서 정할 수 있어요.`);
    pick(
      `${what}의 상황을 골라 주세요`,
      links.map((l) => ({ label: l.when ?? l.to, go: () => arrive(l.to, from) })),
    );
  }

  /** Draws a screen as Discord would, and makes its buttons and menus work. Drawn again whenever its code changes. */
  function live(screen: string, from: number) {
    return (el: HTMLElement) => {
      const s = app.screens[screen];
      if (!s) return;
      const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
      const typed = [...root.querySelectorAll<HTMLInputElement>('.input input, .input textarea')].map((i) => i.value);
      const html = renderScreen({ title: s.title, ephemeral: s.ephemeral, ...(s.modal ? { modal: s.tree as any } : { message: s.tree as any }) }, app.drawing);
      root.innerHTML = `<style>${css}${EXTRA}</style>${html}`;
      const links = (press: string) => s.links.filter((l) => l.press === press);
      const parts = new Map<string, any>();
      const look = (p: any) => {
        if (!p || typeof p !== 'object') return;
        if (p.custom_id) parts.set(p.custom_id, p);
        for (const v of Object.values(p)) for (const c of Array.isArray(v) ? v : [v]) look(c);
      };
      look(s.tree);

      if (s.modal) return form(root, screen, from, typed);
      root.querySelector('.ephemeral .link')?.addEventListener('click', () => (log = log.filter((e) => e.key !== from)));
      for (const b of root.querySelectorAll<HTMLElement>('.btn, .option[data-id]')) {
        const id = b.dataset.id;
        if (b.closest('summary') || b.classList.contains('off') || (!id && !b.title)) continue;
        press(b, () => {
          if (!id) return void (note = `링크를 열어요: ${b.title}`);
          const p = parts.get(id);
          follow(links(id), from, p?.label ? `"${p.label}" 버튼` : '이 버튼');
          b.closest('details')?.removeAttribute('open');
        });
      }
      for (const menu of root.querySelectorAll<HTMLElement>('.select')) {
        const id = menu.dataset.id ?? '';
        const p = parts.get(id);
        if (!p || p.disabled) continue;
        const what = p.placeholder ? `"${p.placeholder}" 메뉴` : '이 메뉴';
        const send = (values: string[]) => {
          const all = links(id);
          const chosen = all.filter((l) => l.option !== undefined && values.includes(l.option));
          follow(chosen.length ? chosen : all.filter((l) => l.option === undefined), from, what);
        };
        const many = (p.max_values ?? 1) > 1;
        const options = [...menu.querySelectorAll<HTMLElement>('.option')];
        // Menus of people, roles and channels are filled by Discord, so any press stands for a choice.
        if (!options.length) press(menu, () => send([]));
        options.forEach((o, i) =>
          press(o, () => {
            if (!many) return (menu.removeAttribute('open'), send([p.options[i].value]));
            o.classList.toggle('is-on');
          }),
        );
        if (many)
          menu.addEventListener('toggle', () => {
            const values = options.flatMap((o, i) => (o.classList.contains('is-on') ? [p.options[i].value] : []));
            if (!(menu as HTMLDetailsElement).open && values.length) send(values);
          });
      }
    };
  }
  function press(el: HTMLElement, run: () => void) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.classList.add('is-live');
    el.onclick = (e) => (e.preventDefault(), run());
    el.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), run());
  }

  /** A form can be typed in, and holds back what Discord would. */
  function form(root: ShadowRoot, screen: string, from: number, typed: string[]) {
    const s = app.screens[screen]!;
    const fields = (s.tree.components ?? []).map((c: any) => ({ label: c.label ?? c.components?.[0]?.label, input: c.component ?? c.components?.[0] })).filter((f: any) => f.input?.type === 4);
    const boxes = [...root.querySelectorAll<HTMLElement>('.input:not(.upload, .color)')].map((el, i) => {
      const { input } = fields[i]!;
      const field = document.createElement(input.style === 2 ? 'textarea' : 'input');
      field.value = typed[i] ?? input.value ?? '';
      field.placeholder = input.placeholder ?? '';
      if (input.max_length) field.maxLength = input.max_length;
      field.setAttribute('aria-label', fields[i]!.label ?? '');
      el.replaceChildren(field);
      return field;
    });
    for (const choice of root.querySelectorAll<HTMLElement>('.choice'))
      press(choice, () => {
        const mark = choice.querySelector('i')!;
        if (mark.classList.contains('radio')) for (const other of choice.parentElement!.querySelectorAll('i')) other.classList.remove('on');
        mark.classList.toggle('on');
      });
    const close = () => (modal = undefined);
    for (const el of root.querySelectorAll<HTMLElement>('.close, .modal-footer .btn:not([data-submit])')) {
      const wrap = el as HTMLElement | SVGElement;
      wrap.addEventListener('click', close);
    }
    const submit = root.querySelector<HTMLElement>('[data-submit]');
    if (submit)
      press(submit, () => {
        for (const [i, box] of boxes.entries()) {
          const { input, label } = fields[i]!;
          const n = box.value.length;
          const why = !n && input.required !== false ? '꼭 채워야 해요.' : n && n < (input.min_length ?? 0) ? `${input.min_length}자 이상 적어 주세요.` : '';
          if (why) return (box.focus(), void (note = `${label ?? '입력칸'}: ${why}`));
        }
        const links = s.links.filter((l) => l.submit);
        if (links.length) follow(links, from, '이 입력창');
        else (close(), (note = '입력창을 보냈어요. 보낸 다음에 갈 화면은 아직 없어요.'));
      });
    boxes[0]?.focus();
  }

  function keys(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') at = Math.min(at + 1, offered.length - 1);
    else if (e.key === 'ArrowUp') at = Math.max(at - 1, 0);
    else if (e.key === 'Enter') run(offered[at] ?? draft.trim());
    else return;
    e.preventDefault();
  }

  const EXTRA = `
    :host { display: block; }
    .dsb { box-shadow: none !important; background: none; padding: 0 !important; width: auto !important; }
    .dsb.modal { background: #242429; padding: 20px !important; }
    .is-live { cursor: pointer; }
    .is-live:hover { filter: brightness(1.15); }
    .is-live:focus-visible, summary:focus-visible { outline: 2px solid #5ab0f2; outline-offset: 2px; }
    .option.is-on { background: #5865f24d; }
    .input input, .input textarea { all: unset; width: 100%; white-space: pre-wrap; overflow-wrap: anywhere; }
    .input textarea { min-height: 70px; }
    .input:focus-within { outline: 2px solid #5ab0f2; }
    .ephemeral .link, .close, .modal-footer .btn { cursor: pointer; }
  `;
</script>

{#snippet answers()}
  {#if choice}
    <div class="choice" role="group" aria-label={choice.title}>
      <span>{choice.title}</span>
      {#each choice.ways as w, i (i)}<button class="btn" onclick={w.go}>{w.label}</button>{/each}
      <button class="btn bare" onclick={() => (choice = undefined)}>취소</button>
    </div>
  {/if}
  {#if note}<p class="note" role="status">{note}<button class="icon-btn" aria-label="안내 닫기" onclick={() => (note = '')}><Icon name="close" size={12} /></button></p>{/if}
{/snippet}

<section class="simulator" aria-label="시뮬레이터">
  <header>
    <h2>시뮬레이터</h2>
    <button class="btn" disabled={!started && !modal} onclick={restart}>처음부터</button>
    <button class="icon-btn" aria-label="시뮬레이터 닫기" title="닫기" onclick={() => (app.simulating = false)}><Icon name="close" /></button>
  </header>
  <div class="chat" bind:this={list} role="log" aria-label="대화">
    {#if !started && !modal && !choice}
      <div class="hello">
        {#if names.length}
          <p>명령을 쓰면 실제 디스코드처럼 화면이 떠요. 버튼과 메뉴도 눌러 보세요.</p>
          {#each names as n (n)}<button class="btn" onclick={() => run(n)}>{n}</button>{/each}
        {:else}<p>아직 명령이 없어요. flow.ts에 command('/이름', '화면')을 적어 주세요.</p>{/if}
      </div>
    {/if}
    {#each log as e (e.key)}
      {#if 'command' in e}
        <p class="used"><b>나</b> 님이 <b class="cmd">{e.command}</b> 명령을 썼어요.</p>
      {:else}
        <div class="message">
          {#key e.screen}<div {@attach live(e.screen, e.key)}></div>{/key}
          <button class="where" title="코드와 그림에서 보기" onclick={() => app.show(e.screen)}><span class="id">{e.screen}</span>{e.edited ? ' (바뀜)' : ''}</button>
        </div>
      {/if}
    {/each}
  </div>
  {#if !modal}{@render answers()}{/if}
  <div class="type">
    {#if draft && offered.length}
      <ul id="sim-commands" role="listbox" aria-label="명령">
        {#each offered as n, i (n)}<li role="option" id="sim-{i}" aria-selected={i === at} onpointerdown={(ev) => (ev.preventDefault(), run(n))}>{n}</li>{/each}
      </ul>
    {/if}
    <input bind:this={box} bind:value={draft} oninput={() => (at = 0)} onkeydown={keys} placeholder="/ 를 눌러 명령 쓰기" aria-label="명령 쓰기" role="combobox" aria-expanded={Boolean(draft && offered.length)} aria-controls="sim-commands" aria-activedescendant="sim-{at}" autocomplete="off" spellcheck="false" />
  </div>
  {#if modal}
    <div class="over" role="dialog" aria-modal="true" aria-label="입력창" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (modal = undefined))}>
      <div class="stack">
        {#key modal}<div class="form" {@attach live(modal.screen, modal.from)}></div>{/key}
        {@render answers()}
      </div>
    </div>
  {/if}
</section>

<style>
  /* This panel stands for Discord itself, so it keeps Discord's dark whatever the editor around it is. */
  section {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 400px;
    flex: none;
    height: 100%;
    color-scheme: dark;
    color: #dfe0e4;
    background: #1a1a1e;
    border-left: 1px solid var(--line);
    --hover: #2c2d33;
    --raised: #2a2b30;
    --line: #3a3b41;
    --text: #fff;
    --muted: #a3a5ad;
    --accent: #5ab0f2;
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    flex: none;
    padding: 0 6px 0 14px;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 13px;
  }
  header .btn {
    height: 24px;
  }
  .chat {
    flex: 1;
    overflow: auto;
    padding: 14px;
  }
  .hello {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .hello p {
    width: 100%;
    margin: 0 0 6px;
    color: var(--muted);
  }
  .used {
    margin: 14px 0 6px;
    font-size: 12.5px;
    color: var(--muted);
  }
  .used:first-child {
    margin-top: 0;
  }
  .used b {
    color: #dfe0e4;
  }
  .used .cmd {
    color: #8ea1f7;
  }
  .message {
    margin-bottom: 14px;
  }
  .where {
    margin-top: 4px;
    color: var(--muted);
    font-size: 12px;
  }
  .where:hover {
    color: var(--accent);
    text-decoration: underline;
  }
  .choice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 10px 14px;
    border-top: 1px solid var(--line);
  }
  .choice span {
    width: 100%;
    font-weight: 600;
  }
  .note {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 14px 8px;
    padding: 6px 4px 6px 10px;
    border-radius: 8px;
    background: #3b2f16;
    color: #ffdf9e;
    font-size: 12.5px;
  }
  .note .icon-btn {
    margin-left: auto;
    color: inherit;
  }
  .type {
    position: relative;
    padding: 0 14px 14px;
  }
  .type input {
    width: 100%;
    height: 40px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #222327;
  }
  .type input::placeholder {
    color: var(--muted);
    opacity: 1;
  }
  ul {
    position: absolute;
    left: 14px;
    right: 14px;
    bottom: 60px;
    margin: 0;
    padding: 4px;
    list-style: none;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--raised);
  }
  li {
    padding: 6px 10px;
    border-radius: 5px;
    cursor: pointer;
  }
  li[aria-selected='true'] {
    background: var(--hover);
  }
  .over {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    place-items: center;
    padding: 12px;
    overflow: auto;
    background: #000000b3;
  }
  .stack {
    width: 100%;
  }
  /* Under the form, on a ground of their own: what to do next must not lie behind it. */
  .stack .choice {
    margin-top: 8px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #1a1a1e;
  }
  .stack .note {
    margin: 8px 0 0;
  }
  @container side (max-width: 719px) {
    section {
      position: absolute;
      z-index: 16;
      inset: 0 0 0 auto;
      max-width: 100%;
      box-shadow: var(--shadow);
    }
  }
</style>
