/** The project as data, and every change that can be made to it. The server applies these; the tests run them alone. */
import { FLOW, SHARED, fileOf, idOf } from './names.ts';
import { applyEdits, parseSource, Refusal, walk, type Edit } from './source.ts';

export interface Emoji {
  /** The file in emojis/. */
  file: string;
  animated: boolean;
  /** Its ID on Discord, once it has been uploaded there. */
  id?: string;
}
export interface Deleted {
  id: string;
  text: string;
  index: number;
  at: number;
}
export interface Project {
  order: string[];
  files: Record<string, string>;
  trash: Deleted[];
  emojis: Record<string, Emoji>;
}

export type Op =
  | { type: 'write'; file: string; text: string; version?: number }
  | { type: 'add'; id: string; text: string; after?: string }
  | { type: 'rename'; from: string; to: string }
  | { type: 'delete'; id: string }
  | { type: 'restore'; id: string; as?: string; at?: number }
  | { type: 'order'; order: string[] }
  | { type: 'empty-trash' }
  | { type: 'emoji-add'; name: string; emoji: Emoji }
  | { type: 'emoji-rename'; from: string; to: string }
  | { type: 'emoji-id'; name: string; id: string }
  | { type: 'emoji-delete'; name: string };

export interface Applied {
  project: Project;
  /** Links rewritten, or still pointing at what is gone. */
  links?: number;
  /** Mentions of the old name that are worked out in code, so nobody but a person can follow them. */
  unsure?: number;
}

const ID = /^\p{L}[\p{L}\p{N}_-]{0,39}$/u;
/** Why an ID cannot be used, or undefined when it can. */
export function badId(project: Project, id: string, self?: string): string | undefined {
  if (!id) return '이름을 적어 주세요.';
  if (id !== id.normalize('NFC') || !ID.test(id)) return id.length > 40 ? '이름은 40자까지 쓸 수 있어요.' : '이름은 글자로 시작하고 글자, 숫자, -, _만 쓸 수 있어요.';
  // Queue.ts and queue.ts are one file on Windows and macOS.
  const taken = project.order.find((other) => other !== self && other.toLowerCase() === id.toLowerCase());
  return taken ? `${taken} 화면이 이미 있어요.` : undefined;
}
export const badEmojiName = (name: string): string | undefined => (/^\w{2,32}$/.test(name) ? undefined : '이모지 이름은 영어, 숫자, _로 2자부터 32자까지예요.');

export function freeId(project: Project, base: string): string {
  const stem = base.replace(/\d+$/, '') || 'screen';
  for (let n = 2; ; n++) if (!badId(project, `${stem}${n}`)) return `${stem}${n}`;
}

const known = (project: Project, id: string) => {
  if (!project.order.includes(id)) throw new Refusal(`${id} 화면이 없어요.`);
  return project.order.indexOf(id);
};
const without = <T>(record: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

export function apply(project: Project, op: Op): Applied {
  switch (op.type) {
    case 'write': {
      if (!(op.file in project.files)) throw new Refusal(`${op.file} 파일이 없어요.`);
      return { project: { ...project, files: { ...project.files, [op.file]: op.text } } };
    }
    case 'add': {
      const bad = badId(project, op.id);
      if (bad) throw new Refusal(bad);
      const at = op.after !== undefined && project.order.includes(op.after) ? project.order.indexOf(op.after) + 1 : project.order.length;
      return { project: { ...project, order: project.order.toSpliced(at, 0, op.id), files: { ...project.files, [fileOf(op.id)]: op.text } } };
    }
    case 'rename': {
      const at = known(project, op.from);
      const bad = badId(project, op.to, op.from);
      if (bad) throw new Refusal(bad);
      let links = 0;
      let unsure = 0;
      const files: Record<string, string> = {};
      for (const [file, source] of Object.entries(project.files)) {
        const changed = renameRefs(source, op.from, op.to);
        links += changed.count;
        unsure += changed.unsure;
        files[file === fileOf(op.from) ? fileOf(op.to) : file] = changed.source;
      }
      return { project: { ...project, files, order: project.order.with(at, op.to) }, links, unsure };
    }
    case 'delete': {
      const index = known(project, op.id);
      const text = project.files[fileOf(op.id)]!;
      const files = without(project.files, fileOf(op.id));
      const links = Object.values(files).reduce((n, source) => n + findRefs(source).refs.filter((r) => r.id === op.id).length, 0);
      // One deleted screen per ID: a newer one takes the place of an older one only when the texts are the same.
      const trash = [...project.trash.filter((d) => d.id !== op.id || d.text !== text), { id: op.id, text, index, at: Date.now() }];
      return { project: { ...project, files, order: project.order.toSpliced(index, 1), trash }, links };
    }
    case 'restore': {
      const found = project.trash.findLast((d) => d.id === op.id && (op.at === undefined || d.at === op.at));
      if (!found) throw new Refusal(`지운 화면 중에 ${op.id}가 없어요.`);
      const id = op.as ?? op.id;
      const bad = badId(project, id);
      if (bad) throw new Refusal(bad);
      return {
        project: {
          ...project,
          order: project.order.toSpliced(Math.min(found.index, project.order.length), 0, id),
          files: { ...project.files, [fileOf(id)]: found.text },
          trash: project.trash.filter((d) => d !== found),
        },
      };
    }
    case 'order': {
      // Two people may change the list at once: keep every screen, in the asked order as far as it goes.
      const asked = op.order.filter((id, i) => project.order.includes(id) && op.order.indexOf(id) === i);
      return { project: { ...project, order: [...asked, ...project.order.filter((id) => !asked.includes(id))] } };
    }
    case 'empty-trash':
      return { project: { ...project, trash: [] } };
    case 'emoji-add': {
      const bad = badEmojiName(op.name);
      if (bad) throw new Refusal(bad);
      if (op.name in project.emojis) throw new Refusal(`${op.name} 이모지가 이미 있어요.`);
      return { project: { ...project, emojis: { ...project.emojis, [op.name]: op.emoji } } };
    }
    case 'emoji-rename': {
      const emoji = project.emojis[op.from];
      const bad = badEmojiName(op.to);
      if (!emoji) throw new Refusal(`${op.from} 이모지가 없어요.`);
      if (bad) throw new Refusal(bad);
      if (op.to in project.emojis) throw new Refusal(`${op.to} 이모지가 이미 있어요.`);
      const files: Record<string, string> = {};
      let links = 0;
      for (const [file, source] of Object.entries(project.files)) {
        const changed = renameRefs(source, op.from, op.to, 'emoji');
        files[file] = changed.source;
        links += changed.count;
      }
      return { project: { ...project, files, emojis: { ...without(project.emojis, op.from), [op.to]: emoji } }, links };
    }
    case 'emoji-id': {
      const emoji = project.emojis[op.name];
      if (!emoji) throw new Refusal(`${op.name} 이모지가 없어요.`);
      if (op.id && !/^\d{17,20}$/.test(op.id)) throw new Refusal('디스코드 이모지 ID는 17자리부터 20자리 숫자예요.');
      const { id: _old, ...rest } = emoji;
      return { project: { ...project, emojis: { ...project.emojis, [op.name]: op.id ? { ...rest, id: op.id } : rest } } };
    }
    case 'emoji-delete':
      if (!(op.name in project.emojis)) throw new Refusal(`${op.name} 이모지가 없어요.`);
      return { project: { ...project, emojis: without(project.emojis, op.name) } };
  }
}

// ---- who points at a screen ---------------------------------------------------

export interface Ref {
  id: string;
  /** The text inside the quotes. */
  start: number;
  end: number;
  line: number;
}
type Kind = 'screen' | 'emoji';

/** Every screen (or emoji) a file names. `unsure` holds places that name one through a variable. */
export function findRefs(source: string, kind: Kind = 'screen'): { refs: Ref[]; unsure: number } {
  const refs: Ref[] = [];
  let unsure = 0;
  const lineAt = (at: number) => source.slice(0, at).split('\n').length;
  let ast;
  try {
    ast = parseSource(source);
  } catch {
    // A file that does not parse still has to follow a rename, so its text is searched.
    const pattern = kind === 'emoji' ? /\bemoji\(\s*(['"`])([\p{L}\p{N}_-]+)\1/gu : /(?:\.to\(\s*|\bcommand\(\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`\n]*`)\s*,\s*)(['"`])([\p{L}\p{N}_-]+)\1/gu;
    for (const m of source.matchAll(pattern)) {
      const end = m.index + m[0].length - 1;
      refs.push({ id: m[2]!, start: end - m[2]!.length, end, line: lineAt(end) });
    }
    return { refs, unsure };
  }
  const collect = (node: any): void => {
    if (!node) return;
    if (node.type === 'StringLiteral') refs.push({ id: node.value, start: node.start + 1, end: node.end - 1, line: node.loc.start.line });
    else if (node.type === 'TemplateLiteral' && !node.expressions.length) refs.push({ id: node.quasis[0].value.cooked, start: node.start + 1, end: node.end - 1, line: node.loc.start.line });
    else if (node.type === 'ConditionalExpression') [node.consequent, node.alternate].forEach(collect);
    else if (node.type === 'LogicalExpression') [node.left, node.right].forEach(collect);
    else if (/^TS\w+Expression$/.test(node.type)) collect(node.expression);
    else unsure++;
  };
  walk(ast.program, null, (node: any) => {
    if (node.type !== 'CallExpression') return;
    const { callee } = node;
    if (kind === 'emoji') {
      if (callee.type === 'Identifier' && callee.name === 'emoji') collect(node.arguments[0]);
    } else if (callee.type === 'MemberExpression' && !callee.computed && callee.property.name === 'to') collect(node.arguments[0]);
    else if (callee.type === 'Identifier' && callee.name === 'command') collect(node.arguments[1]);
  });
  return { refs, unsure };
}

export function renameRefs(source: string, from: string, to: string, kind: Kind = 'screen'): { source: string; count: number; unsure: number } {
  const { refs, unsure } = findRefs(source, kind);
  const edits: Edit[] = refs.filter((r) => r.id === from).map((r) => ({ start: r.start, end: r.end, text: to }));
  return { source: applyEdits(source, edits), count: edits.length, unsure };
}

// ---- two people in one file ------------------------------------------------------

/** The one stretch where two texts differ. */
export function difference(before: string, after: string): Edit {
  let start = 0;
  const most = Math.min(before.length, after.length);
  while (start < most && before[start] === after[start]) start++;
  let tail = 0;
  while (tail < most - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return { start, end: before.length - tail, text: after.slice(start, after.length - tail) };
}

interface Hunk {
  /** Lines of the base that are replaced. */
  start: number;
  end: number;
  lines: string[];
}
/** Where two texts differ, line by line, by their longest common lines. */
function hunks(base: string[], text: string[]): Hunk[] {
  let head = 0;
  while (head < base.length && head < text.length && base[head] === text[head]) head++;
  let tail = 0;
  while (tail < base.length - head && tail < text.length - head && base[base.length - 1 - tail] === text[text.length - 1 - tail]) tail++;
  const [a, b] = [base.slice(head, base.length - tail), text.slice(head, text.length - tail)];
  if (!a.length && !b.length) return [];
  // Very large changes are one hunk: exact is not worth a frozen page.
  if (a.length * b.length > 4_000_000) return [{ start: head, end: head + a.length, lines: b }];
  const width = b.length + 1;
  const common = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) common[i * width + j] = a[i] === b[j] ? common[(i + 1) * width + j + 1]! + 1 : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
  const out: Hunk[] = [];
  let open: Hunk | undefined;
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      open = undefined;
      i++;
      j++;
      continue;
    }
    if (!open) out.push((open = { start: head + i, end: head + i, lines: [] }));
    if (j < b.length && (i === a.length || common[i * width + j + 1]! >= common[(i + 1) * width + j]!)) open.lines.push(b[j++]!);
    else open.end = head + ++i;
  }
  return out;
}

/** Both changes to `base`, or undefined when they touch the same lines. */
export function merge(base: string, mine: string, theirs: string): string | undefined {
  if (mine === base || mine === theirs) return theirs;
  if (theirs === base) return mine;
  const lines = base.split('\n');
  const all = [...hunks(lines, mine.split('\n')), ...hunks(lines, theirs.split('\n'))].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: string[] = [];
  let at = 0;
  let last: Hunk | undefined;
  for (const h of all) {
    if (last && h.start === last.start && h.end === last.end && h.lines.join('\n') === last.lines.join('\n')) continue; // The same change twice.
    if (last && (h.start < last.end || h.start === last.start)) return undefined;
    out.push(...lines.slice(at, h.start), ...h.lines);
    at = h.end;
    last = h;
  }
  return [...out, ...lines.slice(at)].join('\n');
}

// ---- files people hand around ------------------------------------------------------

export const FORMAT = 'discord-storyboard';

/** The project as one file. `pictures` holds the bytes of its emoji in base64, by name. */
export function exportProject({ order, files, emojis }: Project, pictures: Record<string, string> = {}): string {
  return JSON.stringify({ format: FORMAT, v: 1, order, files, emojis, pictures }, null, 2);
}
/** The emoji of a project file. Files from before they were put in have none. */
export function readPictures(text: string): Array<{ name: string; id?: string; bytes: string }> {
  const { emojis, pictures } = JSON.parse(text);
  return Object.entries<any>(pictures ?? {}).flatMap(([name, bytes]) => {
    const id = emojis?.[name]?.id;
    return typeof bytes === 'string' && !badEmojiName(name) ? [{ name, bytes, ...(typeof id === 'string' && /^\d{17,20}$/.test(id) ? { id } : {}) }] : [];
  });
}

/** What a project file is called on disk. */
export const EXTENSION = '.dstory';
/** Why a project cannot have this name, which is also the name of its folder on any system. */
export function badProjectName(name: string, taken: string[]): string | undefined {
  if (!name) return '이름을 적어 주세요.';
  if (name.length > 40) return '이름은 40자까지 쓸 수 있어요.';
  if (/[\\/:*?"<>|\p{C}]/u.test(name)) return '이름에 \\ / : * ? " < > |는 쓸 수 없어요.';
  if (/^\.|[. ]$|^ /.test(name)) return '이름은 점이나 빈칸으로 시작하거나 끝날 수 없어요.';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) return '윈도우에서 쓸 수 없는 이름이에요.';
  const other = taken.find((t) => t.toLowerCase() === name.toLowerCase());
  return other ? `${other} 프로젝트가 이미 있어요.` : undefined;
}
/** The nearest name that can be used, for a project that comes with one of its own. */
export function freeProjectName(wanted: string, taken: string[]): string {
  const base = wanted.replace(/[\\/:*?"<>|\p{C}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 36).trim();
  const start = badProjectName(base, []) ? '새 프로젝트' : base;
  let name = start;
  for (let n = 2; badProjectName(name, taken); n++) name = `${start} ${n}`;
  return name;
}

/** Reads an exported file, refusing all of it when any of it is wrong. */
export function readImport(text: string): Project {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Refusal('프로젝트 파일이 아니에요.');
  }
  if (data?.format !== FORMAT) throw new Refusal('이 편집기에서 내보낸 파일이 아니에요.');
  if (data.v !== 1) throw new Refusal('더 새로운 버전에서 내보낸 파일이에요. 편집기를 업데이트해 주세요.');
  if (!Array.isArray(data.order) || !data.files || typeof data.files !== 'object') throw new Refusal('파일에 화면 목록이 없어요.');
  const project: Project = { order: [], files: {}, trash: [], emojis: {} };
  for (const id of data.order) {
    const bad = typeof id === 'string' ? badId(project, id) : 'ID가 글자가 아니에요.';
    if (bad) throw new Refusal(`${id}: ${bad}`);
    project.order.push(id);
  }
  for (const file of [FLOW, SHARED, ...project.order.map(fileOf)]) {
    if (typeof data.files[file] !== 'string') throw new Refusal(`${file} 내용이 없어요.`);
    project.files[file] = data.files[file];
  }
  const extra = Object.keys(data.files).find((file) => !(file in project.files));
  if (extra) throw new Refusal(`${extra}: 목록에 없는 파일이에요.`);
  return project;
}

/** Files this project may hold. Anything else is refused before it reaches the disk. */
export const isProjectFile = (file: string): boolean => file === FLOW || file === SHARED || ID.test(idOf(file) ?? '');
