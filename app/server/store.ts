/** The project folder: plain files a person can also open in any editor or keep in git. */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import path from 'node:path';
import { allBotCode } from '../src/engine/botcode.ts';
import { FLOW, SHARED, fileOf, idOf } from '../src/engine/names.ts';
import { apply, badEmojiName, exportProject, isProjectFile, type Applied, type Emoji, type Op, type Project } from '../src/engine/project.ts';
import type { State } from '../src/engine/protocol.ts';
import { Refusal } from '../src/engine/source.ts';
import { starter } from '../src/engine/starter.ts';

export type Event = { kind: 'write'; file: string; by: string } | { kind: 'all'; by: string; renamed?: { from: string; to: string } };

const META = 'storyboard.json';
/** Discord's own limit for an emoji. */
export const EMOJI_BYTES = 256 * 1024;

const IMAGES: Array<[ext: string, mime: string, test: (b: Buffer) => boolean]> = [
  ['png', 'image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['gif', 'image/gif', (b) => /^GIF8[79]a/.test(b.toString('latin1', 0, 6))],
  ['jpg', 'image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['webp', 'image/webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
];

export class Store {
  readonly dir: string;
  project!: Project;
  readonly versions: Record<string, number> = {};
  private readonly listeners = new Set<(event: Event) => void>();

  constructor(dir: string) {
    this.dir = path.resolve(dir);
    for (const sub of ['screens', 'emojis']) mkdirSync(path.join(this.dir, sub), { recursive: true });
    // The example is only for an empty folder. Files that are there are the project, with or without the list.
    const empty = ![FLOW, SHARED].some((file) => existsSync(path.join(this.dir, file))) && !this.screenFiles().length;
    const nothing: Project = { order: [], files: {}, trash: [], emojis: {} };
    if (empty && !existsSync(path.join(this.dir, META))) {
      this.project = starter();
      this.save(nothing);
    } else {
      this.project = nothing;
      this.project = this.read();
      for (const file of [FLOW, SHARED]) if (!existsSync(path.join(this.dir, file))) write(path.join(this.dir, file), '');
      this.saveList(this.project);
    }
    for (const file of Object.keys(this.project.files)) this.versions[file] = 1;
  }

  get state(): State {
    return { project: this.project, versions: this.versions };
  }
  onChange(listener: (event: Event) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Applies one change, puts it on disk, then tells everyone. Throws a Refusal and changes nothing when it cannot. */
  change(op: Op, by: string): Applied {
    if (op.type === 'import') this.backup();
    const before = this.project;
    const applied = apply(before, op);
    this.save(before, applied.project);
    this.project = applied.project;
    this.bump(before);
    const event: Event = op.type === 'write' ? { kind: 'write', file: op.file, by } 
      : { kind: 'all', by, ...(op.type === 'rename' ? { renamed: { from: op.from, to: op.to } } : {}) };
    for (const listener of this.listeners) listener(event);
    return applied;
  }

  addEmoji(name: string, bytes: Buffer, by: string): Emoji {
    if (bytes.length > EMOJI_BYTES) throw new Refusal('이모지는 256KB까지예요. 더 작은 그림으로 바꿔 주세요.');
    const kind = IMAGES.find(([, , test]) => test(bytes));
    if (!kind) throw new Refusal('PNG, JPG, GIF, WEBP 그림만 올릴 수 있어요.');
    // A renamed emoji keeps its file, so the plain name may be another's picture.
    const taken = new Set(Object.values(this.project.emojis).map((e) => e.file.toLowerCase()));
    let file = `${name}.${kind[0]}`;
    for (let n = 2; taken.has(file.toLowerCase()); n++) file = `${name}-${n}.${kind[0]}`;
    const emoji: Emoji = { file, animated: kind[0] === 'gif' };
    // Checked before the bytes are written: the name becomes a file name.
    apply(this.project, { type: 'emoji-add', name, emoji });
    write(path.join(this.dir, 'emojis', emoji.file), bytes);
    this.change({ type: 'emoji-add', name, emoji }, by);
    return emoji;
  }
  /** Writes the code a bot can use as it is into bot/, and returns the folder. */
  exportBot(): string {
    const files = allBotCode(this.project);
    const dir = path.join(this.dir, 'bot');
    mkdirSync(path.join(dir, 'screens'), { recursive: true });
    // Screens deleted since the last export would be left over. Only what an export wrote is cleared.
    for (const name of readdirSync(path.join(dir, 'screens'))) if (isProjectFile(`screens/${name}`) && !(`screens/${name}` in files)) rmSync(path.join(dir, 'screens', name));
    for (const [file, code] of Object.entries(files)) write(path.join(dir, file), code);
    return dir;
  }
  emojiFile(name: string): { path: string; mime: string } | undefined {
    const emoji = Object.hasOwn(this.project.emojis, name) ? this.project.emojis[name] : undefined;
    const mime = IMAGES.find(([ext]) => emoji?.file.endsWith(`.${ext}`))?.[1];
    return emoji && mime ? { path: path.join(this.dir, 'emojis', path.basename(emoji.file)), mime } : undefined;
  }

  /** Follows changes made to the files from outside, such as in VS Code or by git. */
  watch(): () => void {
    let timer: NodeJS.Timeout | undefined;
    // The folders, not the files: a file that is replaced on every save is lost to a watcher of its own.
    const screens = path.join(this.dir, 'screens');
    let inner: FSWatcher | undefined;
    const soon = (name: string | null) => {
      if (name && /^\.|\.tmp$/.test(name)) return;
      clearTimeout(timer);
      timer = setTimeout(() => this.reload(), 80);
    };
    const enter = () => {
      inner?.close();
      inner = existsSync(screens) ? watch(screens, (_event, name) => soon(name)) : undefined;
      inner?.on('error', () => {});
    };
    enter();
    const outer = watch(this.dir, (_event, name) => {
      // A checkout can take the folder away and put back another.
      if (name === 'screens') enter();
      soon(name);
    });
    return () => {
      clearTimeout(timer);
      outer.close();
      inner?.close();
    };
  }
  reload(): void {
    // The folder is gone for a moment during a checkout. That is not a project with every screen deleted.
    if (!existsSync(path.join(this.dir, 'screens'))) return;
    const next = this.read();
    const before = this.project;
    if (JSON.stringify(next) === JSON.stringify(before)) return;
    this.project = next;
    this.bump(before);
    const files = Object.keys({ ...before.files, ...next.files }).filter((f) => before.files[f] !== next.files[f]);
    const only = JSON.stringify({ ...before, files: 0 }) === JSON.stringify({ ...next, files: 0 }) && files.length === 1;
    const event: Event = only ? { kind: 'write', file: files[0]!, by: 'disk' } : { kind: 'all', by: 'disk' };
    for (const listener of this.listeners) listener(event);
  }

  private bump(before: Project): void {
    for (const file of Object.keys({ ...before.files, ...this.project.files }))
      if (before.files[file] !== this.project.files[file]) this.versions[file] = (this.versions[file] ?? 0) + 1;
  }

  private screenFiles(): string[] {
    return readdirSync(path.join(this.dir, 'screens'))
      .map((name) => idOf(`screens/${name.normalize('NFC')}`))
      .filter((id): id is string => id !== undefined && isProjectFile(fileOf(id)));
  }

  /** The list file, or what is known already when it cannot be read, such as in the middle of a git merge. */
  private list(): Pick<Project, 'order' | 'trash' | 'emojis'> {
    const at = path.join(this.dir, META);
    if (!existsSync(at)) return this.project;
    const text = readFileSync(at, 'utf8');
    try {
      const { order, trash, emojis } = JSON.parse(text);
      const strings = (list: unknown): string[] => (Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []);
      return {
        order: strings(order),
        trash: Array.isArray(trash) ? trash.filter((d) => typeof d?.id === 'string' && typeof d?.text === 'string') : [],
        emojis: Object.fromEntries(Object.entries<any>(emojis ?? {}).filter(([name, e]) => !badEmojiName(name) && typeof e?.file === 'string')),
      };
    } catch {
      // The next save replaces it, so what is in it now is put aside first.
      if (text.trim() && text !== this.broken) write(path.join(this.dir, `storyboard.broken-${Date.now()}.json`), text);
      this.broken = text;
      return this.project;
    }
  }
  private broken?: string;

  private read(): Project {
    const meta = this.list();
    const text = (file: string) => {
      const at = path.join(this.dir, file);
      return existsSync(at) ? readFileSync(at, 'utf8') : undefined;
    };
    const files: Record<string, string> = { [FLOW]: text(FLOW) ?? '', [SHARED]: text(SHARED) ?? '' };
    const found = this.screenFiles();
    const listed = meta.order.filter((id, i) => found.includes(id) && meta.order.indexOf(id) === i);
    const order = [...listed, ...found.filter((id) => !listed.includes(id)).sort()];
    for (const id of order) files[fileOf(id)] = text(fileOf(id)) ?? '';
    return { order, files, trash: meta.trash, emojis: meta.emojis };
  }

  private save(before: Project, project: Project = this.project): void {
    for (const file of Object.keys(project.files)) {
      if (!isProjectFile(file)) throw new Refusal(`${file} 이름으로는 저장할 수 없어요.`);
      if (before.files[file] !== project.files[file]) write(path.join(this.dir, file), project.files[file]!);
    }
    this.saveList(project);
    // Gone only once the new files and the list are safely down.
    const kept = new Set(Object.keys(project.files).map((f) => f.toLowerCase()));
    for (const file of Object.keys(before.files))
      if (!(file in project.files) && isProjectFile(file)) {
        if (!kept.has(file.toLowerCase())) rmSync(path.join(this.dir, file), { force: true });
        else if (readdirSync(path.join(this.dir, 'screens')).includes(path.basename(file)) && existsSync(path.join(this.dir, file)) && process.platform === 'linux') rmSync(path.join(this.dir, file), { force: true });
      }
  }

  private saveList({ order, trash, emojis }: Project): void {
    write(path.join(this.dir, META), `${JSON.stringify({ format: 'discord-storyboard', v: 1, order, emojis, trash }, null, 2)}\n`);
  }

  private backup(): void {
    const dir = path.join(this.dir, '.before');
    mkdirSync(dir, { recursive: true });
    write(path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`), exportProject(this.project));
  }
}

/** Never leaves half a file behind. */
function write(at: string, data: string | Buffer): void {
  const temporary = `${at}.${process.pid}.tmp`;
  writeFileSync(temporary, data);
  renameSync(temporary, at);
}
