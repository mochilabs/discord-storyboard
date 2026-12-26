/** One project: its folder, and the windows it is open in. */
import type { WebSocket } from 'ws';
import { GONE, TRAVEL, type AgentMove, type FromEditor, type FromServer, type Report, type Shot, type ShotAsk } from '../src/engine/protocol.ts';
import { Refusal } from '../src/engine/source.ts';
import type { Store } from './store.ts';

export class Hub {
  readonly store: Store;
  private readonly sockets = new Map<WebSocket, { name: string; report?: Report }>();
  private last?: WebSocket;
  private readonly waiting = new Set<() => void>();
  private count = 0;
  private readonly shots = new Map<number, (answer: { shot?: Shot; why?: string }) => void>();
  private asked = 0;
  /** The last pictures agents were given, so that people can see what they saw. */
  readonly pictures = new Map<number, Buffer>();
  private readonly moves: Array<AgentMove & { at: number }> = [];

  constructor(store: Store) {
    this.store = store;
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

  join(socket: WebSocket): void {
    const name = `editor-${++this.count}`;
    this.sockets.set(socket, { name });
    this.last ??= socket;
    this.send(socket, { type: 'state', ...this.store.state });
    if (this.moves.length) this.send(socket, { type: 'history', moves: this.moves.map(({ at, ...move }) => ({ ...move, ago: Date.now() - at })) });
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
      if (message.type === 'shot') {
        const { ask, shot, why } = message;
        return this.shots.get(ask)?.({ ...(shot ? { shot } : {}), ...(why ? { why } : {}) });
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
    this.moves.push({ ...move, at: Date.now() });
    if (this.moves.length > 300) this.moves.shift();
    if (wait && this.sockets.size) await new Promise((r) => setTimeout(r, TRAVEL));
  }

  /** Sends every window away: to the project's new name, or to the list. */
  leave(moved?: string): void {
    this.tell({ type: 'moved', ...(moved === undefined ? {} : { to: moved }) });
    for (const socket of this.sockets.keys()) socket.close(GONE);
  }

  get editors(): number {
    return this.sockets.size;
  }
  /** Keeps a picture for a while and returns its number. */
  keep(png: string): number {
    const id = ++this.asked;
    this.pictures.set(id, Buffer.from(png, 'base64'));
    for (const old of this.pictures.keys()) if (this.pictures.size > 40) this.pictures.delete(old);
    return id;
  }
  /** Has the last used editor draw a picture. */
  async shoot(what: ShotAsk, patience = 10_000): Promise<{ shot?: Shot; why?: string }> {
    const socket = this.last;
    if (!socket) return { why: 'No editor is open, and it is the editor that draws the picture. Ask the user to open the project.' };
    const ask = ++this.asked;
    try {
      return await new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ why: 'The editor did not answer in time. Its window may be asleep. Ask the user to bring it to the front.' }), patience);
        this.shots.set(ask, (answer) => (clearTimeout(timer), resolve(answer)));
        this.send(socket, { type: 'shoot', ask, ...what });
      });
    } finally {
      this.shots.delete(ask);
    }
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
}
