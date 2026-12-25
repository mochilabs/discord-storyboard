<script lang="ts">
  import { MAX, measure } from '../../../src/index.ts';
  import type { Kind } from '../engine/change.ts';
  import { app } from '../state/editor.svelte.ts';
  import Icon, { type IconName } from './Icon.svelte';
  import { openMenu } from './Menu.svelte';

  let { onmove, oncancel }: { onmove: (kind: Kind, x: number, y: number, done: boolean) => void; oncancel: () => void } = $props();

  interface Tool {
    kind: Kind;
    name: string;
    icon: IconName;
  }
  const MESSAGE: Tool[] = [
    { kind: 10, name: '글', icon: 'text' },
    { kind: 2, name: '버튼', icon: 'button' },
    { kind: 3, name: '선택 메뉴', icon: 'select' },
    { kind: 9, name: '섹션', icon: 'section' },
    { kind: 14, name: '구분선', icon: 'separator' },
    { kind: 12, name: '그림', icon: 'gallery' },
  ];
  const MESSAGE_MORE: Tool[] = [
    { kind: 5, name: '사용자 메뉴', icon: 'person' },
    { kind: 6, name: '역할 메뉴', icon: 'person' },
    { kind: 8, name: '채널 메뉴', icon: 'list' },
    { kind: 25, name: '메뉴 버튼', icon: 'more' },
    { kind: 24, name: '접는 항목', icon: 'down' },
  ];
  const MODAL: Tool[] = [
    { kind: 'short', name: '한 줄 입력', icon: 'input' },
    { kind: 'long', name: '여러 줄', icon: 'long' },
    { kind: 'select', name: '선택 메뉴', icon: 'select' },
    { kind: 'radio', name: '하나 고르기', icon: 'radio' },
    { kind: 'checks', name: '여러 개', icon: 'checks' },
    { kind: 'file', name: '파일', icon: 'file' },
    { kind: 10, name: '글', icon: 'text' },
  ];
  const MODAL_MORE: Tool[] = [
    { kind: 'check', name: '체크박스', icon: 'checks' },
    { kind: 'users', name: '사용자 메뉴', icon: 'person' },
    { kind: 'roles', name: '역할 메뉴', icon: 'person' },
    { kind: 'channels', name: '채널 메뉴', icon: 'list' },
    { kind: 'color', name: '색 고르기', icon: 'color' },
  ];

  const screen = $derived(app.current ? app.screens[app.current] : undefined);
  // The set follows the current screen. The other can be picked by hand, to drag onto another screen.
  let picked = $state<{ current?: string; modal: boolean }>();
  const modal = $derived(picked && picked.current === app.current ? picked.modal : Boolean(screen?.modal));
  const tools = $derived(modal ? MODAL : MESSAGE);
  const more = $derived(modal ? MODAL_MORE : MESSAGE_MORE);
  const fits = $derived(modal === Boolean(screen?.modal));

  /** What a click would run into, worked out again whenever the screen changes. */
  const blocked = $derived(fits && !app.dragging ? new Map([...tools, ...more].map((t) => [t.kind, app.whyNot(t.kind)])) : new Map<Kind, string | undefined>());
  const used = $derived(screen ? measure((screen.tree.components ?? []) as any, screen.modal) : undefined);
  const meters = $derived(
    used
      ? [
          screen!.modal ? { name: '칸', n: used.fields ?? 0, max: MAX.fields } : { name: '부품', n: used.components, max: MAX.components },
          { name: '글자', n: used.characters, max: MAX.characters },
        ]
      : [],
  );

  let held = $state<Tool & { x: number; y: number; from: { x: number; y: number }; moved: boolean }>();
  function down(e: PointerEvent, tool: Tool) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    held = { ...tool, x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, moved: false };
  }
  function move(e: PointerEvent) {
    if (!held) return;
    held.x = e.clientX;
    held.y = e.clientY;
    held.moved ||= Math.hypot(e.clientX - held.from.x, e.clientY - held.from.y) > 4;
    if (held.moved) onmove(held.kind, e.clientX, e.clientY, false);
  }
  /** The browser sends a click after a drag too: only one of them adds the part. */
  let dragged = false;
  function up(e: PointerEvent) {
    const was = held;
    held = undefined;
    dragged = Boolean(was?.moved);
    if (was?.moved) onmove(was.kind, e.clientX, e.clientY, true);
  }
  function cancel() {
    if (held?.moved) oncancel();
    held = undefined;
  }
  function add(kind: Kind) {
    if (dragged) return void (dragged = false);
    const why = app.whyNot(kind);
    if (why) app.say({ text: why });
    else void app.addPart(kind);
  }
</script>

<svelte:window onkeydowncapture={(e) => e.key === 'Escape' && held && (cancel(), (dragged = true), e.stopPropagation())} />

<div class="dock">
  {#if meters.length}
    <div class="meters" aria-label="{app.current} 화면이 쓴 양">
      <span class="id">{app.current}</span>
      {#each meters as m (m.name)}
        <span class={{ near: m.n > m.max * 0.8, over: m.n > m.max }}>{m.name} {m.n.toLocaleString()}/{m.max.toLocaleString()}</span>
      {/each}
    </div>
  {/if}
  <div class="bar">
    <div class="kinds" role="group" aria-label="부품 종류">
      <button aria-pressed={!modal} onclick={() => (picked = { current: app.current, modal: false })}>메시지</button>
      <button aria-pressed={modal} onclick={() => (picked = { current: app.current, modal: true })}>입력창</button>
    </div>
    <div class="tools" role="toolbar" aria-label="부품">
      {#each tools as t (t.kind)}
        <button
          class={['tool', { dim: blocked.get(t.kind) || !fits }]}
          title={blocked.get(t.kind) ?? `${t.name}: 화면으로 끌어 놓거나, 눌러서 ${app.selected ? '고른 부품 다음에' : '화면 끝에'} 넣어요`}
          aria-label="{t.name} 넣기"
          aria-disabled={Boolean(blocked.get(t.kind))}
          onpointerdown={(e) => down(e, t)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={cancel}
          onclick={() => add(t.kind)}
        >
          <Icon name={t.icon} size={18} /><span>{t.name}</span>
        </button>
      {/each}
      <button
        class="tool"
        aria-label="부품 더 보기"
        aria-haspopup="menu"
        title="부품 더 보기"
        onclick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          openMenu({ x: r.left, y: r.top - 14 - more.length * 28 }, more.map((t) => ({ label: t.name, icon: t.icon, run: () => ((dragged = false), add(t.kind)) })));
        }}><Icon name="more" size={18} /><span>더 보기</span></button
      >
    </div>
  </div>
</div>

{#if held?.moved}
  <div class="held" style:left="{held.x}px" style:top="{held.y}px"><Icon name={held.icon} />{held.name}</div>
{/if}

<style>
  .dock {
    width: max-content;
    position: absolute;
    z-index: 10;
    left: 50%;
    bottom: 14px;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    max-width: calc(100% - 16px);
    pointer-events: none;
  }
  .dock > * {
    pointer-events: auto;
  }
  .meters {
    display: flex;
    gap: 12px;
    padding: 3px 10px;
    border-radius: 7px;
    background: var(--raised);
    border: 1px solid var(--line);
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .meters .id {
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .near {
    color: var(--warn);
  }
  .over {
    color: var(--bad);
    font-weight: 600;
  }
  .bar {
    display: flex;
    align-items: stretch;
    gap: 4px;
    max-width: 100%;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--raised);
    box-shadow: var(--shadow);
  }
  .kinds {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    flex: none;
    padding-right: 5px;
    border-right: 1px solid var(--line);
  }
  .kinds button {
    height: 22px;
    padding: 0 9px;
    border-radius: 6px;
    font-size: 11.5px;
    color: var(--muted);
  }
  .kinds [aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--text);
    font-weight: 600;
  }
  .tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 2px;
    min-width: 0;
  }
  .tool {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    flex: none;
    min-width: 52px;
    height: 46px;
    padding: 0 6px;
    border-radius: 8px;
    font-size: 11.5px;
    white-space: nowrap;
    cursor: grab;
    touch-action: none;
    user-select: none;
    transition: transform 120ms var(--ease-out);
  }
  .tool:active {
    transform: scale(0.97);
  }
  .dim {
    color: var(--muted);
  }
  .dim :global(svg) {
    opacity: 0.5;
  }
  @media (hover: hover) {
    .tool:hover {
      background: var(--hover);
    }
  }
  .held {
    position: fixed;
    z-index: 70;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: 8px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
    pointer-events: none;
    transform: translate(12px, 12px);
    box-shadow: var(--shadow);
  }
  /* On a narrow picture the names go first; they are still in the tooltips. */
  @container picture (max-width: 560px) {
    .tool {
      min-width: 40px;
      height: 38px;
    }
    .tool span {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .tool {
      transition: none;
    }
  }
</style>
