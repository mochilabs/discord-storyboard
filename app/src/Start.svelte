<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { badProjectName, freeProjectName } from './engine/project.ts';
  import type { ProjectInfo } from './engine/protocol.ts';
  import { Refusal } from './engine/source.ts';
  import { ACCEPT, addressOf, ask, projects, receive } from './state/where.ts';
  import Icon from './ui/Icon.svelte';
  import Menu, { openMenu, under } from './ui/Menu.svelte';

  let list = $state.raw<ProjectInfo[]>();
  let notice = $state.raw<{ text: string; bad?: boolean; undo?: () => void }>();
  let picker: HTMLInputElement;
  /** The form for a new project, or for the name of one there is. */
  let form = $state<{ name: string; was?: string; blank: boolean; said?: string }>();
  const taken = $derived((list ?? []).map((p) => p.name).filter((n) => n !== form?.was));
  const why = $derived(form && (form.said ?? (form.name ? badProjectName(form.name.trim().normalize('NFC'), taken) : undefined)));

  async function load() {
    const { projects: found, only } = await projects();
    if (only !== undefined) return location.replace(addressOf(only));
    list = found;
  }
  const tried = (work: Promise<unknown>) =>
    void work.catch((error) => {
      if (!(error instanceof Refusal)) console.error(error);
      notice = { text: error instanceof Refusal ? error.message : '처리하지 못했어요. 다시 해 주세요.', bad: true };
    });
  onMount(() => {
    const gone = new URLSearchParams(location.search).get('gone');
    if (gone) {
      notice = { text: `${gone} 프로젝트가 없어요. 지웠거나 이름이 바뀌었을 수 있어요.`, bad: true };
      history.replaceState(null, '', '/');
    }
    tried(load());
  });

  function ask4Name(was?: string) {
    form = { name: was ?? (list?.length ? '' : '내 봇'), was, blank: false };
    void tick().then(() => document.querySelector<HTMLInputElement>('.form input')?.select());
  }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!form) return;
    const name = form.name.trim();
    if (!name || why) return;
    try {
      if (form.was !== undefined) {
        await ask('projects/rename', { name: form.was, to: name });
        form = undefined;
        await load();
      } else location.href = addressOf((await ask('projects/create', { name, from: form.blank ? 'blank' : 'example' })).name);
    } catch (error) {
      if (form) form.said = (error as Error).message;
    }
  }
  async function erase(name: string) {
    const { kept } = await ask('projects/delete', { name });
    notice = { text: `${name} 프로젝트를 지웠어요.`, undo: () => tried(ask('projects/restore', { name: kept }).then(load)) };
    await load();
  }
  const take = async (file: File | null | undefined) => {
    if (file) location.href = addressOf(await receive(file));
  };

  const WORDS = new Intl.RelativeTimeFormat('ko', { numeric: 'auto' });
  function ago(at: number): string {
    const seconds = (at - Date.now()) / 1000;
    for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]] as const) if (-seconds >= size) return WORDS.format(Math.ceil(seconds / size), unit);
    return '방금';
  }
</script>

<svelte:head><title>프로젝트</title></svelte:head>
<svelte:window
  onfocus={() => list && tried(load())}
  ondragover={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()}
  ondrop={(e) => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    tried(take(e.dataTransfer.files[0]));
  }}
/>

{#snippet naming()}
  <form class="form" onsubmit={submit}>
    <div class="line">
      <!-- svelte-ignore binding_property_non_reactive -->
      <input class="field" aria-label="프로젝트 이름" placeholder="프로젝트 이름 (예: 음악봇)" bind:value={form!.name} oninput={() => form && (form.said = undefined)} onkeydown={(e) => e.key === 'Escape' && (form = undefined)} aria-invalid={Boolean(why)} aria-describedby="why" autocomplete="off" spellcheck="false" />
      <button class="btn main" disabled={!form!.name.trim() || Boolean(why)}>{form!.was === undefined ? '만들기' : '바꾸기'}</button>
      <button class="btn" type="button" onclick={() => (form = undefined)}>취소</button>
    </div>
    <p id="why" class="why" role="status">{why ?? ''}</p>
    {#if form!.was === undefined}
      <div class="kinds" role="radiogroup" aria-label="처음 내용">
        <label><input type="radio" name="kind" checked={!form!.blank} onchange={() => (form!.blank = false)} />예시 화면 네 개로 시작하기</label>
        <label><input type="radio" name="kind" checked={form!.blank} onchange={() => (form!.blank = true)} />빈 프로젝트</label>
      </div>
    {/if}
  </form>
{/snippet}

<main>
  <header>
    <h1>프로젝트</h1>
    <button class="btn" onclick={() => picker.click()}>파일 열기</button>
    <button class="btn main" onclick={() => ask4Name()}><Icon name="plus" />새 프로젝트</button>
    <input type="file" hidden accept={ACCEPT} bind:this={picker} onchange={() => (tried(take(picker.files?.[0])), (picker.value = ''))} />
  </header>
  {#if form && form.was === undefined}{@render naming()}{/if}
  {#if list}
    <ul>
      {#each list as p (p.name)}
        <li>
          {#if form?.was === p.name}
            {@render naming()}
          {:else}
            <a href={addressOf(p.name)}><b class="cut">{p.name}</b><span>화면 {p.screens}개</span><span>{ago(p.changed)}{p.windows ? ', 열려 있음' : ''}</span></a>
            <button class="icon-btn" title="더 보기" aria-label="{p.name} 더 보기" aria-haspopup="menu" onclick={(e) => openMenu(under(e.currentTarget), [{ label: '새 창에서 열기', run: () => window.open(addressOf(p.name)) }, { label: '이름 바꾸기', run: () => ask4Name(p.name) }, { label: '지우기', run: () => tried(erase(p.name)) }])}><Icon name="more" /></button>
          {/if}
        </li>
      {:else}
        <li class="none">아직 프로젝트가 없어요. 새로 만들거나, 받은 .dstory 파일을 여기에 끌어다 놓으세요.</li>
      {/each}
    </ul>
  {/if}
</main>
<Menu />
{#if notice}
  <div class={['notice', { bad: notice.bad }]} role={notice.bad ? 'alert' : 'status'}>
    <span>{notice.text}</span>
    {#if notice.undo}<button class="act" onclick={() => (notice?.undo?.(), (notice = undefined))}>되돌리기</button>{/if}
    <button class="icon-btn" aria-label="알림 닫기" onclick={() => (notice = undefined)}><Icon name="close" size={14} /></button>
  </div>
{/if}

<style>
  main {
    height: 100%;
    overflow: auto;
    padding: clamp(20px, 9vh, 96px) 16px 80px;
  }
  main > * {
    max-width: 640px;
    margin-inline: auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 14px;
  }
  h1 {
    flex: 1;
    margin: 0;
    font-size: 20px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin-block: 0;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    overflow: hidden;
  }
  li {
    display: flex;
    align-items: center;
    padding-right: 8px;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  li:hover {
    background: var(--hover);
  }
  a {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: 14px;
    padding: 12px 14px;
    color: inherit;
    text-decoration: none;
  }
  a b {
    flex: 1;
    font-size: 14px;
    font-weight: 600;
  }
  a span {
    flex: none;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .none {
    padding: 28px 16px;
    justify-content: center;
    text-align: center;
    color: var(--muted);
  }
  .none:hover {
    background: none;
  }
  .form {
    padding: 12px 14px;
    margin-bottom: 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
  }
  li .form {
    flex: 1;
    margin: 0;
    border: 0;
    padding: 8px 6px 8px 14px;
    background: none;
  }
  .line {
    display: flex;
    gap: 6px;
  }
  .why {
    margin: 6px 0 0;
    color: var(--bad);
  }
  .why:empty {
    display: none;
  }
  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
    margin-top: 10px;
  }
  label input {
    margin: 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .notice {
    position: fixed;
    left: 50%;
    bottom: 32px;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: min(640px, 94vw);
    padding: 6px 6px 6px 14px;
    border-radius: 10px;
    background: light-dark(#23262d, #e6e8ec);
    color: light-dark(#f3f4f7, #1d2027);
    box-shadow: var(--shadow);
  }
  .notice.bad {
    background: light-dark(#8a1c16, #ffc9c4);
  }
  .notice .icon-btn {
    color: inherit;
  }
  .act {
    font-weight: 700;
    white-space: nowrap;
    padding: 4px 8px;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  @media (max-width: 480px) {
    a {
      flex-wrap: wrap;
      gap: 2px 12px;
    }
    a b {
      flex-basis: 100%;
    }
  }
</style>
