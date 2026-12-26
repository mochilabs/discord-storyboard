/** The cursors of agents over the picture. They live beside the page that is drawn, so a new picture leaves them where they are. */
import { TRAVEL, type AgentMove } from '../engine/protocol.ts';
import type { Agent } from '../state/editor.svelte.ts';

/** One each, dark enough for white text and none like the blue of the user's own selection. */
export const COLORS = ['#c2410c', '#6d3fd4', '#0f766e', '#b4236a', '#4d7c0f', '#475569'];
// Monaco marks code with classes, not styles.
document.head.append(Object.assign(document.createElement('style'), { textContent: COLORS.map((c, i) => `.agent-${i}{--agent:${c}}`).join('') }));
export const DOING: Record<AgentMove['act'], string> = {
  look: '둘러보는 중',
  see: '그림 보는 중',
  read: '읽는 중',
  write: '고치는 중',
  add: '화면 만드는 중',
  rename: '이름 바꾸는 중',
  delete: '지우는 중',
  restore: '되살리는 중',
  order: '순서 바꾸는 중',
  show: '보여 주는 중',
  emoji: '이모지 올리는 중',
  export: '내보내는 중',
};
/** The same, once it is over. */
export const DID: Record<AgentMove['act'], string> = {
  look: '프로젝트를 둘러봄',
  see: '그림 봄',
  read: '읽음',
  write: '고침',
  add: '화면 만듦',
  rename: '이름 바꿈',
  delete: '지움',
  restore: '되살림',
  order: '순서 바꿈',
  show: '보여 줌',
  emoji: '이모지 올림',
  export: '봇 코드 내보냄',
};

export const AGENT_STYLE = `
  .agents { position: absolute; left: 0; top: 0; z-index: 30; pointer-events: none; }
  .node > :is(.dsb, .slash, .broken) { scroll-margin: 60px 40px 170px; }
  .agent-box { position: absolute; left: 0; top: 0; border: 2px solid var(--agent); border-radius: 6px; opacity: 0; transition: opacity 200ms ease; }
  .agent-box.on { opacity: 1; }
  .agent-cursor { position: absolute; left: 0; top: 0; opacity: 0; transition: transform ${TRAVEL}ms cubic-bezier(0.23, 1, 0.32, 1), opacity 200ms ease; will-change: transform; }
  .agent-cursor.on { opacity: 1; }
  .agent-cursor.jump { transition: opacity 200ms ease; }
  .agent-cursor svg { position: absolute; left: -2px; top: -2px; overflow: visible; filter: drop-shadow(0 1px 2px #0006); }
  .agent-cursor path { fill: var(--agent); stroke: #fff; stroke-width: 1.5; stroke-linejoin: round; }
  .agent-cursor span { position: absolute; left: 13px; top: 17px; padding: 0 8px; border-radius: 4px 10px 10px 10px; background: var(--agent); color: #fff; font: 600 12px/20px system-ui, sans-serif; white-space: nowrap; box-shadow: 0 1px 4px #0005; transition: opacity 200ms ease; }
  /* At rest it is only the arrow, so that what lies under the name can be read. */
  .agent-cursor.idle span { opacity: 0; }
  .agent-cursor small { font-size: 11px; font-weight: 400; margin-left: 5px; }
  .agent-cursor small:empty { display: none; }
  .agent-cursor i { position: absolute; left: -18px; top: -18px; width: 36px; height: 36px; border-radius: 50%; border: 2px solid var(--agent); opacity: 0; }
  /* A picture is taken: what is on it lights up, as with a camera. */
  .agent-flash { position: absolute; left: 0; top: 0; border-radius: 10px; background: #fff; opacity: 0; }
  .agent-flash.all { position: fixed; inset: 0; border-radius: 0; }
  @media (prefers-reduced-motion: reduce) { .agent-cursor { transition: opacity 200ms ease; } .agent-cursor i { display: none; } }
`;

interface Drawn {
  cursor: HTMLElement;
  box: HTMLElement;
  name: Text;
  doing: HTMLElement;
  ring: HTMLElement;
  hits: number;
  placed: boolean;
}

export class AgentLayer {
  private readonly doc: Document;
  private readonly root: HTMLElement;
  private readonly all = new Map<string, Drawn>();

  constructor(doc: Document) {
    this.doc = doc;
    this.root = this.make('div', 'agents');
    this.root.ariaHidden = 'true';
    doc.documentElement.append(this.root);
  }
  private make(tag: string, className = ''): HTMLElement {
    return Object.assign(this.doc.createElement(tag), { className });
  }
  private enter(agent: Agent): Drawn {
    const [cursor, box] = [this.make('div', 'agent-cursor'), this.make('div', 'agent-box')];
    for (const el of [cursor, box]) el.style.setProperty('--agent', COLORS[agent.color]!);
    cursor.innerHTML = '<i></i><svg width="18" height="20" viewBox="0 0 18 20"><path d="M2 2l4.6 14.6 3-6 6.4-1.8z"/></svg>';
    const [name, doing] = [this.doc.createTextNode(agent.name), this.make('small')];
    const label = this.make('span');
    label.append(name, doing);
    cursor.append(label);
    this.root.append(box, cursor);
    const drawn = { cursor, box, name, doing, ring: cursor.querySelector('i')!, hits: agent.hits, placed: false };
    this.all.set(agent.name, drawn);
    return drawn;
  }

  private flash(at: Element | undefined, color: string): void {
    const light = this.make('div', at ? 'agent-flash' : 'agent-flash all');
    if (at) {
      const r = at.getBoundingClientRect();
      const { scrollX, scrollY } = this.doc.defaultView!;
      light.style.cssText = `width:${r.width}px;height:${r.height}px;transform:translate(${r.left + scrollX}px,${r.top + scrollY}px);box-shadow:0 0 0 4px ${color}`;
    }
    this.root.append(light);
    light.animate([{ opacity: at ? 0.8 : 0.5 }, { opacity: 0 }], { duration: 500, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }).finished.then(() => light.remove(), () => light.remove());
  }

  /** `at` is where the agent is now, if that can be seen. `jump` is for when the picture moved, not the agent. */
  draw(agents: ReadonlyArray<{ agent: Agent; at: Element | undefined }>, jump: boolean): void {
    for (const [name, { cursor, box }] of this.all) {
      if (agents.some((a) => a.agent.name === name)) continue;
      cursor.remove();
      box.remove();
      this.all.delete(name);
    }
    const { scrollX, scrollY } = this.doc.defaultView!;
    const taken = new Map<Element, number>();
    for (const { agent, at } of agents) {
      const flash = agent.act === 'see' && this.all.has(agent.name) && this.all.get(agent.name)!.hits !== agent.hits;
      if (flash) this.flash(at, COLORS[agent.color]!);
      const d = this.all.get(agent.name) ?? this.enter(agent);
      d.doing.textContent = agent.busy ? DOING[agent.act] : '';
      d.cursor.classList.toggle('idle', !agent.busy);
      const hit = d.hits !== agent.hits;
      d.hits = agent.hits;
      d.box.classList.toggle('on', Boolean(at) && agent.busy);
      if (!at) continue;
      const r = at.getBoundingClientRect();
      const [left, top] = [r.left + scrollX, r.top + scrollY];
      d.box.style.cssText = `--agent:${COLORS[agent.color]};width:${r.width + 8}px;height:${r.height + 8}px;transform:translate(${left - 4}px,${top - 4}px)`;
      // Two on the same component stand beside each other.
      const beside = taken.get(at) ?? 0;
      taken.set(at, beside + 1);
      // On the corner of a small one, so that what it says can still be read.
      const place = (dx: number, dy: number) => (d.cursor.style.transform = `translate(${left + Math.min(r.width - 6, 150) + dx}px,${top + Math.min(r.height - 6, 64) + dy}px)`);
      if (!d.placed) {
        d.cursor.classList.add('jump');
        place(110, 80);
        d.cursor.getBoundingClientRect();
        d.placed = true;
        d.cursor.classList.remove('jump');
      } else d.cursor.classList.toggle('jump', jump);
      place(beside * 16, beside * 26);
      d.cursor.classList.add('on');
      if (hit && !flash) d.ring.animate([{ opacity: 0.9, transform: 'scale(0.3)' }, { opacity: 0, transform: 'scale(1.3)' }], { duration: 450, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
  }
}
