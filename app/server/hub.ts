/** Joins the project folder, the open editors and the MCP tools. */
import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { TRAVEL, type AgentMove, type FromEditor, type FromServer, type Report } from '../src/engine/protocol.ts';
import { Refusal } from '../src/engine/source.ts';
import { answerMcp } from './mcp.ts';
import { EMOJI_BYTES, Store } from './store.ts';

/**
 * Only this computer, and only pages this server gave out. Without this, any website open in the
 * browser could reach localhost and change the project.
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

export class Hub {
  readonly store: Store;
  /** Set to answer every address, such as a tunnel. Then anyone who knows it can change the project. */
  readonly open: boolean;
  private readonly sockets = new Map<WebSocket, { name: string; report?: Report }>();
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
  private last?: WebSocket;
  private readonly waiting = new Set<() => void>();
  private count = 0;

  constructor(store: Store, { open = false } = {}) {
    this.store = store;
    this.open = open;
    store.onChange((event) => {
      const { project, versions } = store;
      if (event.kind === 'write') this.tell({ type: 'write', file: event.file, text: project.files[event.file]!, version: versions[event.file]!, by: event.by }, event.by);
      else this.tell({ type: 'state', project, versions, by: event.by, ...(event.renamed ? { renamed: event.renamed } : {}) });
    });
  }

  private send(socket: WebSocket, message: FromServer): void {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  }
  tell(message: FromServer, except?: string): void {
    for (const [socket, { name }] of this.sockets) if (name !== except) this.send(socket, message);
  }

  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean {
    if (addressOf(req)?.path !== '/sync') return false;
    if (!this.open && !isLocal(req)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return true;
    }
    this.server.handleUpgrade(req, socket, head, (ws) => this.join(ws));
    return true;
  }

  private join(socket: WebSocket): void {
    const name = `editor-${++this.count}`;
    this.sockets.set(socket, { name });
    this.last ??= socket;
    this.send(socket, { type: 'state', ...this.store.state });
    socket.on('close', () => {
      this.sockets.delete(socket);
      if (this.last === socket) this.last = [...this.sockets.keys()].at(-1);
    });
    socket.on('error', () => socket.terminate());
    socket.on('message', (raw) => {
      let message: FromEditor;
      try {
        message = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (message.type === 'report') {
        this.sockets.get(socket)!.report = message.report;
        this.last = socket;
        for (const wake of this.waiting) wake();
        return;
      }
      if (message.type !== 'op' && message.type !== 'export') return;
      const { id } = message;
      try {
        if (message.type === 'export') return this.send(socket, { type: 'done', id, folder: this.store.exportBot() });
        const { op } = message;
        const now = op.type === 'write' ? this.store.versions[op.file] : undefined;
        if (op.type === 'write' && op.version !== undefined && now !== undefined && op.version !== now) {
          this.send(socket, { type: 'stale', id, file: op.file, text: this.store.project.files[op.file]!, version: now });
          return;
        }
        const { links, unsure } = this.store.change(op, name);
        this.send(socket, { type: 'done', id, links, unsure, ...(op.type === 'write' ? { version: this.store.versions[op.file]! } : {}) });
      } catch (error) {
        if (!(error instanceof Refusal)) console.error(error);
        this.send(socket, { type: 'refused', id, message: error instanceof Refusal ? error.message : `저장하지 못했어요. ${(error as Error).message}` });
      }
    });
  }

  /** Shows the editors where an agent is. Before a change it takes as long as the cursor needs to get there. */
  async agent(move: AgentMove, wait = false): Promise<void> {
    this.tell({ type: 'agent', ...move });
    if (wait && this.sockets.size) await new Promise((r) => setTimeout(r, TRAVEL));
  }

  get editors(): number {
    return this.sockets.size;
  }
  /** What the last used editor shows, once it has run the code as it is now. */
  async report(patience = 5000): Promise<{ report: Report; current: boolean } | undefined> {
    const fresh = () => {
      const report = this.last && this.sockets.get(this.last)?.report;
      if (!report) return undefined;
      const files = Object.keys(this.store.project.files);
      return { report, current: files.every((f) => report.versions[f] === this.store.versions[f]) };
    };
    if (!this.sockets.size) return undefined;
    const now = fresh();
    if (now?.current) return now;
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.waiting.delete(wake);
        resolve();
      };
      const wake = () => fresh()?.current && finish();
      const timer = setTimeout(finish, patience);
      this.waiting.add(wake);
    });
    return fresh();
  }

  /** Answers the paths that belong to the project. Returns false for everything else. */
  handle(req: IncomingMessage, res: ServerResponse): boolean {
    const url = addressOf(req);
    if (!url) {
      res.writeHead(400).end();
      return true;
    }
    if (isWorkerScript(url.path, url.query)) res.setHeader('content-security-policy', WORKER_RULES);
    const emoji = /^\/emojis\/(\w+)$/.exec(url.path)?.[1];
    const ours = emoji !== undefined || url.path === '/mcp' || url.path === '/api/emoji';
    if (!ours) return false;
    if (!this.open && !isLocal(req)) {
      res.writeHead(403).end();
      return true;
    }
    if (emoji !== undefined) {
      const file = this.store.emojiFile(emoji);
      if (!file || req.method !== 'GET') res.writeHead(404).end();
      else {
        const stream = createReadStream(file.path);
        stream.on('open', () => res.writeHead(200, { 'content-type': file.mime, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' }));
        stream.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(404).end()));
        stream.pipe(res);
      }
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
    } else if (req.method !== 'POST') res.writeHead(405).end();
    else this.upload(url.query.get('name') ?? '', req, res);
    return true;
  }

  private upload(name: string, req: IncomingMessage, res: ServerResponse): void {
    const chunks: Buffer[] = [];
    let size = 0;
    const answer = (status: number, body: object) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // One byte over is enough to say no; the rest is dropped, not kept.
      if (size <= EMOJI_BYTES + 1) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        if (size > EMOJI_BYTES) throw new Refusal('이모지는 256KB까지예요. 더 작은 그림으로 바꿔 주세요.');
        answer(200, this.store.addEmoji(name, Buffer.concat(chunks), 'upload'));
      } catch (error) {
        if (!(error instanceof Refusal)) console.error(error);
        answer(400, { message: error instanceof Refusal ? error.message : '이모지를 저장하지 못했어요.' });
      }
    });
  }
}
