/** Runs the code of one file and reports, as plain data, what it built. */
import { transform } from 'sucrase';
import type { Part } from './change.ts';
import * as builders from '@discordjs/builders';
import * as discord from './discord-web.ts';
import { FLOW, SHARED } from './names.ts';
import { routes } from './routes.ts';
import { scan } from './source.ts';

export interface Link {
  to: string;
  press?: string;
  option?: string;
  submit?: boolean;
  when?: string;
}
export interface Command {
  name: string;
  to: string;
  when?: string;
}
export interface Failure {
  message: string;
  line?: number;
  /** Set when the code of shared.ts is what stopped. */
  shared?: boolean;
}
export interface ScreenResult {
  title: string;
  modal: boolean;
  ephemeral: boolean;
  /** A modal, or a message as { components }. */
  tree: Part;
  links: Link[];
}
export type Outcome = { screen: ScreenResult } | { commands: Command[] } | { ok: true } | { error: Failure };

const SCREEN = Symbol('screen');
interface Built {
  [SCREEN]: true;
  title: string;
  built: unknown[];
  options: { ephemeral?: boolean };
}

class Stop extends Error {}

/** How far down shared.ts starts. Engines that do not name the file in an error are told by it which one it was. */
const SHIFT = 10_000;
const cache = new Map<string, { source: string; run: Function }>();
function compile(file: string, source: string): Function {
  const known = cache.get(file);
  if (known?.source === source) return known.run;
  const { marked } = scan(file, source);
  const { code } = transform(marked, { transforms: ['typescript', 'imports'], production: true, filePath: file });
  const run = new Function('require', 'exports', '__at', `${file === SHARED ? '\n'.repeat(SHIFT) : ''}${code}\n//# sourceURL=storyboard/${file}`);
  cache.set(file, { source, run });
  return run;
}

/** Remembers which argument a builder was written as. It shows in the data as __at. */
function at(id: string, value: any): any {
  if (typeof value === 'function') return (...args: unknown[]) => at(id, value(...args));
  if (!value || typeof value !== 'object' || typeof value.toJSON !== 'function') return value;
  const toJSON = value.toJSON;
  Object.defineProperty(value, 'toJSON', { configurable: true, value: (...args: unknown[]) => ({ ...toJSON.apply(value, args), __at: id }) });
  return value;
}

/** Names of the custom emoji and the ID each is written with. */
export type EmojiIds = Record<string, { id: string; animated: boolean }>;

/** What each emoji of a project is written with. One that is not on Discord yet gets a number of its own. */
export const emojiIds = (emojis: Record<string, { id?: string; animated: boolean }>): EmojiIds =>
  Object.fromEntries(Object.entries(emojis).map(([name, e], i) => [name, { id: e.id ?? String(10n ** 17n + BigInt(i)), animated: e.animated }]));

export function run(file: string, source: string, sharedSource: string, emojis: EmojiIds = {}): Outcome {
  let inShared = false;
  const commands: Command[] = [];
  const storyboard = {
    screen(title: unknown, built: unknown, options: { ephemeral?: boolean } = {}): Built {
      if (typeof title !== 'string') throw new Stop('screen()의 첫 번째 값은 화면 제목이에요. 글자로 적어 주세요.');
      return { [SCREEN]: true, title, built: Array.isArray(built) ? built : [built], options };
    },
    command(name: unknown, to: unknown, when?: unknown) {
      if (typeof name !== 'string' || typeof to !== 'string') throw new Stop("command('/명령', '화면 ID')처럼 적어 주세요.");
      commands.push({ name, to, ...(typeof when === 'string' ? { when } : {}) });
    },
  };
  const withEmoji = {
    ...storyboard,
    emoji(name: unknown) {
      const found = emojis[String(name)];
      if (!found) throw new Stop(`${name} 이모지가 없어요. 왼쪽 이모지 목록에 먼저 올려 주세요.`);
      return `<${found.animated ? 'a' : ''}:${name}:${found.id}>`;
    },
  };
  let shared: object | undefined;
  const load = (from: string) => (name: string) => {
    if (name === 'discord.js') return discord;
    if (name === 'discord-storyboard') return withEmoji;
    if (from !== SHARED && /^\.\.?\/shared(\.[jt]s)?$/.test(name)) return (shared ??= evaluate(SHARED, sharedSource));
    if (/^\.\.?\//.test(name)) throw new Stop('다른 화면 파일은 불러올 수 없어요. 같이 쓰는 코드는 shared.ts로 옮겨 주세요.');
    throw new Stop(`여기서는 불러올 수 없어요: ${name}`);
  };
  const evaluate = (name: string, text: string): Record<string, unknown> => {
    inShared = name === SHARED;
    const exports: Record<string, unknown> = {};
    compile(name, text)(load(name), exports, at);
    inShared = false;
    return exports;
  };

  try {
    const exports = evaluate(file, file === SHARED ? sharedSource : source);
    if (file === SHARED) return { ok: true };
    if (file === FLOW) return { commands };
    const result = exports.default as Built | undefined;
    if (!result?.[SCREEN]) throw new Stop("export default screen('제목', ...)이 없어요.");
    return { screen: finish(result) };
  } catch (error) {
    return { error: { ...explain(error, inShared ? SHARED : file), ...(inShared && file !== SHARED ? { shared: true } : {}) } };
  }
}

function finish({ title, built, options }: Built): ScreenResult {
  const parts = built.map((b: any) => {
    if (!b || typeof b !== 'object') throw new Stop('screen()의 두 번째 값에 빌더를 넣어 주세요.');
    return typeof b.toJSON === 'function' ? b.toJSON() : b;
  });
  for (const part of parts) whole(part);
  const modal = parts.length === 1 && parts[0].type === undefined;
  // A form without a title yet is still a form.
  if (modal) parts[0] = { title: '', components: [], ...parts[0] };
  return { title, modal, ephemeral: Boolean(options.ephemeral), tree: JSON.parse(JSON.stringify(modal ? parts[0] : { components: parts })), links: linksIn(built) };
}

/** `cond ? row : null` leaves a hole that nothing after this could draw. */
function whole(part: any): void {
  for (const key of ['components', 'items', 'groups', 'options']) {
    const list = part[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw new Stop(`${key}는 배열이어야 해요.`);
    for (const child of list) {
      if (!child || typeof child !== 'object') throw new Stop(`${key} 안에 부품이 아닌 값이 있어요: ${String(child)}. 조건에 따라 뺄 때는 배열에서 아예 빼 주세요.`);
      whole(child);
    }
  }
  for (const key of ['component', 'accessory']) if (part[key]) whole(part[key]);
  const url = part.media?.url ?? part.file?.url;
  if (url !== undefined && typeof url !== 'string') throw new Stop('그림이나 파일의 주소는 글자여야 해요.');
}

/** Every .to() in what was built, with the button, menu, option or form it is on. */
function linksIn(root: unknown): Link[] {
  const links: Link[] = [];
  const seen = new Set<object>();
  const visit = (node: any, menu?: any) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    for (const { screen, when } of routes.get(node) ?? []) {
      const link: Link = { to: String(screen), ...(when ? { when } : {}) };
      if (node instanceof builders.ModalBuilder) links.push({ ...link, submit: true });
      else if (node instanceof builders.StringSelectMenuOptionBuilder) links.push({ ...link, press: menu?.data.custom_id ?? '', option: node.data.value });
      else links.push({ ...link, press: node.data.custom_id ?? '' });
    }
    const inside = node instanceof builders.StringSelectMenuBuilder ? node : menu;
    for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) visit(child, inside);
  };
  visit(root);
  return links;
}

// ---- errors, in words ------------------------------------------------------------

function explain(error: unknown, file: string): Failure {
  const e = error as any;
  if (e instanceof Stop) return { message: e.message };
  // Babel counts lines itself.
  if (e?.loc?.line && e.code) return { message: `문법이 맞지 않아요. ${String(e.message).replace(/\s*\(\d+:\d+\)$/, '')}`, line: e.loc.line };
  const line = lineIn(e, file);
  return { message: words(e), ...(line ? { line } : {}) };
}

function lineIn(error: any, file: string): number | undefined {
  const stack = String(error?.stack ?? '');
  // new Function puts two lines before the code.
  const before = 2 + (file === SHARED ? SHIFT : 0);
  const named = new RegExp(`storyboard/${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+)`).exec(stack);
  const lines = named ? [Number(named[1])] : [...stack.matchAll(/<input>:(\d+)/g)].map((m) => Number(m[1]));
  const line = lines.find((n) => n > SHIFT === (file === SHARED));
  return line === undefined ? undefined : Math.max(1, line - before);
}

function words(error: any): string {
  const said = say(error);
  return said.length > 200 ? `${said.slice(0, 200)}…` : said;
}
/** The builders check values with shapeshift, whose messages do not say what was wrong with what. */
function say(error: any): string {
  if (typeof error?.expected === 'function' && /^(Button|Thumbnail|OverflowMenu)Builder$/.test(error.expected.name)) return '섹션에는 옆에 둘 버튼이나 작은 그림이 있어야 해요.';
  const given = typeof error?.given === 'string' ? error.given : undefined;
  const constraint = String(error?.constraint ?? '');
  const expected = String(Array.isArray(error?.expected) ? error.expected.join(', ') : (error?.expected ?? ''));
  const limit = /(<=|<|>=|>)\s*(\d+)/.exec(expected);
  if (constraint.includes('String.length') || constraint.includes('string().length')) {
    const range = limit ? (limit[1]!.startsWith('<') ? `${limit[2]}자까지 쓸 수 있어요.` : `${limit[2]}자 이상이어야 해요.`) : '';
    return `글자 수가 맞지 않아요. 지금 ${given?.length ?? 0}자예요. ${range}`.trim();
  }
  if (Array.isArray(error?.errors) && error.errors.length) {
    const inner = error.errors.map((x: any) => (Array.isArray(x) ? words(x[1]) : words(x)));
    return [...new Set(inner)].join(' ');
  }
  if (error?.name === 'ReferenceError') return `${/^'?([^\s']+)'? is not defined/.exec(error.message)?.[1] ?? error.message} 이름을 찾을 수 없어요.`;
  const detail = expected && expected !== 'undefined' ? ` 필요한 값: ${expected}` : '';
  return `${error?.message ?? error}${detail}`;
}
