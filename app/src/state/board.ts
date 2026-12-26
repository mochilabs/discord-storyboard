/** Turns what the screens built into the picture and the list of problems. */
import { previewHtml, storyboard, type Component, type Flow, type Link as BoardLink, type Problem, type RenderOptions, type Screen } from '../../../src/index.ts';
import type { Part } from '../engine/change.ts';
import { FLOW, fileOf } from '../engine/names.ts';
import { badId, findRefs, type Project } from '../engine/project.ts';
import type { ProblemRow } from '../engine/protocol.ts';
import type { Command, Failure, ScreenResult } from '../engine/run.ts';

export interface Input {
  project: Project;
  texts: Record<string, string>;
  screens: Record<string, ScreenResult>;
  errors: Record<string, Failure>;
  commands: Command[];
  /** The line a component is written on. */
  lineOf?: (unit: string) => number | undefined;
}
export interface Row extends ProblemRow {
  screen?: string;
  /** The component it is about, as a unit of the code, and the field in Discord's data. */
  at?: string;
  field?: string;
}
export interface Board {
  html(only?: string): string;
  rows: Row[];
  /** Named by .to() or a command, but no file has it. */
  missing: string[];
}

export const UNREACHED = '명령에서 갈 수 없는 화면';
export const canCreate = (project: Project, id: string): boolean => !badId(project, id);

/** A screen with nothing to draw but a reason, which the board shows as a dashed box. */
const placeholder = (title: string, why: string): Screen => ({
  title,
  message: {
    toJSON() {
      throw new Error(why);
    },
  },
});

/** One flow for each command, holding every screen it leads to that no earlier command did. */
export function flowsOf(commands: Command[], screens: Record<string, ScreenResult>): Flow[] {
  const links = (id: string): BoardLink[] => (screens[id]?.links ?? []).map((l) => ({ from: id, ...l }));
  const taken = new Set<string>();
  const flows: Flow[] = [];
  for (const name of new Set(commands.map((c) => c.name))) {
    const calls = commands.filter((c) => c.name === name);
    const mine: BoardLink[] = calls.map((c, i) => ({ from: name, to: c.to, ...(c.when ? { when: c.when } : {}), ...(i === 0 ? { main: true } : {}) }));
    const queue = calls.map((c) => c.to);
    while (queue.length) {
      const id = queue.shift()!;
      if (taken.has(id)) continue;
      taken.add(id);
      mine.push(...links(id));
      queue.push(...links(id).map((l) => l.to));
    }
    flows.push({ title: name, start: name, links: mine });
  }
  const rest = Object.keys(screens).filter((id) => !taken.has(id)).flatMap(links);
  if (rest.length) flows.push({ title: UNREACHED, links: rest });
  return flows;
}

/** One screen as a page of its own. */
export const pageOf = (id: string, s: ScreenResult, options: RenderOptions): string =>
  previewHtml({ [id]: { title: s.title, ephemeral: s.ephemeral, ...(s.modal ? { modal: s.tree as any } : { message: s.tree as any }) } }, options);

export interface Group {
  /** A command, or one of the two below. */
  name: string;
  ids: string[];
}
export const SHARED_SCREENS = '여러 명령에서 함께 쓰는 화면';

/**
 * The screens by the command that gets to each of them soonest. What several commands open themselves, such as a
 * refusal, belongs to none of them. A command whose screens are all shared still has its place, with nothing in it.
 */
export function groupsOf(order: string[], commands: Command[], screens: Record<string, ScreenResult>): Group[] {
  const names = [...new Set(commands.map((c) => c.name))];
  const steps = names.map((name) => {
    const far = new Map<string, number>();
    let edge = commands.filter((c) => c.name === name).map((c) => c.to);
    for (let n = 1; edge.length; n++) {
      const next: string[] = [];
      for (const id of edge) {
        if (far.has(id)) continue;
        far.set(id, n);
        next.push(...(screens[id]?.links ?? []).map((l) => l.to));
      }
      edge = next;
    }
    return far;
  });
  const family = (id: string) => id.split(/[-_]/)[0]!.toLowerCase();
  const home = new Map<string, string>();
  const tied: Array<{ id: string; near: string[] }> = [];
  for (const id of order) {
    const best = Math.min(...steps.map((far) => far.get(id) ?? Infinity));
    const near = names.filter((_, i) => steps[i]!.get(id) === best);
    if (best === Infinity) home.set(id, UNREACHED);
    else if (near.length === 1) home.set(id, near[0]!);
    else if (best === 1) home.set(id, SHARED_SCREENS);
    else tied.push({ id, near });
  }
  // As near to one as to another: with those it shares the start of its name with, such as playlist-form.
  for (const { id, near } of tied) {
    const kin = (name: string) => [...home].filter(([other, at]) => at === name && family(other) === family(id)).length;
    const [first] = near.map((name) => ({ name, n: kin(name) })).sort((a, b) => b.n - a.n);
    home.set(id, first && first.n > kin(SHARED_SCREENS) ? first.name : SHARED_SCREENS);
  }
  return [...names, SHARED_SCREENS, UNREACHED].map((name) => ({ name, ids: order.filter((id) => home.get(id) === name) })).filter((g) => g.ids.length || names.includes(g.name));
}

export function boardOf(input: Input, options: RenderOptions): Board {
  const { project, texts, screens, errors, commands } = input;
  const flows = flowsOf(commands, screens);
  const exists = new Set(project.order);
  const named = [...commands.map((c) => c.to), ...Object.values(screens).flatMap((s) => s.links.map((l) => l.to))];
  const missing = [...new Set(named)].filter((id) => !exists.has(id));

  const all: Record<string, Screen> = {};
  for (const id of project.order) {
    const s = screens[id];
    if (s) all[id] = { title: s.title, tag: s.modal ? '입력창' : '메시지', ephemeral: s.ephemeral, ...(s.modal ? { modal: s.tree as any } : { message: s.tree as any }) };
    else all[id] = placeholder('', errors[fileOf(id)]?.message ?? '아직 그려지지 않았어요.');
  }
  for (const id of missing) all[id] = placeholder('', canCreate(project, id) ? `${id} 화면이 아직 없어요.` : `${id} 화면이 없어요. 이 이름으로는 화면을 만들 수 없어요.`);

  const drawing = { lang: 'ko' as const, ...options, mark: (c: Component) => c.__at as string | undefined };
  const problems = storyboard({ ...drawing, screens: all, flows }).check();
  return {
    missing,
    rows: rowsOf(input, problems, missing),
    html: (only) => storyboard({ ...drawing, screens: only === undefined ? all : Object.fromEntries(Object.entries(all).filter(([id]) => reach(flows, only).has(id))), flows: only === undefined ? flows : flows.filter((f) => f.title === only) }).html(),
  };
}

const reach = (flows: Flow[], title: string) => new Set(flows.filter((f) => f.title === title).flatMap((f) => f.links.flatMap((l) => [l.from, l.to])));

function rowsOf({ project, texts, screens, errors, lineOf }: Input, problems: Problem[], missing: string[]): Row[] {
  const rows: Row[] = [];
  for (const [file, { message, line }] of Object.entries(errors)) rows.push({ level: 'error', file, message, ...(line ? { line } : {}) });
  // The library knows only that a link goes nowhere. The code says where that link is written.
  for (const [file, text] of Object.entries(texts))
    for (const ref of findRefs(text).refs) if (missing.includes(ref.id)) rows.push({ level: 'error', file, message: `${ref.id} 화면이 없어요.`, line: ref.line, missing: ref.id });
  // Until everything has run once, a screen may only look out of reach.
  const waiting = project.order.some((id) => !screens[id]);
  for (const p of problems) {
    if (p.rule === 'unknown-screen' || p.rule === 'crowded' || p.rule === 'invalid-screen') continue;
    if (p.rule === 'unreachable' && waiting) continue;
    if (p.screen === undefined) rows.push({ level: p.level, file: FLOW, message: p.message });
    else if (project.order.includes(p.screen)) {
      const at = p.component?.__at as string | undefined;
      const line = at && lineOf?.(at);
      // Parts drawn by shared.ts are fixed there.
      const file = at?.split('#')[0] ?? fileOf(p.screen);
      rows.push({ level: p.level, file, message: p.message, screen: p.screen, ...(at ? { at } : {}), ...(p.field ? { field: p.field } : {}), ...(line ? { line } : {}) });
    }
  }
  return rows.sort((a, b) => Number(a.level === 'warning') - Number(b.level === 'warning'));
}

/** What a change would break that is fine now, in words. Undefined when it breaks nothing. */
export function breaks(before: Record<string, Part>, after: Record<string, Part>): string | undefined {
  const errors = (trees: Record<string, Part>, ids: string[]) =>
    storyboard({
      lang: 'ko',
      screens: Object.fromEntries(ids.map((id) => [id, isModal(trees[id]!) ? { modal: trees[id] as any } : { message: trees[id] as any }])),
    })
      .check()
      .filter((p) => p.level === 'error');
  const changed = Object.keys(after).filter((id) => JSON.stringify(before[id]) !== JSON.stringify(after[id]));
  const left = errors(before, changed.filter((id) => before[id])).map((p) => `${p.screen} ${p.rule} ${p.message}`);
  for (const p of errors(after, changed)) {
    const at = left.indexOf(`${p.screen} ${p.rule} ${p.message}`);
    if (at < 0) return p.message;
    left.splice(at, 1);
  }
  return undefined;
}
export const isModal = (tree: Part): boolean => 'title' in tree;
