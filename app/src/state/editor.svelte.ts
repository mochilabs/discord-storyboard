/** Everything the editor knows: the project, what is open, what it drew. The components only show it and call it. */
import { botCode } from '../engine/botcode.ts';
import { bundle, reachable, zip } from '../engine/bundle.ts';
import { find, handleOf, insert, move, remove, shape, targetFor, targetForNew, typeOfKind, type Change, type Kind, type Part, type Target, type World } from '../engine/change.ts';
import { readFields, writeField, type Field, type Prop } from '../engine/inspect.ts';
import { FLOW, SHARED, fileOf, idOf } from '../engine/names.ts';
import { badId, difference, EXTENSION, exportProject, freeId, merge, type Op, type Project } from '../engine/project.ts';
import { agentIn, GONE, type AgentMove, type FromServer, type Report, type ShotAsk, type Taken } from '../engine/protocol.ts';
import type { Command, EmojiIds, Failure, Outcome, ScreenResult } from '../engine/run.ts';
import { Refusal } from '../engine/source.ts';
import { newMessage, newModal } from '../engine/starter.ts';
import { unitsAt, worldOf } from '../engine/world.ts';
import { monaco, setScreenIds } from '../ui/monaco.ts';
import { previewHtml, type RenderOptions } from '../../../src/index.ts';
import { boardOf, breaks } from './board.ts';
import { Runner } from './runner.ts';
import { shoot } from './shot.ts';
import { addressOf, ask as request, emojiUrl, PROJECT } from './where.ts';

type Model = monaco.editor.ITextModel;
export interface Tab {
  file: string;
  /** False for the one tab the next click may reuse. */
  kept: boolean;
}
export interface Notice {
  text: string;
  bad?: boolean;
  /** Stays until it is answered. */
  stay?: boolean;
  action?: { label: string; run: () => void };
}
/** Someone working through MCP. */
export interface Agent extends AgentMove {
  color: number;
  /** False a while after the last thing it did. */
  busy: boolean;
  /** Goes up with every change it makes. */
  hits: number;
}
/** One thing an agent did. Several of the same in a row are one, done several times. */
export interface Deed {
  key: number;
  act: AgentMove['act'];
  file?: string;
  at: number;
  times: number;
  step?: [number, number];
  /** What it was given to look at. */
  shot?: Taken;
}
/** An agent and everything it did, the last first. It stays here after its cursor has gone. */
export interface Member {
  name: string;
  color: number;
  deeds: Deed[];
}
/** A component of the picture by its unit, or a new one from the toolbar. */
export type What = string | { add: Kind };
interface Drawn extends ScreenResult {
  /** The code this came from. */
  source: string;
  shared: string;
}
/** A change to several files that is undone as one. */
interface Group {
  after: Map<Model, number>;
  undo: () => void;
}

/** Done the moment they are told of. The others are told of twice: on the way, and once done. */
const AT_ONCE = new Set<AgentMove['act']>(['look', 'read', 'show', 'emoji', 'export']);
const UI = `storyboard:ui:${PROJECT}`;
const LAST_GOOD = `storyboard:drawn:${PROJECT}`;
const EMPTY: Project = { order: [], files: {}, trash: [], emojis: {} };

const saved = (key: string): any => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}');
  } catch {
    return {};
  }
};

class Editor {
  // ---- the project
  project = $state.raw<Project>(EMPTY);
  /** What is in the editor now, which may be ahead of the server. */
  texts = $state.raw<Record<string, string>>({});
  connected = $state(false);
  loaded = $state(false);
  unsaved = $state.raw<ReadonlySet<string>>(new Set());

  // ---- what the code built
  screens = $state.raw<Record<string, Drawn>>({});
  errors = $state.raw<Record<string, Failure>>({});
  commands = $state.raw<Command[]>([]);

  // ---- what is open
  tabs = $state.raw<Tab[]>([]);
  active = $state<string | undefined>();
  current = $state<string | undefined>();
  view = $state<'screen' | 'flow'>('flow');
  only = $state<string | undefined>();
  zoom = $state(0.75);
  selected = $state<string | undefined>();
  /** Goes up when the picture should bring what is selected into view. */
  shown = $state(0);
  listOpen = $state(true);
  /** Shows the screens under their commands, once there are several. */
  grouped = $state(true);
  /** The parts of the list that are closed, by name. */
  folded = $state<Record<string, boolean>>({});
  pane = $state<'code' | 'picture'>('code');
  sizes = $state({ list: 232, picture: 0.5 });
  notice = $state.raw<Notice | undefined>();
  agents = $state.raw<Agent[]>([]);
  crew = $state.raw<Member[]>([]);
  crewOpen = $state(false);
  private deeds = 0;
  /** The agent whose work the picture and the code go along with. */
  following = $state<string | undefined>();
  /** When the person here last did something. */
  private touched = 0;
  jumping = $state(false);
  problemsOpen = $state(false);
  simulating = $state(false);
  /** The two halves of the editor. One of them is always there. */
  showCode = $state(true);
  showPicture = $state(true);
  /** The list row being named: a new screen, or one that exists. */
  naming = $state.raw<{ id?: string; after?: string; start?: string; reason?: string; at?: number } | undefined>();

  /** How screens are drawn, in the picture and in the simulator. */
  drawing = $derived<RenderOptions>({
    lang: 'ko',
    app: { name: '내 봇' },
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    emoji: (e) => (e.name && Object.hasOwn(this.project.emojis, e.name) ? emojiUrl(e.name) : undefined),
  });
  board = $derived(
    boardOf(
      { project: this.project, texts: this.texts, screens: this.screens, errors: this.errors, commands: this.commands, lineOf: (id) => this.lineOf(id) },
      this.drawing,
    ),
  );
  rows = $derived(this.board.rows);
  world = $derived<World>(worldOf(this.texts, this.screens));
  /** A picture from before an error, so its positions in the code can no longer be trusted. */
  stale = $derived(new Set(this.project.order.filter((id) => this.errors[fileOf(id)] && this.screens[id])));

  editor?: monaco.editor.IStandaloneCodeEditor;
  /** Set while a component is dragged: the picture must not change under the pointer. */
  dragging = $state(false);

  private readonly models = new Map<string, Model>();
  private readonly views = new Map<string, monaco.editor.ICodeEditorViewState | null>();
  private readonly bases = new Map<string, { text: string; version: number }>();
  /** By file as it is held, not by name: a rename may come before the answer does. */
  private readonly sending = new Set<Model>();
  private readonly runner = new Runner();
  private readonly runs = new Map<string, number>();
  private readonly late = new Map<string, number>();
  private readonly edited = new Map<string, number>();
  private sendTimer = 0;
  private reportTimer = 0;
  private noticeTimer = 0;
  private readonly agentTimers = new Map<string, number[]>();
  private goodShared = '';
  private emojiKey = '';
  private socket?: WebSocket;
  private asked = 0;
  private readonly answers = new Map<number, { ok: (m: { links?: number; unsure?: number; version?: number; folder?: string }) => void; no: (e: Error) => void }>();
  private made = 0;
  private closed: Array<{ tab: Tab; at: number }> = [];
  private recent: string[] = [];
  private readonly past: Array<() => Promise<unknown>> = [];
  private groups: Group[] = [];
  /** Changes that come from the server or a rename, not from typing. */
  private quiet = false;
  /** Set while the panel writes: it knows which component it is about. */
  private own = false;

  start(): void {
    const ui = saved(UI);
    this.tabs = Array.isArray(ui.tabs) ? ui.tabs : [];
    this.active = ui.active;
    this.current = ui.current;
    this.view = ui.view === 'screen' ? 'screen' : 'flow';
    this.zoom = typeof ui.zoom === 'number' ? ui.zoom : 0.75;
    this.listOpen = ui.listOpen !== false;
    this.grouped = ui.grouped !== false;
    this.folded = ui.folded ?? {};
    this.crewOpen = ui.crewOpen === true;
    this.showCode = ui.showCode !== false;
    this.showPicture = ui.showPicture !== false || !this.showCode;
    if (ui.sizes) this.sizes = { ...this.sizes, ...ui.sizes };
    this.screens = saved(LAST_GOOD);
    $effect.root(() => {
      $effect(() => {
        const { tabs, active, current, view, zoom, listOpen, showCode, showPicture, crewOpen, grouped } = this;
        const sizes = $state.snapshot(this.sizes);
        const folded = $state.snapshot(this.folded);
        try {
          localStorage.setItem(UI, JSON.stringify({ tabs, active, current, view, zoom, listOpen, showCode, showPicture, crewOpen, grouped, folded, sizes }));
        } catch {
          // Only comfort is lost: the project itself is on the server.
        }
      });
      $effect(() => {
        if (this.loaded) setScreenIds(this.project.order);
      });
      $effect(() => {
        void [this.rows, this.screens, this.current, this.selected, this.unsaved];
        clearTimeout(this.reportTimer);
        this.reportTimer = window.setTimeout(() => this.report(), 120);
      });
    });
    this.connect();
  }

  // ---- the server ---------------------------------------------------------------

  private connect(): void {
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/sync?project=${encodeURIComponent(PROJECT)}`);
    this.socket = socket;
    socket.onmessage = ({ data }) => this.receive(JSON.parse(data));
    socket.onclose = ({ code }) => {
      if (code === GONE) return location.replace(`/?gone=${encodeURIComponent(PROJECT)}`);
      this.connected = false;
      this.sending.clear();
      for (const { no } of this.answers.values()) no(new Refusal('서버와 끊겨서 바꾸지 못했어요. 다시 이어지면 한 번 더 해 주세요.'));
      this.answers.clear();
      setTimeout(() => this.connect(), 800);
    };
  }

  private receive(message: FromServer): void {
    switch (message.type) {
      case 'state':
        this.connected = true;
        this.takeState(message);
        break;
      case 'write':
        this.takeText(message.file, message.text, message.version);
        // The picture shows it with a cursor.
        if (agentIn(message.by) && !this.showPicture) this.say({ text: `${agentIn(message.by)}: ${message.file} 파일을 고쳤어요.`, action: { label: '보기', run: () => this.open(message.file, { keep: true }) } });
        break;
      case 'stale': {
        this.answers.delete(message.id);
        const model = this.models.get(message.file);
        if (model) this.sending.delete(model);
        this.takeText(message.file, message.text, message.version);
        break;
      }
      case 'done': {
        this.answers.get(message.id)?.ok(message);
        this.answers.delete(message.id);
        break;
      }
      case 'refused':
        this.answers.get(message.id)?.no(new Refusal(message.message));
        this.answers.delete(message.id);
        break;
      case 'show':
        this.show(message.screen);
        break;
      case 'shoot': {
        const { ask, ...what } = message;
        const answer = (rest: object) => this.socket?.readyState === WebSocket.OPEN && this.socket.send(JSON.stringify({ type: 'shot', ask, ...rest }));
        this.shot(what).then(
          (shot) => answer({ shot }),
          (error) => answer({ why: (error as Error).message }),
        );
        break;
      }
      case 'moved':
        if (message.to === undefined) break;
        this.socket!.onclose = null;
        location.replace(addressOf(message.to));
        break;
      case 'agent':
        this.agentMoved(message);
        break;
      case 'history':
        // Told again after the connection was lost, and known already.
        if (!this.crew.length) for (const { ago, ...move } of message.moves) ago < 60_000 ? this.agentMoved(move, Date.now() - ago) : this.note(move, Date.now() - ago);
    }
  }

  /** One screen as a page of its own, with the mark of every component when it is to be pressed. */
  pageOf(id: string, more: Partial<RenderOptions> = {}): string | undefined {
    const s = this.screens[id];
    return s && previewHtml({ [id]: { title: s.title, ephemeral: s.ephemeral, ...(s.modal ? { modal: s.tree as any } : { message: s.tree as any }) } }, { ...this.drawing, ...more });
  }
  private async shot({ screen, command, phone, menus }: ShotAsk) {
    if (screen === undefined) {
      if (command && !this.commands.some((c) => c.name === command)) throw new Refusal(`No command ${command}. Commands: ${[...new Set(this.commands.map((c) => c.name))].join(', ') || 'none'}`);
      return shoot(this.board.html(command).replace(/<details class="problems"[^]*?<\/details>/, ''), { scale: 1 });
    }
    const html = this.pageOf(screen);
    if (!html) throw new Refusal(`${screen} has never been drawn: ${this.errors[fileOf(screen)]?.message ?? 'it is still being run'}`);
    const card = phone ? 340 : 460;
    return shoot(html.replace('</style>', `body{padding:16px}.dsb-sheet{columns:auto}.dsb-card{--dsb-width:${card}px;width:${card}px;margin:0}</style>`), { width: card + 32, scale: 1.5, ...(menus ? { menus } : {}) });
  }

  // ---- agents ---------------------------------------------------------------------

  /** Writes down what an agent does, and returns its color. */
  private note({ name, act, file, done, step, shot }: AgentMove, at: number): number {
    const old = this.crew.find((c) => c.name === name);
    const free = [0, 1, 2, 3, 4, 5].find((c) => !this.crew.some((o) => o.color === c));
    const member = old ?? { name, color: free ?? this.crew.length % 6, deeds: [] };
    const [last, ...before] = member.deeds;
    const atOnce = AT_ONCE.has(act);
    // Going there and having done it are one thing, and so are the parts of one screen and changes to one file in a row.
    const same = last?.act === act && (done && act !== 'write' ? true : (atOnce || act === 'write') && last.file === file);
    const base: Deed = same ? last : { key: ++this.deeds, act, at, times: 0 };
    // On the way to a new screen the file is only where it will be put.
    const known = act === 'add' && !done ? undefined : file;
    const deed: Deed = { ...base, at, times: base.times + (atOnce || (done && !step) ? 1 : 0), ...(known ? { file: known } : {}), ...(step ? { step } : {}), ...(shot ? { shot } : {}) };
    const now: Member = { ...member, deeds: [deed, ...(same || !last ? before : member.deeds)].slice(0, 100) };
    this.crew = old ? this.crew.map((c) => (c === old ? now : c)) : [...this.crew, now];
    return member.color;
  }
  private agentMoved({ name, act, file, start, end, done, step, shot }: AgentMove, at = Date.now()): void {
    const color = this.note({ name, act, done, step, shot, ...(file ? { file } : {}) }, at);
    const ago = Date.now() - at;
    const old = this.agents.find((a) => a.name === name);
    const others = this.agents.filter((a) => a !== old);
    const now: Agent = { name, act, ...(file ? { file } : {}), ...(start !== undefined && end !== undefined ? { start, end } : {}), color, busy: ago < 3500, hits: (old?.hits ?? 0) + (done ? 1 : 0) };
    // Where it already was, so that a new move does not change its place in the row of names.
    this.agents = old ? this.agents.map((a) => (a === old ? now : a)) : [...others.slice(-7), now];
    for (const timer of this.agentTimers.get(name) ?? []) clearTimeout(timer);
    this.agentTimers.set(name, [
      window.setTimeout(() => (this.agents = this.agents.map((a) => (a.name === name ? { ...a, busy: false } : a))), Math.max(0, 3500 - ago)),
      window.setTimeout(() => {
        this.agents = this.agents.filter((a) => a.name !== name);
        this.agentTimers.delete(name);
        if (this.following === name) this.following = undefined;
      }, 60_000 - ago),
    ]);
    // Someone who only watches is taken along. Whoever is at work here, or looks at one screen, is left where they are.
    if (!old && this.view === 'flow' && !this.following && (!this.touched || performance.now() - this.touched > 10_000)) this.following = name;
    if (this.following === name) this.goAlong();
  }
  /** Anything done by hand is the end of going along with someone else. */
  touch(): void {
    this.touched = performance.now();
    this.following = undefined;
  }
  follow(name: string): void {
    this.following = this.following === name ? undefined : name;
    this.goAlong();
  }
  /** Opens what the followed agent works on, without taking the focus. */
  private goAlong(): void {
    const file = this.agents.find((a) => a.name === this.following)?.file;
    if (file && file !== this.active) this.open(file);
  }
  /** Where an agent is in the picture: components, the best guess first, and the screen or command around them. Nothing while the picture is behind the code. */
  placeOf({ file, start, end }: Agent): { units: string[]; node?: string } | undefined {
    const source = file && this.texts[file];
    if (!file || source === undefined) return { units: [] };
    if (file === FLOW) {
      const near = source.slice(source.lastIndexOf('\n', (start ?? 0) - 1) + 1, Math.max(end ?? 0, (start ?? 0) + 1) + 80);
      const command = (start !== undefined && this.commands.find((c) => near.includes(`'${c.name}'`))) || this.commands[0];
      return { units: [], ...(command ? { node: command.name } : {}) };
    }
    const id = idOf(file);
    if (id && this.screens[id]?.source !== source && !this.errors[file]) return undefined;
    return { units: start === undefined || end === undefined ? [] : unitsAt(this.world, file, { start, end }), ...(id ? { node: id } : {}) };
  }

  private ask(op: Op | { type: 'export' }): Promise<{ links?: number; unsure?: number; version?: number; folder?: string }> {
    if (this.socket?.readyState !== WebSocket.OPEN) return Promise.reject(new Refusal('서버와 끊겨 있어요. 다시 이어지면 해 주세요.'));
    const id = ++this.asked;
    this.socket.send(JSON.stringify(op.type === 'export' ? { type: 'export', id } : { type: 'op', id, op }));
    return new Promise((ok, no) => this.answers.set(id, { ok, no }));
  }

  private takeState({ project, versions, renamed, by }: Extract<FromServer, { type: 'state' }>): void {
    if (renamed) this.followRename(renamed.from, renamed.to);
    const first = !this.loaded;
    const gone = this.project.order.filter((id) => !project.order.includes(id));
    const come = project.order.filter((id) => !this.project.order.includes(id));
    for (const [file, text] of Object.entries(project.files)) this.takeText(file, text, versions[file]!);
    for (const file of [...this.models.keys()]) if (!(file in project.files)) this.drop(file);
    this.project = project;
    this.refreshTexts();
    this.loaded = true;

    const exists = (file: string) => file in project.files;
    this.tabs = this.tabs.filter((t) => exists(t.file));
    if (!this.current || !project.order.includes(this.current)) this.current = this.recent.map(idOf).find((id) => id && project.order.includes(id)) ?? project.order[0];
    if (this.active && !exists(this.active)) this.active = this.lastUsed();
    if (first && !this.tabs.length && this.current) this.open(fileOf(this.current), { keep: true });
    this.attach();
    // What was typed while the server was away.
    if (this.unsaved.size) this.soon(0);

    // An emoji shows up in what the code builds, so a changed list means running it all again.
    const emojiKey = JSON.stringify(this.emojiIds());
    if (first || emojiKey !== this.emojiKey) {
      this.emojiKey = emojiKey;
      void this.runAll();
    } else for (const id of come) void this.run(fileOf(id));
    const agent = agentIn(by);
    if (agent && (gone.length || (come.length && !this.showPicture)) && !renamed) this.say({ text: come.length ? `${agent}: ${come.join(', ')} 화면을 만들었어요.` : `${agent}: ${gone.join(', ')} 화면을 지웠어요.` });
  }

  /** Text from elsewhere. What was typed here and is not there yet is kept, side by side when it can be. */
  private takeText(file: string, text: string, version: number): void {
    const base = this.bases.get(file);
    if (base && base.version === version && base.text === text) return;
    const model = this.modelOf(file, text);
    const mine = model.getValue();
    this.bases.set(file, { text, version });
    if (mine === text) return this.markSaved(file);
    const both = base ? merge(base.text, mine, text) : text;
    if (both === undefined) {
      this.say({ text: `${file} 파일을 다른 곳에서도 고쳤어요. 이 창의 코드를 남겼어요.`, bad: true, stay: true, action: { label: '다른 쪽 코드로 바꾸기', run: () => this.write(file, text) } });
      this.soon();
      return;
    }
    this.quietly(() => this.write(file, both));
    if (both === text) this.markSaved(file);
    else this.soon();
  }

  private markSaved(file: string): void {
    if (this.unsaved.has(file)) this.unsaved = new Set([...this.unsaved].filter((f) => f !== file));
  }

  private soon(wait = 250): void {
    clearTimeout(this.sendTimer);
    this.sendTimer = window.setTimeout(() => this.send(), wait);
  }
  /** Sends every file that differs from the server's, one version at a time each. */
  send(): void {
    for (const [file, model] of this.models) {
      const base = this.bases.get(file);
      const text = model.getValue();
      if (!base || base.text === text || this.sending.has(model)) continue;
      if (this.socket?.readyState !== WebSocket.OPEN) return;
      this.sending.add(model);
      const settle = (then: (file: string) => void) => {
        this.sending.delete(model);
        // The file may have another name by now, or be gone.
        const name = this.fileFor(model);
        if (!name) return;
        then(name);
        if (model.getValue() === this.bases.get(name)?.text) this.markSaved(name);
        else this.soon(0);
      };
      this.ask({ type: 'write', file, text, version: base.version }).then(
        ({ version }) => settle((name) => this.bases.set(name, { text, version: version! })),
        (error) => {
          const renamed = this.fileFor(model) !== file;
          this.sending.delete(model);
          if (renamed) return this.soon(0);
          this.fail(error);
        },
      );
    }
  }

  private report(): void {
    if (!this.loaded || this.socket?.readyState !== WebSocket.OPEN || this.unsaved.size) return;
    // Every file must have run as it is now, or have failed to.
    const settled = this.project.order.every((id) => this.errors[fileOf(id)] || (this.screens[id]?.source === this.texts[fileOf(id)] && this.screens[id]?.shared === this.goodShared));
    if (!settled) return;
    const report: Report = {
      versions: Object.fromEntries([...this.bases].filter(([file]) => file in this.project.files).map(([file, { version }]) => [file, version])),
      screens: Object.fromEntries(Object.entries(this.screens).map(([id, s]) => [id, { title: s.title, modal: s.modal, links: s.links, stopped: Boolean(this.errors[fileOf(id)]) }])),
      problems: this.rows.map(({ level, file, message, line, missing }) => ({ level, file, message, ...(line ? { line } : {}), ...(missing ? { missing } : {}) })),
      ...(this.current ? { current: this.current } : {}),
    };
    const unit = this.selected ? this.world.units.get(this.selected) : undefined;
    const source = unit && this.world.scans[unit.file]?.source;
    if (unit && source) report.selected = { file: unit.file, line: source.slice(0, unit.start).split('\n').length, code: source.slice(unit.start, unit.end) };
    this.socket.send(JSON.stringify({ type: 'report', report }));
  }

  // ---- texts ----------------------------------------------------------------------

  modelOf(file: string, text = this.project.files[file] ?? ''): Model {
    let model = this.models.get(file);
    if (model) return model;
    // A screen's address is not its name, so renaming it keeps its undo steps.
    const address = file === FLOW || file === SHARED ? file : `screens/s${++this.made}.ts`;
    model = monaco.editor.createModel(text, 'typescript', monaco.Uri.parse(`file:///${address}`));
    model.updateOptions({ tabSize: 2, insertSpaces: true });
    model.onDidChangeContent(() => this.typed(this.fileFor(model!)!));
    this.models.set(file, model);
    return model;
  }
  fileFor(model: Model): string | undefined {
    for (const [file, m] of this.models) if (m === model) return file;
    return undefined;
  }

  /** The selected component as code: units are counted from the top of a file, so an edit above gives them other numbers. */
  private anchor?: { file: string; text: string; start: number };
  private anchorTo(id: string | undefined): void {
    const unit = id ? this.world.units.get(id) : undefined;
    const source = unit && this.world.scans[unit.file]?.source;
    this.anchor = unit && source !== undefined ? { file: unit.file, text: source.slice(unit.start, unit.end), start: unit.start } : undefined;
  }
  private followAnchor(file: string, before: string): void {
    const { anchor } = this;
    if (!anchor || anchor.file !== file || !this.selected) return;
    const now = this.texts[file]!;
    const edit = difference(before, now);
    if (edit.end <= anchor.start) anchor.start += now.length - before.length;
    if (!this.world.scans[file]) return; // Half typed. It is looked for again once the code can be read.
    const same = [...this.world.units.values()].filter((u) => u.file === file && now.slice(u.start, u.end) === anchor.text);
    const nearest = same.sort((a, b) => Math.abs(a.start - anchor.start) - Math.abs(b.start - anchor.start))[0];
    this.selected = nearest?.id;
    if (nearest) anchor.start = nearest.start;
  }

  private typed(file: string): void {
    const before = this.texts[file] ?? '';
    this.refreshTexts();
    if (!this.own) this.followAnchor(file, before);
    if (this.models.get(file)!.getValue() !== this.bases.get(file)?.text) this.unsaved = new Set([...this.unsaved, file]);
    if (!this.quiet) {
      this.touch();
      this.edited.set(file, performance.now());
      this.keep(file);
      this.soon();
    }
    clearTimeout(this.runs.get(file));
    this.runs.set(
      file,
      window.setTimeout(() => void this.run(file), this.quiet ? 0 : 200),
    );
  }
  private refreshTexts(): void {
    this.texts = Object.fromEntries([...this.models].map(([file, model]) => [file, model.getValue()]));
  }

  /** Changes only the stretch that differs, so the cursor, folds and undo steps stay. */
  private write(file: string, text: string): void {
    const model = this.modelOf(file);
    const { start, end, text: put } = difference(model.getValue(), text);
    if (start === end && !put) return;
    // A cut between the halves of an emoji would corrupt it.
    const range = monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end));
    const safe = model.getOffsetAt(range.getStartPosition()) === start && model.getOffsetAt(range.getEndPosition()) === end;
    model.pushEditOperations([], [safe ? { range, text: put } : { range: model.getFullModelRange(), text }], () => null);
  }
  private quietly(change: () => void): void {
    this.quiet = true;
    try {
      change();
    } finally {
      this.quiet = false;
    }
  }

  private drop(file: string): void {
    const model = this.models.get(file);
    if (model) this.sending.delete(model);
    model?.dispose();
    for (const map of [this.models, this.bases, this.views, this.edited] as Array<Map<string, unknown>>) map.delete(file);
    const id = idOf(file);
    this.markSaved(file);
    this.errors = without(this.errors, file);
    if (id) this.screens = without(this.screens, id);
  }

  private followRename(from: string, to: string): void {
    const [old, now] = [fileOf(from), fileOf(to)];
    for (const map of [this.models, this.bases, this.views, this.edited, this.runs, this.late] as Array<Map<string, any>>) {
      if (!map.has(old)) continue;
      const value = map.get(old);
      map.delete(old);
      map.set(now, value);
    }
    const file = (f: string) => (f === old ? now : f);
    this.unsaved = new Set([...this.unsaved].map(file));
    this.tabs = this.tabs.map((t) => ({ ...t, file: file(t.file) }));
    this.recent = this.recent.map(file);
    this.closed = this.closed.map((c) => ({ ...c, tab: { ...c.tab, file: file(c.tab.file) } }));
    if (this.active === old) this.active = now;
    if (this.current === from) this.current = to;
    // Component names hold the file, so the old ones mean nothing now.
    this.selected = undefined;
    this.screens = without(this.screens, from);
    this.errors = without(this.errors, old);
  }

  // ---- running ------------------------------------------------------------------------

  private emojiIds(): EmojiIds {
    return Object.fromEntries(Object.entries(this.project.emojis).map(([name, e], i) => [name, { id: e.id ?? String(10n ** 17n + BigInt(i)), animated: e.animated }]));
  }
  private job(file: string, source: string, shared = this.goodShared): Promise<Outcome> {
    return this.runner.run({ file, source, shared, emojis: this.emojiIds() });
  }

  async runAll(): Promise<void> {
    await this.run(SHARED, true);
    await this.run(FLOW);
  }

  private async run(file: string, everything = false): Promise<void> {
    const source = this.models.get(file)?.getValue();
    if (source === undefined) return;
    const outcome = await this.job(file, source, file === SHARED ? source : this.goodShared);
    if (this.models.get(file)?.getValue() !== source) return; // Typed on since: another run is coming.
    if (file === SHARED) {
      const changed = !('error' in outcome) && this.goodShared !== source;
      if (changed) this.goodShared = source;
      this.settle(file, outcome);
      if (changed || everything) await Promise.all(this.project.order.map((id) => this.run(fileOf(id))));
      return;
    }
    this.settle(file, outcome);
  }

  private settle(file: string, outcome: Outcome): void {
    clearTimeout(this.late.get(file));
    if ('error' in outcome) {
      // Half-typed code is not an error yet. It becomes one a second after the last key.
      const wait = this.errors[file] ? 0 : Math.max(0, 1000 - (performance.now() - (this.edited.get(file) ?? -1000)));
      const source = this.models.get(file)?.getValue();
      const show = () => {
        if (this.models.get(file)?.getValue() === source) this.errors = { ...this.errors, [file]: outcome.error };
      };
      if (wait) this.late.set(file, window.setTimeout(show, wait));
      else show();
      return;
    }
    if (this.errors[file]) this.errors = without(this.errors, file);
    if ('commands' in outcome) this.commands = outcome.commands;
    const id = idOf(file);
    if ('screen' in outcome && id) {
      this.screens = { ...this.screens, [id]: { ...outcome.screen, source: this.models.get(file)!.getValue(), shared: this.goodShared } };
      try {
        localStorage.setItem(LAST_GOOD, JSON.stringify(this.screens));
      } catch {
        // Without it a broken screen shows its error instead of its last picture after a reload.
      }
    }
  }

  // ---- open files ------------------------------------------------------------------------

  /** One place decides what is current: the list, the tabs and the picture all follow. */
  open(file: string, { keep = false, focus = false, line, select }: { keep?: boolean; focus?: boolean; line?: number; select?: { start: number; end: number } } = {}): void {
    if (!(file in this.project.files)) return;
    this.saveView();
    if (!this.tabs.some((t) => t.file === file)) {
      const at = this.tabs.findIndex((t) => !t.kept);
      if (!keep && at >= 0) this.tabs = this.tabs.with(at, { file, kept: false });
      else {
        const next = this.tabs.findIndex((t) => t.file === this.active) + 1 || this.tabs.length;
        this.tabs = this.tabs.toSpliced(next, 0, { file, kept: keep });
      }
    } else if (keep) this.keep(file);
    // The first file is on screen without having been opened: it is a place to go back to as well.
    const seen = this.active ? [this.active, ...this.recent] : this.recent;
    this.active = file;
    this.recent = [...new Set([file, ...seen])].slice(0, 40);
    const id = idOf(file);
    if (id && this.current !== id) {
      this.current = id;
      if (this.selected && this.world.units.get(this.selected)?.file !== file) this.selected = undefined;
      if (this.only && !this.board.html(this.only).includes(`data-node="${id}"`)) this.only = undefined;
    }
    this.attach();
    const model = this.modelOf(file);
    if (this.editor && (line || select)) {
      const range = select ? monaco.Range.fromPositions(model.getPositionAt(select.start), model.getPositionAt(select.end)) : new monaco.Range(line!, 1, line!, 1);
      this.editor.setSelection(range);
      // Only up and down: a long line should show where it starts, not where the selection ends.
      this.editor.revealLineInCenterIfOutsideViewport(range.startLineNumber);
      this.editor.setScrollLeft(0);
    }
    if (focus) {
      this.pane = 'code';
      this.showCode = true;
      // A hidden editor cannot take the focus until it is on the page again.
      requestAnimationFrame(() => this.editor?.focus());
      this.editor?.focus();
    }
  }
  show(id: string): void {
    this.open(fileOf(id));
  }
  keep(file: string): void {
    if (this.tabs.some((t) => t.file === file && !t.kept)) this.tabs = this.tabs.map((t) => (t.file === file ? { ...t, kept: true } : t));
  }

  private saveView(): void {
    if (this.editor && this.active && this.editor.getModel() === this.models.get(this.active)) this.views.set(this.active, this.editor.saveViewState());
  }
  /** Puts the active file into the one code editor. */
  attach(): void {
    if (!this.editor || !this.loaded) return;
    const model = this.active ? this.modelOf(this.active) : null;
    if (this.editor.getModel() === model) return;
    this.editor.setModel(model);
    const view = this.active && this.views.get(this.active);
    if (view) this.editor.restoreViewState(view);
  }

  private lastUsed(except?: string): string | undefined {
    return this.recent.find((f) => f !== except && this.tabs.some((t) => t.file === f)) ?? this.tabs.find((t) => t.file !== except)?.file;
  }
  close(file = this.active): void {
    const at = this.tabs.findIndex((t) => t.file === file);
    if (at < 0) return;
    this.saveView();
    this.closed = [...this.closed.slice(-9), { tab: this.tabs[at]!, at }];
    const next = this.active === file ? this.lastUsed(file) : this.active;
    this.tabs = this.tabs.toSpliced(at, 1);
    this.active = undefined;
    if (next) this.open(next, { keep: this.tabs.find((t) => t.file === next)?.kept });
    else this.attach();
  }
  closeOthers(file: string): void {
    for (const t of this.tabs) if (t.file !== file) this.close(t.file);
  }
  reopen(): void {
    const last = this.closed.at(-1);
    if (!last) return;
    this.closed = this.closed.slice(0, -1);
    if (!(last.tab.file in this.project.files)) return this.reopen();
    if (!this.tabs.some((t) => t.file === last.tab.file)) this.tabs = this.tabs.toSpliced(Math.min(last.at, this.tabs.length), 0, { ...last.tab, kept: true });
    this.open(last.tab.file, { keep: true, focus: true });
  }
  step(by: 1 | -1): void {
    if (!this.tabs.length) return;
    const at = this.tabs.findIndex((t) => t.file === this.active);
    const { file, kept } = this.tabs[(at + by + this.tabs.length) % this.tabs.length]!;
    this.open(file, { keep: kept, focus: true });
  }
  moveTab(file: string, to: number): void {
    const at = this.tabs.findIndex((t) => t.file === file);
    if (at < 0 || to < 0 || to >= this.tabs.length || to === at) return;
    this.tabs = this.tabs.toSpliced(at, 1).toSpliced(to, 0, { file, kept: true });
  }

  get recentFiles(): string[] {
    return [...new Set([...this.recent.slice(1), ...this.recent.slice(0, 1), ...Object.keys(this.project.files)])].filter((f) => f in this.project.files);
  }

  // ---- screens -----------------------------------------------------------------------------

  say(notice: Notice): void {
    this.notice = notice;
    this.holdNotice(false);
  }
  holdNotice(hold: boolean): void {
    clearTimeout(this.noticeTimer);
    if (!hold && !this.notice?.stay) this.noticeTimer = window.setTimeout(() => (this.notice = undefined), 8000);
  }
  fail(error: unknown): void {
    if (!(error instanceof Refusal)) console.error(error);
    this.say({ text: error instanceof Refusal ? error.message : '처리하지 못했어요. 다시 해 주세요.', bad: true });
  }
  private undoable(text: string, back: () => Promise<unknown>): void {
    this.past.push(back);
    this.say({ text, action: { label: '되돌리기', run: () => this.undoLast(back) } });
  }
  /** Undoes the last thing done to the list, or the given one. */
  undoLast(which = this.past.at(-1)): void {
    if (!which) return this.say({ text: '되돌릴 일이 없어요.' });
    const at = this.past.lastIndexOf(which);
    if (at < 0) return;
    this.past.splice(at, 1);
    this.notice = undefined;
    Promise.resolve()
      .then(which)
      .catch((e) => this.fail(e));
  }

  async add(id: string, kind: 'message' | 'modal', { after = this.current, open = true }: { after?: string; open?: boolean } = {}): Promise<void> {
    const title = kind === 'modal' ? '새 입력창' : '새 화면';
    const text = kind === 'modal' ? newModal(title, id) : newMessage(title);
    await this.ask({ type: 'add', id, text, ...(after ? { after } : {}) });
    this.undoable(`${id} 화면을 만들었어요.`, () => this.ask({ type: 'delete', id }));
    if (open) this.editTitle(id);
  }
  /** The title is written in the code, so naming it means going there. */
  editTitle(id: string): void {
    const text = this.modelOf(fileOf(id)).getValue();
    const found = /\bscreen\(\s*(['"`])((?:\\.|(?!\1).)*)\1/.exec(text);
    const start = found ? found.index + found[0].length - 1 - found[2]!.length : Math.max(0, text.indexOf('screen('));
    this.open(fileOf(id), { keep: true, focus: true, select: { start, end: found ? start + found[2]!.length : start } });
  }
  async duplicate(id: string): Promise<void> {
    const copy = freeId(this.project, id);
    await this.ask({ type: 'add', id: copy, text: this.modelOf(fileOf(id)).getValue(), after: id });
    this.undoable(`${copy} 화면으로 복제했어요.`, () => this.ask({ type: 'delete', id: copy }));
    this.open(fileOf(copy), { keep: true });
    this.naming = { id: copy };
  }
  async rename(from: string, to: string, again = false): Promise<void> {
    if (from === to) return;
    const bad = badId(this.project, to, from);
    if (bad) throw new Refusal(bad);
    clearTimeout(this.sendTimer);
    this.send(); // What was typed goes first, so its links are renamed too.
    await this.quietWire();
    const before = new Map([...this.models.values()].map((m) => [m, m.getAlternativeVersionId()]));
    const { links = 0, unsure = 0 } = await this.ask({ type: 'rename', from, to });
    const rest = unsure ? ` ${unsure}곳은 코드로 만든 연결이라 직접 확인해 주세요.` : '';
    const back = () => this.rename(to, from, true);
    if (again) return this.say({ text: `이름을 ${to}(으)로 되돌렸어요.` });
    this.undoable(`이름을 바꿨어요: ${from} → ${to}.${links ? ` 연결 ${links}곳도 같이 고쳤어요.` : ''}${rest}`, back);
    // Only files the rename wrote to: Ctrl+Z anywhere else still means what was typed there.
    this.group([...before].filter(([m, at]) => !m.isDisposed() && m.getAlternativeVersionId() !== at).map(([m]) => m), () => this.undoLast(back));
  }
  /** Waits until no write is on its way. */
  private async quietWire(): Promise<void> {
    for (let i = 0; i < 40 && this.sending.size; i++) await new Promise((r) => setTimeout(r, 25));
  }
  async remove(id: string): Promise<void> {
    clearTimeout(this.sendTimer);
    this.send();
    await this.quietWire();
    const { links } = await this.ask({ type: 'delete', id });
    this.undoable(`${id} 화면을 지웠어요.${links ? ` 이 화면을 가리키는 곳이 ${links}곳 있어요.` : ''}`, async () => {
      await this.ask({ type: 'restore', id });
      this.open(fileOf(id), { keep: true });
    });
  }
  async restore(id: string, { as, at }: { as?: string; at?: number } = {}): Promise<void> {
    await this.ask({ type: 'restore', id, ...(as ? { as } : {}), ...(at === undefined ? {} : { at }) });
    this.open(fileOf(as ?? id), { keep: true });
  }
  async reorder(order: string[]): Promise<void> {
    const was = this.project.order;
    if (order.join() === was.join()) return;
    this.project = { ...this.project, order };
    await this.ask({ type: 'order', order });
    this.past.push(() => this.ask({ type: 'order', order: was }));
  }
  async emptyTrash(): Promise<void> {
    await this.ask({ type: 'empty-trash' });
  }
  addCommand(id: string): void {
    const model = this.modelOf(FLOW);
    const text = model.getValue();
    const start = text.trimEnd().length;
    const line = `${start ? '\n' : ''}command('/${id}', '${id}');\n`;
    this.write(FLOW, text.slice(0, start) + line);
    const at = start + line.indexOf(`/${id}`) + 1;
    this.open(FLOW, { keep: true, focus: true, select: { start: at, end: at + id.length } });
  }

  // ---- emoji and files

  async addEmoji(name: string, file: File): Promise<void> {
    await request('emoji', { project: PROJECT, name }, file);
  }
  emojiOp(op: Extract<Op, { type: `emoji-${string}` }>): Promise<unknown> {
    return this.ask(op);
  }
  insertEmoji(name: string): void {
    if (!this.editor || !this.active) return;
    this.editor.executeEdits('emoji', [{ range: this.editor.getSelection()!, text: `emoji('${name}')`, forceMoveMarkers: true }]);
    this.editor.focus();
  }
  /** The open screen as plain discord.js, on the clipboard. */
  async copyBotCode(): Promise<void> {
    const file = this.current ? fileOf(this.current) : undefined;
    if (!file) return;
    await navigator.clipboard.writeText(botCode(file, this.texts[file]!, this.project.emojis));
    this.say({ text: `${this.current} 화면의 봇 코드를 복사했어요.${/\.\.\/shared/.test(this.texts[file]!) ? ' shared.ts도 같이 필요해요.' : ''}` });
  }
  /** One command with its screens, links and a guide, for an agent to build into the bot. */
  async exportCommand(name: string): Promise<void> {
    const broken = reachable(name, this.commands, this.screens).filter((id) => this.errors[fileOf(id)]);
    if (broken.length) throw new Refusal(`${broken.join(', ')} 화면의 코드 오류를 먼저 고쳐 주세요.`);
    const project = { ...this.project, files: this.texts };
    const { files, emojis } = bundle(name, project, this.commands, this.screens);
    const all: Record<string, string | Uint8Array> = { ...files };
    for (const e of emojis) {
      const res = await fetch(emojiUrl(e));
      if (!res.ok) throw new Refusal(`${e} 이모지 그림을 읽지 못했어요.`);
      all[`emojis/${project.emojis[e]!.file}`] = new Uint8Array(await res.arrayBuffer());
    }
    // Windows does not allow these in a file name.
    this.download(`${name.replace(/^\//, '').replace(/[\\/:*?"<>|\s]+/g, '-') || 'command'}.zip`, new Blob([zip(all)], { type: 'application/zip' }));
    this.say({ text: `${name} 명령을 zip으로 받았어요. 화면 ${Object.keys(files).filter((f) => idOf(f)).length}개와 연결 안내가 들어 있어요.` });
  }
  private download(name: string, blob: Blob): void {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  async exportBot(): Promise<void> {
    clearTimeout(this.sendTimer);
    this.send();
    await this.quietWire();
    const { folder } = await this.ask({ type: 'export' });
    this.say({ text: `봇 코드를 저장했어요: ${folder}` });
  }
  /** The whole project as one file, emoji and all, to keep or to send to someone. */
  async exportFile(): Promise<void> {
    const pictures: Record<string, string> = {};
    for (const e of Object.keys(this.project.emojis)) {
      const res = await fetch(emojiUrl(e));
      if (res.ok) pictures[e] = btoa(Array.from(new Uint8Array(await res.arrayBuffer()), (byte) => String.fromCharCode(byte)).join(''));
    }
    this.download(`${PROJECT}${EXTENSION}`, new Blob([exportProject({ ...this.project, files: this.texts }, pictures)], { type: 'application/octet-stream' }));
  }
  /** Goes to another project, or to the list, once everything typed here is safe. */
  async leave(project?: string): Promise<void> {
    this.send();
    for (let i = 0; i < 40 && this.unsaved.size; i++) await new Promise((r) => setTimeout(r, 50));
    if (this.unsaved.size) throw new Refusal('아직 저장하지 못한 코드가 있어서 닫지 않았어요. 서버와 이어지면 다시 해 주세요.');
    location.href = addressOf(project);
  }

  // ---- the picture ---------------------------------------------------------------------------

  select(id: string | undefined, focus = false): void {
    this.selected = id;
    this.anchorTo(id);
    const unit = id ? this.world.units.get(id) : undefined;
    if (!unit) return;
    // A part drawn by shared.ts is opened there, and the picture stays on its screen.
    this.open(unit.file, { focus, select: { start: unit.start, end: unit.end } });
    this.selected = id;
  }
  screenOf(id: string): string | undefined {
    return this.partOf(id)?.screen;
  }
  /** The component a unit built, where it shows up first. */
  partOf(id: string): { screen: string; part: Part; parent?: Part } | undefined {
    const look = (part: Part | undefined, parent?: Part): { part: Part; parent?: Part } | undefined => {
      if (!part) return undefined;
      if (part.__at === id) return { part, ...(parent ? { parent } : {}) };
      // Items and groups hold components without being any themselves.
      const inside = [...(part.items ?? []), ...(part.groups ?? [])].flatMap((g: any) => g?.components ?? []);
      for (const child of [...(part.components ?? []), part.accessory, part.component, ...inside]) {
        const hit = look(child, part);
        if (hit) return hit;
      }
      return undefined;
    };
    const { current } = this;
    for (const screen of [...(current ? [current] : []), ...Object.keys(this.screens)]) {
      const hit = look(this.screens[screen]?.tree);
      if (hit) return { screen, ...hit };
    }
    return undefined;
  }
  lineOf(unitId: string): number | undefined {
    const unit = this.world.units.get(unitId);
    const source = unit && this.world.scans[unit.file]?.source;
    return source === undefined ? undefined : source.slice(0, unit!.start).split('\n').length;
  }
  /** Where a component of the picture, or a new one, would go. */
  targetFor(what: What, over: string, x: number, y: number): Target | undefined {
    try {
      return typeof what === 'string' ? targetFor(this.world, what, over, x, y) : targetForNew(this.world, typeOfKind(what.add), over, x, y);
    } catch {
      return undefined;
    }
  }
  private judged = new Map<string, string | undefined>();
  private judgedFor?: World;
  /** Why a drop cannot be made, before it is: what the code does not allow, or what Discord would refuse. */
  refusal(what: What, target: Target): string | undefined {
    if (this.judgedFor !== this.world) this.judged.clear();
    this.judgedFor = this.world;
    const key = JSON.stringify([what, target]);
    if (this.judged.has(key)) return this.judged.get(key);
    let why: string | undefined;
    try {
      const change = typeof what === 'string' ? move(this.world, what, target) : insert(this.world, what.add, target);
      why = breaks(this.world.trees, change.trees);
    } catch (error) {
      why = error instanceof Refusal ? error.message : '여기에는 놓을 수 없어요.';
    }
    this.judged.set(key, why);
    return why;
  }
  /** Moves a component in the code, and keeps it only when the code then builds exactly that. */
  /** What is taken hold of when a component is dragged. */
  handleOf(id: string): string {
    return handleOf(this.world.trees, id);
  }
  dropOn(from: string, target: Target): Promise<void> {
    return this.perform(from, (w) => move(w, from, target));
  }
  /** Writes a new component at the target. Without one, after what is selected or at the end of the screen. */
  addPart(kind: Kind, target?: Target): Promise<void> {
    const to = target ?? this.nextPlace(kind);
    if (!to) {
      this.fail(new Refusal(this.whyNot(kind) ?? '이 부품을 넣을 자리가 없어요.'));
      return Promise.resolve();
    }
    return this.perform(to.id, (w) => insert(w, kind, to)).then(() => void this.shown++);
  }
  /** Why a click on the toolbar would add nothing to the current screen. */
  whyNot(kind: Kind): string | undefined {
    const modal = this.current && this.screens[this.current]?.modal;
    const type = typeOfKind(kind);
    if (modal && type !== 18 && type !== 10) return '입력창에는 글과 입력칸만 넣을 수 있어요.';
    if (!modal && type === 18) return '입력칸은 입력창에만 넣을 수 있어요.';
    const to = this.nextPlace(kind);
    return to ? this.refusal({ add: kind }, to) : '이 부품을 넣을 자리가 없어요.';
  }
  private nextPlace(kind: Kind): Target | undefined {
    const tree: any = this.current && this.screens[this.current]?.tree;
    if (!tree) return undefined;
    const chosen = this.selected && this.screenOf(this.selected) === this.current ? this.targetFor({ add: kind }, this.selected, 0.9, 0.95) : undefined;
    if (chosen) return chosen;
    const last = tree.components?.at(-1);
    // The end of a message is the end of its last container.
    const over = last?.type === 17 ? last.components?.at(-1) : last;
    return over?.__at === undefined ? undefined : this.targetFor({ add: kind }, over.__at, 0.9, 0.95);
  }
  removePart(id: string): Promise<void> {
    return this.perform(id, (w) => remove(w, id));
  }
  private async perform(unitId: string, plan: (world: World) => Change): Promise<void> {
    try {
      const involved = this.world.units.get(unitId)?.file;
      const fresh = (id: string) => !this.errors[fileOf(id)] && this.screens[id]?.source === this.texts[fileOf(id)] && this.screens[id]?.shared === this.texts[SHARED];
      if (involved && idOf(involved) && !fresh(idOf(involved)!)) throw new Refusal('먼저 코드 오류를 고쳐 주세요.');
      const world: World = { ...this.world, trees: Object.fromEntries(Object.entries(this.world.trees).filter(([id]) => fresh(id))) };
      const before = this.texts;
      const change = plan(world);
      const broken = breaks(world.trees, change.trees);
      if (broken) throw new Refusal(broken);
      const shared = change.files[SHARED] ?? this.goodShared;
      const again = SHARED in change.files ? Object.keys(world.trees).map(fileOf) : Object.keys(change.files);
      const drawn: Record<string, ScreenResult> = {};
      for (const file of again) {
        const outcome = await this.job(file, change.files[file] ?? this.texts[file]!, shared);
        if (!('screen' in outcome)) throw new Refusal('이렇게 바꾸면 코드가 돌지 않아서 그대로 뒀어요.');
        drawn[idOf(file)!] = outcome.screen;
      }
      const trees = { ...world.trees, ...Object.fromEntries(Object.entries(drawn).map(([id, s]) => [id, s.tree])) };
      if (shape(trees) !== change.want) throw new Refusal('이 코드는 안전하게 바꿀 수 없어서 그대로 뒀어요. 코드에서 직접 고쳐 주세요.');
      if (this.texts !== before) throw new Refusal('그사이 코드가 바뀌어서 그대로 뒀어요. 한 번 더 해 주세요.');

      const models = Object.keys(change.files).map((file) => this.modelOf(file));
      for (const m of models) m.pushStackElement();
      if (SHARED in change.files) this.goodShared = shared;
      for (const [file, text] of Object.entries(change.files)) this.write(file, text);
      for (const m of models) m.pushStackElement();
      for (const [id, s] of Object.entries(drawn)) this.settle(fileOf(id), { screen: s });
      this.selected = undefined;
      const main = Object.keys(change.files).find((f) => f !== involved) ?? involved!;
      this.open(main, { keep: true });
      const now = change.moved && find(Object.fromEntries(Object.keys(drawn).map((id) => [id, drawn[id]!.tree])), change.moved);
      if (now) this.select(now);
      if (models.length > 1) this.group(models, () => models.forEach((m) => void m.undo()));
    } catch (error) {
      this.fail(error);
    }
  }

  toggle(half: 'code' | 'picture'): void {
    if (half === 'code') this.showCode = !this.showCode;
    else this.showPicture = !this.showPicture;
    if (!this.showCode && !this.showPicture) half === 'code' ? (this.showPicture = true) : (this.showCode = true);
  }

  /** Where a component leads, when the panel could change it. */
  linkOf(unitId: string): Field | undefined {
    const found = this.partOf(unitId);
    return found && this.fieldsOf(unitId, found.part.type)?.find((f) => f.method === 'to');
  }
  /** Writes `.to(screen)` on a button, menu or form. */
  link(unitId: string, screen: string | null): void {
    const field = this.linkOf(unitId);
    const model = this.models.get(this.world.units.get(unitId)?.file ?? '');
    if (!field || !model) return this.fail(new Refusal('이 부품의 연결은 코드에서 직접 고쳐 주세요.'));
    if (field.code !== undefined) return this.fail(new Refusal('이 연결은 코드로 정해져 있어서 코드에서 직접 고쳐야 해요.'));
    model.pushStackElement();
    this.setField(unitId, field, screen);
    model.pushStackElement();
    // Its file is the one Ctrl+Z means now.
    this.select(unitId);
  }
  /** Makes the next screen and leads there, in one go. */
  async linkToNew(unitId: string, kind: 'message' | 'modal'): Promise<void> {
    const from = this.partOf(unitId)?.screen;
    let id = kind === 'modal' ? 'modal' : 'screen';
    if (badId(this.project, id)) id = freeId(this.project, id);
    this.link(unitId, id);
    await this.add(id, kind, { ...(from ? { after: from } : {}), open: false });
    this.show(id);
    // Named where the eyes are: in the list, with its first name selected.
    this.listOpen = true;
    this.naming = { id };
  }

  /** Goes back to the code of the last picture, as one step that can be undone. */
  restoreDrawn(file: string): void {
    const drawn = this.screens[idOf(file) ?? ''];
    const model = this.models.get(file);
    if (!drawn || !model) return;
    model.pushStackElement();
    this.write(file, drawn.source);
    model.pushStackElement();
  }

  setField(unitId: string, prop: Prop, value: string | number | boolean | null): void {
    try {
      const { file, source } = writeField(this.world, unitId, prop, value);
      this.own = true;
      this.write(file, source);
      if (this.selected === unitId) this.anchorTo(unitId);
    } catch (error) {
      this.fail(error);
    } finally {
      this.own = false;
    }
  }
  /** Separates one property's typing from the next in the undo steps. */
  fieldBreak(unitId: string): void {
    const unit = this.world.units.get(unitId);
    if (unit) this.models.get(unit.file)?.pushStackElement();
  }
  fieldsOf(unitId: string, type: number | undefined) {
    return readFields(this.world, unitId, type);
  }

  // ---- undo

  private group(models: Model[], undo: () => void): void {
    this.groups = [...this.groups.slice(-20), { after: new Map(models.map((m) => [m, m.getAlternativeVersionId()])), undo }];
  }
  /** Ctrl+Z in a file. A change that touched several files goes back in all of them, or not at all. */
  undo(): void {
    const model = this.active && this.models.get(this.active);
    if (!model) return this.undoLast();
    const group = this.groups.findLast((g) => g.after.get(model) === model.getAlternativeVersionId());
    if (!group || model.isDisposed()) return void model.undo();
    if ([...group.after].some(([m, at]) => !m.isDisposed() && m.getAlternativeVersionId() !== at)) return this.say({ text: '다른 파일을 고친 뒤라서 한 번에 되돌릴 수 없어요. 그 파일부터 되돌려 주세요.', bad: true });
    this.groups = this.groups.filter((g) => g !== group);
    group.undo();
  }
  redo(): void {
    const model = this.active && this.models.get(this.active);
    if (model) void model.redo();
  }
}

const without = <T>(record: Record<string, T>, key: string): Record<string, T> => (key in record ? Object.fromEntries(Object.entries(record).filter(([k]) => k !== key)) : record);

export const app = new Editor();

// The open files live in here: a new copy of this module needs a new page.
import.meta.hot?.accept(() => location.reload());
