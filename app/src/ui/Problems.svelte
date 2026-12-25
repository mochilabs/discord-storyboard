<script lang="ts">
  import { idOf } from '../engine/names.ts';
  import { canCreate, type Row } from '../state/board.ts';
  import { app } from '../state/editor.svelte.ts';
  import Icon from './Icon.svelte';

  const errors = $derived(app.rows.filter((r) => r.level === 'error').length);
  const warnings = $derived(app.rows.length - errors);
  const words = $derived(app.rows.length ? [errors && `오류 ${errors}개`, warnings && `경고 ${warnings}개`].filter(Boolean).join(', ') : '문제가 없어요.');
  const go = (r: Row) => app.open(r.file, { focus: true, ...(r.line ? { line: r.line } : {}) });
</script>

<section aria-label="문제">
  <button class="sum" aria-expanded={app.problemsOpen} onclick={() => (app.problemsOpen = !app.problemsOpen)} disabled={!app.rows.length && !app.problemsOpen}>
    {#if errors}<span class="bad"><Icon name="error" size={14} /></span>{:else if warnings}<span class="warn"><Icon name="warning" size={14} /></span>{/if}{words}
  </button>
  {#if app.problemsOpen && app.rows.length}
    <ul>
      {#each app.rows as r, i (i)}
        <li>
          <button onclick={() => go(r)}>
            <span class={r.level === 'error' ? 'bad' : 'warn'}><Icon name={r.level} size={14} /></span>
            <span class="id">{idOf(r.file) ?? r.file}</span><span class="cut" title={r.message}>{r.message}</span>
            {#if r.line}<span class="line">{r.line}번째 줄</span>{/if}
          </button>
          {#if r.missing && canCreate(app.project, r.missing)}<button class="btn" onclick={() => app.add(r.missing!, 'message', { open: false }).catch((e) => app.fail(e))}>{r.missing} 화면 만들기</button>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section {
    flex: none;
    border-top: 1px solid var(--line);
    background: var(--panel);
  }
  .sum {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 28px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .sum:disabled {
    opacity: 1;
    color: var(--muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0 6px 6px;
    max-height: 180px;
    overflow: auto;
  }
  li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  li > button:first-child {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 6px;
    border-radius: 5px;
    text-align: left;
  }
  li > button:first-child:hover {
    background: var(--hover);
  }
  li .btn {
    height: 22px;
  }
  .bad {
    color: var(--bad);
  }
  .warn {
    color: var(--warn);
  }
  .line {
    margin-left: auto;
    color: var(--muted);
    white-space: nowrap;
  }
</style>
