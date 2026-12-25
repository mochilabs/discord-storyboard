import type { Problem } from './check.ts';
import { client } from './board-client.ts';
import { css } from './css.ts';
import { emojiHtml, esc } from './markdown.ts';
import { describePress, entryPoints, matches, type Control, type Flow, type Link, type ScreenData } from './model.ts';
import type { Context, Lang } from './options.ts';
import { page, pageCss } from './preview.ts';
import { screenHtml } from './render.ts';

const WORDS = {
  en: {
    command: 'Command',
    run: 'Run the command',
    submit: 'Submit the form',
    auto: 'Automatically',
    menu: 'menu',
    here: 'changes on this screen',
    inPlace: 'Changes in place',
    everyone: 'everyone',
    onlyYou: 'only you',
    loose: 'Screens not in a flow',
    problems: (errors: number, warnings: number) => `Errors: ${errors}, warnings: ${warnings}`,
    error: 'error',
    warning: 'warning',
  },
  ko: {
    command: '명령',
    run: '명령 실행',
    submit: '입력창 제출',
    auto: '자동으로',
    menu: '메뉴',
    here: '이 화면에서 바로 바뀌어요',
    inPlace: '바로 바뀜',
    everyone: '모두',
    onlyYou: '나만',
    loose: '흐름에 없는 화면',
    problems: (errors: number, warnings: number) => `오류 ${errors}개, 경고 ${warnings}개`,
    error: '오류',
    warning: '경고',
  },
};

type Words = (typeof WORDS)['en'];

interface Edge {
  from: string;
  to: string;
  /** Where the line starts: a custom_id, the modal's submit button, or a note under the node. */
  kind: 'id' | 'submit' | 'chip';
  key: string;
  /** Step number on the most common path. */
  n?: number;
  label?: string;
}

const keyOf = (flow: Flow, index: number) => flow.id ?? flow.title ?? String(index + 1);

/** The buttons or menus a link is pressed on. Ones that are switched off count only when all are. */
function controlsFor(from: ScreenData | undefined, link: Link): Control[] {
  if (!from || link.press === undefined) return [];
  const hits = from.controls.filter((c) => matches(link.press!, c.id));
  const chosen = hits.filter((c) => link.option !== undefined && c.options?.some((o) => o.value === link.option));
  if (chosen.length) return chosen;
  const on = hits.filter((c) => !c.disabled);
  return on.length ? on : hits;
}

/** How a link is followed, as HTML, plus the chosen option's name for the line. */
function describe(link: Link, from: ScreenData | undefined, ctx: Context, words: Words): { html: string; option?: string } {
  if (link.submit) return { html: `${words.submit}${link.when ? ` (${esc(link.when)})` : ''}` };
  if (link.press !== undefined) {
    const controls = controlsFor(from, link);
    const control = controls[0];
    const c = control?.component;
    if (!c) return { html: esc(describePress(link.press)) };
    const option = link.option === undefined ? undefined : (control!.options?.find((o) => o.value === link.option)?.label ?? link.option);
    const when = link.when ? ` (${esc(link.when)})` : '';
    if (c.type === 2 || c.type === 26) {
      // One link can cover several buttons, such as volume up and down: name each.
      const names = controls.map(({ id, component }) => {
        const emoji = component.emoji ? emojiHtml(component.emoji, ctx) : '';
        return `[${[emoji, component.label ? esc(component.label) : ''].filter(Boolean).join(' ') || esc(id)}]`;
      });
      return { html: `${names.join(', ')}${when}` };
    }
    const menu = `${words.menu} "${esc(c.placeholder ?? control!.id)}"`;
    return { html: `${menu}${option === undefined ? '' : ` → ${esc(option)}`}${when}`, option };
  }
  if (link.when) return { html: esc(link.when) };
  return { html: from ? words.auto : words.run };
}

export function boardHtml(
  screens: Map<string, ScreenData>,
  flows: Flow[],
  problems: Problem[],
  ctx: Context,
  { lang = 'en', title }: { lang?: Lang; title?: string },
): string {
  const words: Words = WORDS[lang] ?? WORDS.en;
  const entries = entryPoints(flows, Object.fromEntries(screens));
  const keys = flows.map(keyOf);
  const all = flows.flatMap((flow, i) => flow.links.map((link) => ({ link, flow: keys[i]! })));
  const name = (id: string) => screens.get(id)?.screen.title ?? id;

  /** The one flow that draws a screen; other flows only mention it, unless it is on their most common path. */
  const home = new Map<string, string>();
  for (const [id, data] of screens) {
    const named = data.screen.home;
    if (named !== undefined) home.set(id, keys[flows.findIndex((f, i) => f.id === named || keys[i] === named)] ?? named);
  }
  for (const mainOnly of [true, false])
    for (const { link, flow } of all)
      if (!mainOnly || link.main)
        for (const id of [link.from, link.to]) if (screens.has(id) && !home.has(id)) home.set(id, flow);

  const drawn = new Set<string>();
  const badge = (id: string) => {
    const found = problems.filter((p) => p.screen === id);
    if (!found.length) return '';
    const bad = found.some((p) => p.level === 'error');
    return `<span class="tag ${bad ? 'bad' : 'warn'}" title="${esc(found.map((p) => p.message).join('\n'))}">⚠ ${found.length}</span>`;
  };
  const header = (data: ScreenData) => {
    const { screen, id, modal, message } = data;
    const only = modal || screen.ephemeral || (message?.flags ?? 0) & 64;
    return `<header><b>${esc(id)}</b> ${esc(screen.title ?? '')}${screen.tag ? `<span class="tag">${esc(screen.tag)}</span>` : ''}${badge(id)}<span class="who">${only ? words.onlyYou : words.everyone}</span></header>`;
  };
  const face = (data: ScreenData) => {
    const broken = (why: string) => `<div class="broken">${esc(why)}</div>`;
    if (data.error) return broken(data.error);
    // One screen with something odd in it must not take the whole board with it.
    try {
      return screenHtml(data.screen, ctx);
    } catch (error) {
      return broken((error as Error).message);
    }
  };

  const board = (flow: Flow, index: number) => {
    const key = keys[index]!;
    const links = flow.links.filter((l) => (screens.has(l.from) || entries.has(l.from)) && screens.has(l.to));
    const main = links.filter((l) => l.main);
    const step = new Map(main.map((l, i) => [l, i + 1]));
    const onMain = new Set(main.flatMap((l) => [l.from, l.to]));
    if (flow.start) onMain.add(flow.start);
    const here = (id: string) => !screens.has(id) || onMain.has(id) || home.get(id) === key;

    // Columns from left to right: the common path first, one step per column, then everything it opens.
    const col = new Map<string, number>();
    const queue: string[] = [];
    const place = (id: string, column: number) => {
      col.set(id, column);
      queue.push(id);
    };
    const grow = () => {
      while (queue.length) {
        const id = queue.shift()!;
        const out = links.filter((l) => l.from === id && here(l.to)).sort((a, b) => Number(Boolean(b.main)) - Number(Boolean(a.main)));
        for (const l of out) if (!col.has(l.to)) place(l.to, col.get(id)! + 1);
      }
    };
    /** A later starting point goes just left of where it leads, so its line crosses nothing. */
    const root = (id: string) => {
      if (col.has(id)) return;
      const near = links.filter((l) => l.from === id && l.to !== id && col.has(l.to)).map((l) => col.get(l.to)!);
      place(id, near.length ? Math.max(0, Math.min(...near) - 1) : 0);
      grow();
    };
    const start = flow.start ?? main[0]?.from ?? links[0]?.from;
    if (start !== undefined && (screens.has(start) || entries.has(start))) place(start, 0);
    for (const l of main) if (col.has(l.from) && !col.has(l.to)) place(l.to, col.get(l.from)! + 1);
    grow();
    for (const l of links) if (entries.has(l.from)) root(l.from);
    for (const l of links) if (here(l.from)) root(l.from);
    for (const id of screens.keys()) if (home.get(id) === key) root(id);

    const edges: Edge[] = [];
    const nodes = [...col.keys()].map((id) => {
      const data = screens.get(id);
      if (data) drawn.add(id);
      const chips: string[] = [];
      const inPlace: string[] = [];
      const num = (n?: number) => (n ? `<em>${n}</em>` : '');
      const chip = (cls: string, inner: string) => chips.push(`<div class="chip${cls}">${inner}</div>`);
      for (const link of links.filter((l) => l.from === id)) {
        const n = step.get(link);
        const said = describe(link, data, ctx, words);
        if (link.to === id) {
          if (n) chip(' main', `${num(n)}${said.html} <span>${words.here}</span>`);
          else inPlace.push(said.html);
          continue;
        }
        const line = here(link.to) && col.has(link.to) && (n ? col.get(link.to)! > col.get(id)! : col.get(link.to) === col.get(id)! + 1);
        if (line) {
          const control = controlsFor(data, link)[0];
          const edge = { from: id, to: link.to, ...(n ? { n } : {}) };
          if (link.submit && data?.modal) edges.push({ ...edge, kind: 'submit', key: '' });
          else if (control) edges.push({ ...edge, kind: 'id', key: control.id, ...(said.option ? { label: said.option } : {}) });
          else {
            const anchor = `e${edges.length}`;
            chips.push(`<div class="chip go${n ? ' main' : ''}" data-chip="${anchor}">${num(n)}${said.html}</div>`);
            edges.push({ ...edge, kind: 'chip', key: anchor });
          }
          // A line has no room for a condition, so it is written under the screen as well.
          if (link.when && (control || link.submit)) chip(n ? ' main' : '', `${num(n)}${said.html} <span>→ ${esc(name(link.to))}</span>`);
          continue;
        }
        const away = !here(link.to) ? `<small>${esc(home.get(link.to) ?? '')}</small> ` : '';
        chip(n ? ' main' : '', `${num(n)}${said.html} <span>→ ${away}${esc(name(link.to))}</span>`);
      }
      // A screen nothing on this board leads to says where people come from.
      if (data && id !== start && !links.some((l) => l.to === id && l.from !== id && here(l.from)))
        for (const { link, flow: other } of all.filter((x) => x.link.to === id && x.link.from !== id).slice(0, 3))
          chip('', `← <small>${esc(other)}</small> ${esc(name(link.from))} <span>${describe(link, screens.get(link.from), ctx, words).html}</span>`);
      if (inPlace.length) chip(' self', `${words.inPlace} <span>${inPlace.join(', ')}</span>`);

      const head = data ? header(data) : `<header><b>${words.command}</b></header>`;
      const body = data ? face(data) : `<div class="slash">${esc(id)}</div>`;
      return `<div class="node${onMain.has(id) ? ' on' : ''}" data-node="${esc(id)}" data-step="${main.findIndex((l) => l.to === id)}" data-col="${col.get(id)}">${head}${body}${chips.join('')}</div>`;
    });

    const steps = main.map((l, i) => `<li><em>${i + 1}</em><span>${describe(l, screens.get(l.from), ctx, words).html}</span></li>`).join('');
    const heading = `<h2>${flow.id ? `<b>${esc(flow.id)}</b> ` : ''}${esc(flow.title ?? (flow.id ? '' : key))}</h2>`;
    const about = flow.description ? `<p>${esc(flow.description)}</p>` : '';
    return `<section class="board" id="flow-${esc(key)}" data-edges="${esc(JSON.stringify(edges))}">\n<div class="bh">${heading}${about}<ol>${steps}</ol></div>\n<div class="canvas"><svg></svg>${nodes.join('\n')}</div>\n</section>`;
  };

  const boards = flows.map(board);

  // A screen whose home flow is not on this page is only mentioned. Any other that no board drew is listed here.
  const mentioned = (id: string) => all.some((x) => x.link.from === id || x.link.to === id);
  const loose = [...screens.values()].filter((d) => !drawn.has(d.id) && !(d.screen.home !== undefined && mentioned(d.id)));
  if (loose.length)
    boards.push(
      `<section class="loose"><div class="bh"><h2>${words.loose}</h2></div><div class="loose-screens">${loose.map((d) => `<div class="node" data-node="${esc(d.id)}">${header(d)}${face(d)}</div>`).join('')}</div></section>`,
    );

  const errors = problems.filter((p) => p.level === 'error').length;
  const report = problems.length
    ? `<details class="problems"${errors ? ' open' : ''}><summary>${words.problems(errors, problems.length - errors)}</summary><ul>${problems
        .map((p) => `<li class="${p.level}"><b>${words[p.level]}</b> ${p.screen ? `<code>${esc(p.screen)}</code> ` : p.flow ? `<code>${esc(p.flow)}</code> ` : ''}${esc(p.message)}</li>`)
        .join('')}</ul></details>`
    : '';

  return page(title ?? 'discord-storyboard', `${css}${pageCss}${boardCss}`, `${report}\n${boards.join('\n')}\n<script>${client}</script>`, lang);
}

const boardCss = `
body{padding:0;width:max-content;min-width:100%}
.board,.loose{--dsb-width:400px;padding:44px 48px 56px;box-sizing:border-box}.board+.board,.board+.loose{border-top:1px solid #cfd3da}
.bh h2{font-size:36px;margin:0 0 8px;letter-spacing:-.02em}.bh h2 b{color:#0b7fd6;margin-right:6px}.bh p{font-size:18px;margin:0 0 14px;color:#494d57;max-width:1100px}
.bh ol{list-style:none;display:flex;flex-wrap:wrap;gap:10px 22px;margin:0 0 34px;padding:0;font-size:17px;max-width:1900px}.bh li{display:flex;align-items:center;gap:7px}
.bh img.emoji,.chip img.emoji{width:1.2em;height:1.2em;vertical-align:-.2em;object-fit:contain}
.board em,.bh em{font-style:normal;background:#0b7fd6;color:#fff;border-radius:99px;min-width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;flex:none;box-sizing:border-box}
.board .dsb em{all:unset;font-style:italic}
.canvas{position:relative}.canvas>svg{position:absolute;left:0;top:0;overflow:visible;z-index:3;pointer-events:none}
.canvas>.node{position:absolute}.node{width:400px}
.node>header{font-size:16px;color:#33363e;margin-bottom:8px;display:flex;align-items:baseline;gap:7px;line-height:1.3}.node>header b{color:#0b7fd6}
.node .tag{font-size:12.5px;border-radius:5px;padding:1px 6px;background:#dde0e6;color:#494d57;flex:none}.node .tag.bad{background:#fbdcdc;color:#8a1c1c}.node .tag.warn{background:#ffe6b8;color:#6b4300}
.node .who{font-size:12.5px;color:#5b5f69;margin-left:auto;flex:none}
.node.on>.dsb,.node.on>.slash{outline:3px solid #0b7fd6;outline-offset:2px}
/* The node's header already says who sees it, and the modal warning is the same on every modal. */
.node .warning,.node .ephemeral{display:none}
.slash{background:#383a40;color:#fff;border-radius:10px;padding:16px 20px;font-size:24px;font-weight:700}
.chip{background:#fff;border:1px solid #cfd3da;border-radius:8px;padding:6px 10px;margin-top:7px;font-size:14px;color:#24262c;line-height:1.4;width:fit-content;max-width:400px;box-sizing:border-box}.chip span{color:#5b5f69}.chip small{background:#dde0e6;border-radius:4px;padding:0 4px;font-size:12px}.chip em{margin-right:6px;height:20px;min-width:20px;font-size:12px}
.chip.go{border-color:#7d828d}.chip.main{border-color:#0b7fd6;border-width:2px}.chip.self{background:none;border-style:dashed}
.loose-screens{display:flex;flex-wrap:wrap;gap:40px;max-width:1800px;align-items:flex-start}
.problems{margin:24px 48px 0;background:#fff;border:1px solid #cfd3da;border-radius:10px;padding:12px 16px;width:fit-content;max-width:900px;font-size:14px}
.problems summary{cursor:pointer;font-weight:700}.problems ul{margin:10px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px}.problems li.error b{color:#b3261e}.problems li.warning b{color:#8a5a00}.problems code{background:#eef0f3;border-radius:4px;padding:0 4px}
`;
