/** All projects: which there are, opening and closing them, and which address belongs to which. */
import { createReadStream, existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { badProjectName, freeProjectName, readImport, readPictures } from '../src/engine/project.ts';
import { GONE, type ProjectInfo } from '../src/engine/protocol.ts';
import { Refusal } from '../src/engine/source.ts';
import { blank, starter } from '../src/engine/starter.ts';
import { Hub } from './hub.ts';
import { answerMcp } from './mcp.ts';
import { EMOJI_BYTES, isProject, Store } from './store.ts';
import { Workshop } from './workshop.ts';

/**
 * Only this computer, and only pages this server gave out. Without this, any website open in the
 * browser could reach localhost and change the projects.
 */
export function isLocal(req: IncomingMessage): boolean {
  const host = req.headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  const { origin } = req.headers;
  return origin === undefined || origin === `http://${host}`;
}

/** The path of a request, or undefined for an address that is none. */
export function addressOf(req: IncomingMessage): { path: string; query: URLSearchParams } | undefined {
  const url = URL.parse(`http://x${req.url?.startsWith('/') ? req.url : `/${req.url ?? ''}`}`);
  try {
    return url ? { path: decodeURIComponent(url.pathname), query: url.searchParams } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Rules for the worker that runs the screens' code, which may be someone else's: no network, no storage of
 * other pages, and no code from elsewhere. The browser holds to them whatever the code tries.
 */
export const WORKER_RULES = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'";
export const isWorkerScript = (path: string, query: URLSearchParams): boolean => query.has('worker_file') || /\/worker-[\w-]+\.js$/.test(path);

/** A project file with every emoji in it. */
const FILE_BYTES = 32 * 1024 * 1024;
/** Deleted projects are only moved here, so that they can come back. */
const DELETED = '.deleted';

export class Projects {
  readonly home: string;
  /** Set to answer every address, such as a tunnel. Then anyone who knows it can change the projects. */
  readonly open: boolean;
  /** The folder is itself a project, such as one inside a bot's own code. Then it is the only one. */
  readonly only?: string;
  /** Project folders that are not in `home`. */
  private readonly elsewhere: string[];
  private readonly hubs = new Map<string, { hub: Hub; stop: () => void }>();
  private readonly workshop = new Workshop();
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });

  constructor(home: string, { open = false, elsewhere = [] as string[] } = {}) {
    this.home = path.resolve(home);
    this.open = open;
    this.elsewhere = elsewhere.map((dir) => path.resolve(dir)).filter(isProject);
    if (isProject(this.home)) this.only = path.basename(this.home).normalize('NFC');
    else mkdirSync(this.home, { recursive: true });
  }

  // ---- which there are ----------------------------------------------------------------

  private folders(): Map<string, string> {
    if (this.only !== undefined) return new Map([[this.only, this.home]]);
    const found = new Map<string, string>();
    for (const dir of this.elsewhere) if (isProject(dir)) found.set(path.basename(dir).normalize('NFC'), dir);
    for (const name of readdirSync(this.home)) {
      const dir = path.join(this.home, name);
      if (!name.startsWith('.') && isProject(dir)) found.set(name.normalize('NFC'), dir);
    }
    return found;
  }
  get names(): string[] {
    return [...this.folders().keys()];
  }
  /** The last changed first. */
  list(): ProjectInfo[] {
    return [...this.folders()]
      .map(([name, dir]) => {
        const files = ['storyboard.json', 'flow.ts', 'shared.ts', 'screens'].map((f) => path.join(dir, f)).filter((f) => existsSync(f));
        const screens = existsSync(path.join(dir, 'screens')) ? readdirSync(path.join(dir, 'screens')).filter((f) => f.endsWith('.ts')) : [];
        const changed = Math.max(0, ...[...files, ...screens.map((f) => path.join(dir, 'screens', f))].map((f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0));
        return { name, screens: screens.length, changed, windows: this.hubs.get(name)?.hub.editors ?? 0 };
      })
      .sort((a, b) => b.changed - a.changed);
  }

  /** A project, read from its folder the first time it is asked for. */
  hub(name: string): Hub | undefined {
    const known = this.hubs.get(name);
    if (known) {
      // Someone may have moved the folder away.
      if (isProject(known.hub.store.dir)) return known.hub;
      this.close(name);
    }
    const dir = this.folders().get(name);
    if (!dir) return undefined;
    const store = new Store(dir);
    const hub = new Hub(store, this.workshop);
    this.hubs.set(name, { hub, stop: store.watch() });
    return hub;
  }
  /** The projects that are open in a window. */
  get shown(): string[] {
    return [...this.hubs].filter(([, { hub }]) => hub.editors > 0).map(([name]) => name);
  }
  private close(name: string, moved?: string): void {
    const known = this.hubs.get(name);
    if (!known) return;
    this.hubs.delete(name);
    known.stop();
    known.hub.leave(moved);
  }
  stop(): void {
    for (const name of [...this.hubs.keys()]) this.close(name);
    void this.workshop.stop();
  }

  // ---- making and moving them ---------------------------------------------------------

  private changeable(): void {
    if (this.only !== undefined) throw new Refusal('이 편집기는 프로젝트 폴더 하나만 열도록 켜져 있어요.');
  }
  private fresh(name: string, self?: string): string {
    const why = badProjectName(name, this.names.filter((n) => n !== self));
    if (why) throw new Refusal(why);
    return path.join(this.home, name);
  }
  create(name: string, from: 'example' | 'blank' = 'example'): string {
    this.changeable();
    new Store(this.fresh(name), from === 'blank' ? blank() : starter());
    return name;
  }
  /** A project from a file someone sent. Never in the place of one that is there. */
  receive(name: string, text: string): string {
    this.changeable();
    const project = readImport(text);
    const pictures = readPictures(text);
    const free = freeProjectName(name, this.names);
    const store = new Store(this.fresh(free), project);
    for (const { name: emoji, id, bytes } of pictures) {
      store.addEmoji(emoji, Buffer.from(bytes, 'base64'), 'file');
      if (id) store.change({ type: 'emoji-id', name: emoji, id }, 'file');
    }
    return free;
  }
  rename(from: string, to: string): string {
    this.changeable();
    const dir = this.folders().get(from);
    if (!dir) throw new Refusal(`${from} 프로젝트가 없어요.`);
    if (from === to) return to;
    const next = this.fresh(to, from);
    this.close(from, to);
    renameSync(dir, next);
    return to;
  }
  /** Moves a project out of sight, and returns what `restore` needs. */
  remove(name: string): string {
    this.changeable();
    const dir = this.folders().get(name);
    if (!dir) throw new Refusal(`${name} 프로젝트가 없어요.`);
    this.close(name);
    const kept = `${name}.${Date.now()}`;
    mkdirSync(path.join(this.home, DELETED), { recursive: true });
    renameSync(dir, path.join(this.home, DELETED, kept));
    return kept;
  }
  restore(kept: string): string {
    this.changeable();
    const from = path.join(this.home, DELETED, path.basename(kept));
    if (!/\.\d+$/.test(kept) || !isProject(from)) throw new Refusal('지운 프로젝트를 찾을 수 없어요.');
    const name = path.basename(kept).replace(/\.\d+$/, '');
    renameSync(from, this.fresh(name));
    return name;
  }

  // ---- addresses ----------------------------------------------------------------------

  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean {
    const url = addressOf(req);
    if (url?.path !== '/sync') return false;
    if (!this.open && !isLocal(req)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return true;
    }
    this.server.handleUpgrade(req, socket, head, (ws) => {
      const hub = this.hub(url.query.get('project') ?? '');
      if (hub) hub.join(ws);
      else ws.close(GONE);
    });
    return true;
  }

  /** Answers the paths that belong to the projects. Returns false for everything else. */
  handle(req: IncomingMessage, res: ServerResponse): boolean {
    const url = addressOf(req);
    if (!url) {
      res.writeHead(400).end();
      return true;
    }
    if (isWorkerScript(url.path, url.query)) res.setHeader('content-security-policy', WORKER_RULES);
    const emoji = /^\/emojis\/([^/]+)\/(\w+)$/.exec(url.path);
    const shot = /^\/shots\/([^/]+)\/(\d+)$/.exec(url.path);
    if (!emoji && !shot && url.path !== '/mcp' && !url.path.startsWith('/api/')) return false;
    if (!this.open && !isLocal(req)) {
      res.writeHead(403).end();
      return true;
    }
    if (emoji) this.picture(emoji[1]!, emoji[2]!, req, res);
    else if (shot) {
      const png = req.method === 'GET' ? this.hub(shot[1]!)?.pictures.get(Number(shot[2])) : undefined;
      if (png) res.writeHead(200, { 'content-type': 'image/png', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }).end(png);
      else res.writeHead(404).end();
    } else if (url.path === '/mcp') {
      // Programs talk to it, never a page: a browser always says where a request comes from.
      if (req.headers.origin !== undefined || req.headers['sec-fetch-site'] !== undefined) {
        res.writeHead(403).end();
        return true;
      }
      answerMcp(this, req, res).catch((error) => {
        console.error(error);
        if (!res.headersSent) res.writeHead(500).end();
      });
    } else this.api(url.path.slice('/api/'.length), url.query, req, res);
    return true;
  }

  private picture(project: string, name: string, req: IncomingMessage, res: ServerResponse): void {
    const file = req.method === 'GET' ? this.hub(project)?.store.emojiFile(name) : undefined;
    if (!file) return void res.writeHead(404).end();
    const stream = createReadStream(file.path);
    stream.on('open', () => res.writeHead(200, { 'content-type': file.mime, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' }));
    stream.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(404).end()));
    stream.pipe(res);
  }

  private api(what: string, query: URLSearchParams, req: IncomingMessage, res: ServerResponse): void {
    const answer = (status: number, body: object) => void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const name = (query.get('name') ?? '').normalize('NFC').trim();
    const does: Record<string, (body: Buffer) => object> = {
      'projects/create': () => ({ name: this.create(name, query.get('from') === 'blank' ? 'blank' : 'example') }),
      'projects/receive': (body) => ({ name: this.receive(name, body.toString('utf8')) }),
      'projects/rename': () => ({ name: this.rename(name, (query.get('to') ?? '').normalize('NFC').trim()) }),
      'projects/delete': () => ({ kept: this.remove(name) }),
      'projects/restore': () => ({ name: this.restore(name) }),
      emoji: (body) => {
        const hub = this.hub(query.get('project') ?? '');
        if (!hub) throw new Refusal('프로젝트를 찾을 수 없어요.');
        return hub.store.addEmoji(name, body, 'upload');
      },
    };
    if (what === 'projects' && req.method === 'GET') return answer(200, { projects: this.list(), ...(this.only === undefined ? {} : { only: this.only }) });
    const act = Object.hasOwn(does, what) ? does[what] : undefined;
    if (!act) return void res.writeHead(404).end();
    if (req.method !== 'POST') return void res.writeHead(405).end();
    const most = what === 'emoji' ? EMOJI_BYTES : FILE_BYTES;
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // The rest is dropped, not kept.
      if (size <= most) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        if (size > most) throw new Refusal(what === 'emoji' ? '이모지는 256KB까지예요. 더 작은 그림으로 바꿔 주세요.' : '파일이 32MB를 넘어요.');
        answer(200, act(Buffer.concat(chunks)));
      } catch (error) {
        if (!(error instanceof Refusal)) console.error(error);
        answer(400, { message: error instanceof Refusal ? error.message : '처리하지 못했어요. 다시 해 주세요.' });
      }
    });
  }
}
