<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './state/editor.svelte.ts';
  import { ACCEPT, PROJECT, projects, receive } from './state/where.ts';
  import Code from './ui/Code.svelte';
  import Crew from './ui/Crew.svelte';
  import Icon from './ui/Icon.svelte';
  import Inspector from './ui/Inspector.svelte';
  import Jump from './ui/Jump.svelte';
  import { shortcuts } from './ui/keys.ts';
  import { COLORS } from './ui/agents.ts';
  import Menu, { openMenu, under } from './ui/Menu.svelte';
  import Picture from './ui/Picture.svelte';
  import Problems from './ui/Problems.svelte';
  import ScreenList from './ui/ScreenList.svelte';
  import Simulator from './ui/Simulator.svelte';

  let width = $state(innerWidth);
  let importer: HTMLInputElement;
  const narrow = $derived(width < 1100);
  const single = $derived(width < 760);

  onMount(() => {
    app.start();
    if (innerWidth < 1100) app.listOpen = false;
    const off = shortcuts(window);
    const last = () => app.send();
    window.addEventListener('pagehide', last);
    window.addEventListener('blur', last);
    return () => {
      off();
      window.removeEventListener('pagehide', last);
      window.removeEventListener('blur', last);
    };
  });

  // On a narrow window the list lies over the page and leaves once a screen is chosen.
  let seen: string | undefined;
  $effect(() => {
    const { active } = app;
    if (narrow && seen !== undefined && seen !== active && !app.naming) app.listOpen = false;
    seen = active;
  });

  const tried = (work: Promise<void>) => void work.catch((e) => app.fail(e));
  const exports = () => [
    { label: '모든 흐름을 PDF로 저장', icon: 'gallery' as const, run: () => tried(app.exportPdf()) },
    ...[...new Set(app.commands.map((c) => c.name))].map((name) => ({ label: `${name} 명령을 zip으로 받기`, icon: 'command' as const, run: () => tried(app.exportCommand(name)) })),
    { label: '이 화면 코드 복사', icon: 'code' as const, run: () => tried(app.copyBotCode()) },
    { label: '모든 화면을 bot 폴더에 저장', icon: 'file' as const, run: () => tried(app.exportBot()) },
  ];
  function act() {
    const run = app.notice?.action?.run;
    app.notice = undefined;
    run?.();
  }

  /** A file is a project of its own: what is open here stays as it is. */
  const read = (file: File | null | undefined) => file && tried(receive(file).then((name) => app.leave(name)));
  async function projectMenu(at: { x: number; y: number }) {
    const { projects: all, only } = await projects();
    openMenu(at, [
      ...all.filter((p) => p.name !== PROJECT).slice(0, 6).map((p) => ({ label: `${p.name} 열기`, run: () => tried(app.leave(p.name)) })),
      ...(only === undefined ? [{ label: '파일 열기', run: () => importer.click() }] : []),
      { label: '.dstory 파일로 저장', run: () => tried(app.exportFile()) },
      ...(only === undefined ? [{ label: '프로젝트 닫기', run: () => tried(app.leave()) }] : []),
    ]);
  }

  function drag(e: PointerEvent, set: (x: number) => void) {
    const bar = e.currentTarget as HTMLElement;
    bar.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    const move = (m: PointerEvent) => set(m.clientX);
    const up = () => {
      bar.removeEventListener('pointermove', move);
      document.body.classList.remove('resizing');
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('lostpointercapture', up, { once: true });
  }
  let work: HTMLElement;
  const setList = (x: number) => (app.sizes.list = Math.min(360, Math.max(180, x)));
  const setPicture = (x: number) => {
    const r = work.getBoundingClientRect();
    app.sizes.picture = Math.min(0.75, Math.max(0.25, (r.right - x) / r.width));
  };
</script>

<svelte:head><title>{PROJECT}</title></svelte:head>
<svelte:window
  bind:innerWidth={width}
  ondragover={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()}
  ondrop={(e) => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    read(e.dataTransfer.files[0]);
  }}
  onpointerdowncapture={(e) => (e.target as Element).closest?.('.agent') || app.touch()}
  onbeforeunload={(e) => app.unsaved.size && !app.connected && e.preventDefault()}
/>

<div class={['app', { narrow, single }]}>
  <header>
    <button class="icon-btn" title="목록 보기 (Ctrl+B)" aria-label="화면 목록" aria-expanded={app.listOpen} onclick={() => (app.listOpen = !app.listOpen)}><Icon name="list" /></button>
    <button class="btn bare project" aria-haspopup="menu" title="다른 프로젝트 열기, 저장, 닫기" onclick={(e) => tried(projectMenu(under(e.currentTarget)))}><b class="cut">{PROJECT}</b><Icon name="down" size={12} /></button>
    <button class="btn find" onclick={() => (app.jumping = true)}><Icon name="search" /><span>화면으로 가기</span><kbd>Ctrl+P</kbd></button>
    {#if !single}
      <div class="panes" role="group" aria-label="패널">
        <button class="btn" aria-pressed={app.showCode} title="코드 칸 껐다 켜기" onclick={() => app.toggle('code')}><Icon name="code" />코드</button>
        <button class="btn" aria-pressed={app.showPicture} title="디자인 칸 껐다 켜기" onclick={() => app.toggle('picture')}><Icon name="gallery" />디자인</button>
      </div>
    {:else}
      <div class="panes" role="group" aria-label="보기">
        <button class="btn" aria-pressed={app.pane === 'code'} onclick={() => (app.pane = 'code')}>코드</button>
        <button class="btn" aria-pressed={app.pane === 'picture'} onclick={() => (app.pane = 'picture')}>디자인</button>
      </div>
    {/if}
    <button class="btn crew" aria-pressed={app.crewOpen} aria-label="에이전트" title="에이전트들이 하는 일 보기" onclick={() => (app.crewOpen = !app.crewOpen)}>{#if app.agents.length}<span class="dots">{#each app.agents.slice(0, 4) as a (a.name)}<i style:background={COLORS[a.color]}></i>{/each}</span>{:else}<Icon name="person" />{/if}<span class="word">에이전트</span></button>
    <button class="btn main" aria-haspopup="menu" title="흐름을 PDF로, 화면을 discord.js 코드로 저장해요." onclick={(e) => openMenu(under(e.currentTarget), exports())}>내보내기</button>
    <span class={['saved', { bad: app.loaded && !app.connected }]} role="status">{!app.loaded ? '여는 중' : !app.connected ? '서버와 끊겼어요. 고친 코드는 이 창에 있어요.' : app.unsaved.size ? '저장하는 중' : '저장됨'}</span>
    <input type="file" hidden accept={ACCEPT} bind:this={importer} onchange={() => (read(importer.files?.[0]), (importer.value = ''))} />
  </header>

  <main>
    {#if app.listOpen}
      {#if narrow}<div class="shade" role="presentation" onclick={() => (app.listOpen = false)}></div>{/if}
      <div class="list" style:width="{app.sizes.list}px"><ScreenList /></div>
      {#if !narrow}<div class="bar" role="presentation" onpointerdown={(e) => drag(e, setList)}></div>{/if}
    {/if}
    <div class="work" bind:this={work}>
      <div class={['pane', { off: single ? app.pane !== 'code' : !app.showCode }]} style:flex={single || !app.showPicture ? '1 1 0' : `${1 - app.sizes.picture} 1 0`}><Code /></div>
      <div class={['bar', { off: single || !app.showCode || !app.showPicture }]} role="presentation" onpointerdown={(e) => drag(e, setPicture)}></div>
      <div class={['pane side', { off: single ? app.pane !== 'picture' : !app.showPicture }]} style:flex={single || !app.showCode ? '1 1 0' : `${app.sizes.picture} 1 0`}>
        <div class="panels">
          <div class="grow"><Picture /></div>
          {#if app.selected}<Inspector />{/if}
          {#if app.simulating}<Simulator />{/if}
        </div>
      </div>
    </div>
    {#if app.crewOpen}<div class="side-crew"><Crew /></div>{/if}
  </main>
  <Problems />
</div>

{#if app.jumping}<Jump />{/if}
<Menu />
<div class="notices" role={app.notice?.bad ? 'alert' : 'status'}>
  {#if app.notice}
    {#key app.notice}
      <div class={['notice', { bad: app.notice.bad }]} role="group" onpointerenter={() => app.holdNotice(true)} onpointerleave={() => app.holdNotice(false)} onfocusin={() => app.holdNotice(true)} onfocusout={() => app.holdNotice(false)}>
        <span>{app.notice.text}</span>
        {#if app.notice.action}<button class="act" onclick={act}>{app.notice.action.label}</button>{/if}
        <button class="icon-btn" aria-label="알림 닫기" onclick={() => (app.notice = undefined)}><Icon name="close" size={14} /></button>
      </div>
    {/key}
  {/if}
</div>

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 40px;
    flex: none;
    padding: 0 8px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .project {
    max-width: 220px;
    padding: 0 6px;
  }
  .find {
    margin: 0 auto;
    min-width: 0;
    width: 280px;
    justify-content: flex-start;
    color: var(--muted);
    overflow: hidden;
  }
  .find kbd {
    margin-left: auto;
  }
  .saved {
    font-size: 12.5px;
    color: var(--muted);
    min-width: 60px;
    text-align: right;
  }
  .saved.bad {
    color: var(--bad);
    font-weight: 600;
  }
  main {
    overflow: clip;
    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
  }
  .list {
    flex: none;
  }
  .narrow .list {
    position: absolute;
    z-index: 30;
    top: 0;
    bottom: 0;
    left: 0;
    box-shadow: var(--shadow);
    transition: transform 180ms var(--ease-out);
    @starting-style {
      transform: translateX(-100%);
    }
  }
  .shade {
    position: absolute;
    inset: 0;
    z-index: 29;
    background: #00000038;
  }
  .work {
    display: flex;
    flex: 1;
    min-width: 0;
  }
  .pane {
    min-width: 0;
    height: 100%;
  }
  /* The panels stand beside the picture while it keeps room to be read. Then the properties go below it, and the simulator over it. */
  .side {
    container: side / inline-size;
    overflow: clip;
  }
  .panels {
    position: relative;
    display: flex;
    height: 100%;
  }
  .grow {
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  @container side (max-width: 571px) {
    .panels {
      flex-direction: column;
    }
  }
  @container side (max-width: 971px) {
    .grow:has(~ :global(.simulator)) ~ :global(aside) {
      display: none;
    }
  }
  .off {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
    width: 100%;
  }
  .bar {
    position: relative;
    width: 1px;
    flex: none;
    background: var(--line);
    cursor: col-resize;
    touch-action: none;
  }
  .bar::after {
    content: '';
    position: absolute;
    inset: 0 -4px;
    z-index: 5;
  }
  .bar:hover::after {
    background: color-mix(in oklab, var(--accent) 35%, transparent);
  }
  :global(body.resizing iframe) {
    pointer-events: none;
  }
  .panes {
    display: flex;
    gap: 2px;
  }
  .side-crew {
    flex: none;
  }
  .narrow .side-crew {
    position: absolute;
    z-index: 28;
    top: 0;
    bottom: 0;
    right: 0;
    box-shadow: var(--shadow);
  }
  .dots {
    display: flex;
    gap: 3px;
  }
  .dots i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .narrow .word {
    display: none;
  }
  .crew[aria-pressed='true'],
  .panes [aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .single .find span,
  .single .find kbd {
    display: none;
  }
  .single .find {
    width: auto;
    margin: 0 auto 0 0;
  }
  .notices {
    position: fixed;
    z-index: 60;
    left: 50%;
    bottom: 40px;
    transform: translateX(-50%);
    max-width: min(640px, 94vw);
  }
  .notice {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 6px 6px 14px;
    border-radius: 10px;
    background: light-dark(#23262d, #e6e8ec);
    color: light-dark(#f3f4f7, #1d2027);
    box-shadow: var(--shadow);
    transition: opacity 150ms ease;
    @starting-style {
      opacity: 0;
    }
  }
  .notice.bad {
    background: light-dark(#8a1c16, #ffc9c4);
  }
  .act {
    font-weight: 700;
    white-space: nowrap;
    padding: 4px 8px;
    border-radius: 6px;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .notice .icon-btn {
    color: inherit;
  }
  .notice .icon-btn:hover,
  .act:hover {
    background: #8884;
    color: inherit;
  }
  @media (prefers-reduced-motion: reduce) {
    .narrow .list {
      transition: none;
    }
  }
</style>
