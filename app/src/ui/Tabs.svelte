<script lang="ts">
  import { idOf } from '../engine/names.ts';
  import { app } from '../state/editor.svelte.ts';
  import Icon from './Icon.svelte';
  import { openMenu, under } from './Menu.svelte';

  let strip: HTMLElement;
  let dragged = $state<string>();
  let line = $state<number>();
  const name = (file: string) => idOf(file) ?? file;
  const icon = (file: string) => (app.errors[file] ? 'error' : idOf(file) === undefined ? 'file' : app.screens[idOf(file)!]?.modal ? 'modal' : 'message');
  const about = (file: string) => [app.screens[idOf(file) ?? '']?.title, file, app.errors[file] && `멈춤: ${app.errors[file].message}`].filter(Boolean).join('\n');

  $effect(() => {
    void app.tabs;
    if (app.active) strip?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  function keys(e: KeyboardEvent) {
    const at = app.tabs.findIndex((t) => t.file === app.active);
    const go = (i: number) => {
      const t = app.tabs[(i + app.tabs.length) % app.tabs.length];
      if (t) app.open(t.file, { keep: t.kept });
      queueMicrotask(() => strip.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
    };
    if (e.key === 'ArrowRight') go(at + 1);
    else if (e.key === 'ArrowLeft') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(-1);
    else if (e.key === 'Delete') (app.close(), go(app.tabs.findIndex((t) => t.file === app.active)));
    else if (e.key === 'F2' && app.active && idOf(app.active)) app.naming = { id: idOf(app.active) };
    else return;
    e.preventDefault();
  }
  function menuOf(file: string, at: { x: number; y: number }) {
    const i = app.tabs.findIndex((t) => t.file === file);
    openMenu(at, [
      { label: '닫기', keys: 'Alt+W', run: () => app.close(file) },
      { label: '다른 탭 닫기', disabled: app.tabs.length < 2, run: () => app.closeOthers(file) },
      ...(idOf(file) ? [{ label: '이름 바꾸기', keys: 'F2', run: () => ((app.listOpen = true), (app.naming = { id: idOf(file) })) }] : []),
      { label: '왼쪽으로 옮기기', disabled: i === 0, run: () => app.moveTab(file, i - 1) },
      { label: '오른쪽으로 옮기기', disabled: i === app.tabs.length - 1, run: () => app.moveTab(file, i + 1) },
    ]);
  }
  function drop() {
    if (dragged !== undefined && line !== undefined) {
      const from = app.tabs.findIndex((t) => t.file === dragged);
      app.moveTab(dragged, line > from ? line - 1 : line);
    }
    dragged = line = undefined;
  }
</script>

<div class="bar">
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="strip" role="tablist" aria-label="열린 파일" bind:this={strip} onkeydown={keys} onwheel={(e) => !e.shiftKey && (strip.scrollLeft += e.deltaY)}>
    {#each app.tabs as { file, kept }, i (file)}
      <div
        class={['tab', { active: app.active === file, preview: !kept, broken: app.errors[file], before: line === i, end: line === i + 1 && i === app.tabs.length - 1 }]}
        role="tab"
        aria-selected={app.active === file}
        aria-controls="code"
        tabindex={app.active === file ? 0 : -1}
        title={about(file)}
        draggable="true"
        ondragstart={(e) => ((dragged = file), e.dataTransfer?.setData('text/plain', file))}
        ondragover={(e) => {
          if (dragged === undefined) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          line = i + (e.clientX > r.left + r.width / 2 ? 1 : 0);
        }}
        ondrop={drop}
        ondragend={() => (dragged = line = undefined)}
        onmousedown={(e) => e.button === 1 && e.preventDefault()}
        onauxclick={(e) => e.button === 1 && app.close(file)}
        onclick={() => app.open(file, { keep: kept })}
        ondblclick={() => app.open(file, { keep: true, focus: true })}
        oncontextmenu={(e) => (e.preventDefault(), menuOf(file, { x: e.clientX, y: e.clientY }))}
        onkeydown={() => {}}
      >
        <Icon name={icon(file)} size={14} /><span class="cut id">{name(file)}</span>
        <button class="icon-btn" tabindex="-1" aria-hidden="true" title="닫기 (Alt+W)" onclick={(e) => (e.stopPropagation(), app.close(file))}><Icon name="close" size={12} /></button>
      </div>
    {/each}
  </div>
  {#if app.tabs.length > 1}
    <button class="icon-btn all" title="열린 파일 모두 보기" aria-label="열린 파일 모두 보기" onclick={(e) => openMenu(under(e.currentTarget), app.tabs.map((t) => ({ label: name(t.file), icon: icon(t.file), run: () => app.open(t.file, { keep: t.kept, focus: true }) })))}><Icon name="down" /></button>
  {/if}
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    height: 36px;
    flex: none;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .strip {
    display: flex;
    flex: 1;
    min-width: 0;
    height: 100%;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tab {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
    min-width: 96px;
    max-width: 180px;
    padding: 0 4px 0 10px;
    border-right: 1px solid var(--line);
    color: var(--muted);
    cursor: pointer;
    user-select: none;
  }
  .tab .id {
    flex: 1;
  }
  .active {
    background: var(--surface);
    color: var(--text);
    box-shadow: inset 0 2px var(--accent);
  }
  .preview .id {
    font-style: italic;
  }
  .broken > :global(svg) {
    color: var(--bad);
  }
  .tab .icon-btn {
    width: 20px;
    height: 20px;
    visibility: hidden;
  }
  .active .icon-btn,
  .tab:hover .icon-btn {
    /* Not `visible`: that would show through a pane that is put away. */
    visibility: inherit;
  }
  .before::before,
  .end::before {
    content: '';
    position: absolute;
    z-index: 1;
    top: 5px;
    bottom: 5px;
    left: -1px;
    width: 2px;
    background: var(--accent);
  }
  .end::before {
    left: auto;
    right: 0;
  }
  .all {
    margin: 0 5px;
  }
</style>
