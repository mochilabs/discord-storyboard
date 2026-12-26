<script lang="ts">
  import { onMount } from 'svelte';
  import { idOf } from '../engine/names.ts';
  import { app, type Deed } from '../state/editor.svelte.ts';
  import { COLORS, DID, DOING } from './agents.ts';
  import Icon from './Icon.svelte';

  /** Moves on by itself, so that "3분 전" does. */
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 5000);
    return () => clearInterval(timer);
  });
  const crew = $derived(app.crew.map((c) => ({ ...c, here: app.agents.find((a) => a.name === c.name) })));
  const working = $derived(crew.filter((c) => c.here?.busy).length);
  const ago = (at: number) => {
    const minutes = Math.floor((now - at) / 60_000);
    return minutes < 1 ? '방금' : minutes < 60 ? `${minutes}분 전` : `${Math.floor(minutes / 60)}시간 전`;
  };
  const what = (d: Deed) => (d.file ? (idOf(d.file) ?? d.file) : '');
  const about = (d: Deed) => (d.file && idOf(d.file) ? app.screens[idOf(d.file)!]?.title : undefined);
  const there = (d: Deed) => Boolean(d.file && d.file in app.project.files);
</script>

<section aria-label="에이전트">
  <header>
    <h2>에이전트</h2>
    <span>{crew.length ? (working ? `${working}명 일하는 중` : '모두 쉬는 중') : ''}</span>
    <button class="icon-btn" aria-label="에이전트 패널 닫기" title="닫기" onclick={() => (app.crewOpen = false)}><Icon name="close" /></button>
  </header>
  {#each crew as c (c.name)}
    {@const [last, ...before] = c.deeds}
    <article style:--agent={COLORS[c.color]}>
      <div class="who">
        <i class={{ busy: c.here?.busy }}></i><b class="cut">{c.name}</b>
        {#if c.here}<button class="btn agent" aria-pressed={app.following === c.name} onclick={() => app.follow(c.name)}>{app.following === c.name ? '따라가는 중' : '따라가기'}</button>{/if}
      </div>
      {#if last}
        <button class="now" disabled={!there(last)} onclick={() => app.open(last.file!)}>
          {#if what(last)}<span class="line"><span class="id">{what(last)}</span><span class="cut title">{about(last) ?? ''}</span></span>{/if}
          <span class="line does">{c.here?.busy ? DOING[last.act] : DID[last.act]}{#if last.step && c.here?.busy}<em>{last.step[0]}/{last.step[1]}</em>{:else if !c.here?.busy}<em>{ago(last.at)}</em>{/if}</span>
          {#if last.step && c.here?.busy}<span class="track"><span style:transform="scaleX({last.step[0] / last.step[1]})"></span></span>{/if}
        </button>
      {/if}
      {#if before.length}
        <ol>
          {#each before.slice(0, 30) as d (d.key)}
            <li><button disabled={!there(d)} title={about(d) ?? ''} onclick={() => app.open(d.file!)}>{#if what(d)}<span class="id cut">{what(d)}</span>{/if}<span class="did">{DID[d.act]}{d.times > 1 ? ` ${d.times}번` : ''}</span><time>{ago(d.at)}</time></button></li>
          {/each}
        </ol>
      {/if}
    </article>
  {:else}
    <p>아직 일하는 에이전트가 없어요. Claude가 storyboard MCP로 화면을 만들거나 고치면 여기에 보여요.</p>
  {/each}
</section>

<style>
  section {
    width: 272px;
    height: 100%;
    overflow: auto;
    background: var(--panel);
    border-left: 1px solid var(--line);
  }
  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 6px 0 14px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  h2 {
    margin: 0;
    font-size: 13px;
  }
  header span {
    flex: 1;
    font-size: 12px;
    color: var(--muted);
  }
  p {
    margin: 16px 14px;
    color: var(--muted);
  }
  article {
    padding: 12px 14px;
  }
  article + article {
    border-top: 1px solid var(--line);
  }
  .who {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 26px;
  }
  .who b {
    flex: 1;
  }
  .who i {
    width: 9px;
    height: 9px;
    flex: none;
    border-radius: 50%;
    box-shadow: inset 0 0 0 2px var(--agent);
  }
  .who i.busy {
    background: var(--agent);
  }
  .agent {
    height: 24px;
    padding: 0 8px;
    font-size: 12px;
  }
  .agent[aria-pressed='true'] {
    background: var(--agent);
    border-color: var(--agent);
    color: #fff;
  }
  .now {
    display: block;
    width: 100%;
    margin-top: 6px;
    padding: 8px 10px;
    text-align: left;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
  }
  .now:disabled {
    opacity: 1;
  }
  .line {
    display: flex;
    align-items: baseline;
    gap: 6px;
  }
  .title {
    color: var(--muted);
  }
  .does em {
    margin-left: auto;
    font-style: normal;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .track {
    display: block;
    height: 3px;
    margin-top: 6px;
    border-radius: 2px;
    overflow: hidden;
    background: var(--hover);
  }
  .track span {
    display: block;
    height: 100%;
    background: var(--agent);
    transform-origin: left;
    transition: transform 200ms var(--ease-out);
  }
  ol {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
  }
  li button {
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    padding: 3px 10px;
    text-align: left;
    border-radius: 5px;
    font-size: 12.5px;
  }
  li button:disabled {
    opacity: 1;
  }
  .did {
    flex: 1 0 auto;
  }
  time {
    flex: none;
    font-size: 11.5px;
    color: var(--muted);
  }
  @media (hover: hover) {
    li button:not(:disabled):hover {
      background: var(--hover);
    }
    .now:not(:disabled):hover {
      border-color: var(--agent);
    }
  }
</style>
