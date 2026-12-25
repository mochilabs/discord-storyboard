<script lang="ts">
  import { FLOW, SHARED, idOf } from '../engine/names.ts';
  import { app } from '../state/editor.svelte.ts';
  import Icon from './Icon.svelte';

  let query = $state('');
  let at = $state(0);
  let back: HTMLElement | null = null;

  /** The words people can read on a screen, so it can be found by a button's text. */
  const wordsOn = (tree: any): string => [tree?.label, tree?.placeholder, tree?.content, ...(tree?.components ?? []).map(wordsOn), tree?.accessory && wordsOn(tree.accessory)].filter(Boolean).join(' ');
  const all = $derived(
    app.recentFiles.map((file) => {
      const id = idOf(file);
      const s = id ? app.screens[id] : undefined;
      const about = file === FLOW ? '명령 연결' : file === SHARED ? '같이 쓰는 값' : (s?.title ?? '');
      const commands = app.commands.filter((c) => c.to === id).map((c) => c.name);
      return { file, name: id ?? file, about, commands, icon: !id ? ('file' as const) : s?.modal ? ('modal' as const) : ('message' as const), text: `${file} ${about} ${commands.join(' ')}`.toLowerCase(), deep: wordsOn(s?.tree).toLowerCase() };
    }),
  );
  const hits = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    const near = all.filter((x) => x.text.includes(q)).sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)));
    return [...near, ...all.filter((x) => !near.includes(x) && x.deep.includes(q))];
  });
  function go(file: string | undefined) {
    if (!file) return;
    back = null;
    app.jumping = false;
    app.open(file, { keep: true, focus: true });
  }
  function show(el: HTMLDialogElement) {
    back = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => back?.focus();
  }
  function keys(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') at = Math.min(at + 1, hits.length - 1);
    else if (e.key === 'ArrowUp') at = Math.max(at - 1, 0);
    else if (e.key === 'Enter') go(hits[at]?.file);
    else return;
    e.preventDefault();
    queueMicrotask(() => document.getElementById(`jump-${at}`)?.scrollIntoView({ block: 'nearest' }));
  }
</script>

<dialog aria-label="화면으로 가기" {@attach show} onclose={() => (app.jumping = false)} onclick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
  <!-- svelte-ignore a11y_autofocus -->
  <input class="field" autofocus role="combobox" aria-expanded="true" aria-controls="jump-list" aria-activedescendant="jump-{at}" placeholder="화면, 제목, 명령, 버튼 글자로 찾기" bind:value={query} oninput={() => (at = 0)} onkeydown={keys} />
  <ul id="jump-list" role="listbox" aria-label="찾은 화면">
    {#each hits as h, i (h.file)}
      <li id="jump-{i}" role="option" aria-selected={i === at} onclick={() => go(h.file)} onkeydown={() => {}} onpointermove={() => (at = i)}>
        <Icon name={h.icon} /><span class="id">{h.name}</span><span class="about cut">{h.about}</span><span class="cmd cut">{h.commands.join(', ')}</span>
      </li>
    {:else}<li class="none">맞는 화면이 없어요.</li>{/each}
  </ul>
</dialog>

<style>
  dialog {
    width: min(520px, 92vw);
    margin: 12vh auto auto;
    padding: 8px;
    color: inherit;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: var(--shadow);
  }
  dialog::backdrop {
    background: #0000003d;
  }
  .field {
    height: 34px;
  }
  ul {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
    max-height: 50vh;
    overflow: auto;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 8px;
    border-radius: 6px;
    cursor: pointer;
  }
  li[aria-selected='true'] {
    background: var(--accent-soft);
  }
  .about,
  .cmd,
  .none {
    color: var(--muted);
  }
  .about {
    flex: 1;
  }
</style>
