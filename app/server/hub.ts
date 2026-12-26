/** One project: its folder, and the windows it is open in. */
import type { WebSocket } from 'ws';
import { GONE, TRAVEL, type AgentMove, type FromEditor, type FromServer, type Shot, type View } from '../src/engine/protocol.ts';
import { Refusal } from '../src/engine/source.ts';
import { Mind } from './mind.ts';
import { pictureOf } from './picture.ts';
import type { Store } from './store.ts';
import type { Workshop } from './workshop.ts';

export class Hub {
  readonly store: Store;
  readonly mind: Mind;
  readonly workshop: Workshop;
  private readonly sockets = new Map<WebSocket, { name: string; view?: View }>();
  private last?: WebSocket;
  private count = 0;
  private readonly shots = new Map<number, (answer: { shot?: Shot; why?: string }) => void>();
  private asked = 0;
  /** The last pictures agents were given, so that people can see what they saw. */
  readonly pictures = new Map<number, Buffer>();
  private readonly moves: Array<AgentMove & { at: number }> = [];

  constructor(store: Store, workshop: Workshop) {
    this.store = store;
    this.workshop = workshop;
    this.mind = new Mind(store, workshop, store.dir);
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
      if (message.type === 'view') {
        const { type: _, ...view } = message;
        this.sockets.get(socket)!.view = view;
        this.last = socket;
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
  /** What the person at the window used last looks at. */
  get view(): View {
    return (this.last && this.sockets.get(this.last)?.view) ?? {};
  }
  /** Keeps a picture for a while and returns its number. */
  keep(png: Buffer): number {
    const id = ++this.asked;
    this.pictures.set(id, png);
    for (const old of this.pictures.keys()) if (this.pictures.size > 40) this.pictures.delete(old);
    return id;
  }
  /** A picture of one screen, or undefined when its code never got that far. */
  async picture(id: string, how: { phone?: boolean; menus?: boolean }) {
    await this.mind.look();
    const screen = this.mind.screens[id];
    return screen && pictureOf(this.workshop, this.store, id, screen, how);
  }
  /** Has the last used window draw the flow. */
  async shootFlow(command: string | undefined, patience = 10_000): Promise<{ shot?: Shot; why?: string }> {
    const socket = this.last;
    if (!socket) return { why: 'The picture of the whole flow needs the project open in the editor, and it is not. The links of every screen are in get_project, and see_screen with an id works without it.' };
    const ask = ++this.asked;
    try {
      return await new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ why: 'The editor did not answer in time. Its window may be asleep. Ask the user to bring it to the front.' }), patience);
        this.shots.set(ask, (answer) => (clearTimeout(timer), resolve(answer)));
        this.send(socket, { type: 'shoot', ask, ...(command ? { command } : {}) });
      });
    } finally {
      this.shots.delete(ask);
    }
  }
}
