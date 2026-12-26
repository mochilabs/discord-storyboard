/** What the server knows of a project by running it itself: every screen, and all that is wrong. No window has to be open. */
import type { RenderOptions } from '../../src/index.ts';
import { FLOW, SHARED, fileOf } from '../src/engine/names.ts';
import type { Report } from '../src/engine/protocol.ts';
import { emojiIds, type Command, type Failure, type Outcome, type ScreenResult } from '../src/engine/run.ts';
import { worldOf } from '../src/engine/world.ts';
import { boardOf } from '../src/state/board.ts';
import type { Store } from './store.ts';
import type { Workshop } from './workshop.ts';

export const DRAWING: RenderOptions = { lang: 'ko', app: { name: '내 봇' }, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };

export class Mind {
  private readonly store: Store;
  private readonly workshop: Workshop;
  /** Which engine its code runs in. */
  private readonly room: string;
  private readonly known = new Map<string, { key: string; outcome: Outcome }>();
  /** The last that could be drawn of every screen, also of one that has an error now. */
  screens: Record<string, ScreenResult> = {};
  errors: Record<string, Failure> = {};
  private goodShared = '';
  private last: Promise<Report> | undefined;

  constructor(store: Store, workshop: Workshop, room: string) {
    this.store = store;
    this.workshop = workshop;
    this.room = room;
  }

  /** Runs what has changed since the last time and says how things are. One look at a time. */
  look(): Promise<Report> {
    const next = (this.last ?? Promise.resolve()).then(() => this.see(), () => this.see());
    this.last = next as Promise<Report>;
    return next as Promise<Report>;
  }

  private async see(): Promise<Report> {
    const { project } = this.store;
    const emojis = emojiIds(project.emojis);
    const run = async (file: string, source: string, shared: string): Promise<Outcome> => {
      const key = JSON.stringify([source, shared, emojis]);
      const old = this.known.get(file);
      if (old?.key === key) return old.outcome;
      const outcome = await this.workshop.run(this.room, { file, source, shared, emojis });
      this.known.set(file, { key, outcome });
      return outcome;
    };

    const errors: Record<string, Failure> = {};
    const shared = project.files[SHARED] ?? '';
    const base = await run(SHARED, shared, shared);
    if ('error' in base) errors[SHARED] = base.error;
    else this.goodShared = shared;

    const screens: Record<string, ScreenResult> = {};
    for (const id of project.order) {
      const outcome = await run(fileOf(id), project.files[fileOf(id)] ?? '', this.goodShared);
      if ('screen' in outcome) screens[id] = outcome.screen;
      else if ('error' in outcome) {
        errors[fileOf(id)] = outcome.error;
        if (this.screens[id]) screens[id] = this.screens[id];
      }
    }
    const flow = await run(FLOW, project.files[FLOW] ?? '', this.goodShared);
    let commands: Command[] = [];
    if ('commands' in flow) commands = flow.commands;
    else if ('error' in flow) errors[FLOW] = flow.error;
    for (const file of this.known.keys()) if (!(file in project.files)) this.known.delete(file);
    this.screens = screens;
    this.errors = errors;

    const world = worldOf(project.files, screens);
    const lineOf = (unitId: string) => {
      const unit = world.units.get(unitId);
      const source = unit && world.scans[unit.file]?.source;
      return source === undefined ? undefined : source.slice(0, unit!.start).split('\n').length;
    };
    const { rows } = boardOf({ project, texts: project.files, screens, errors, commands, lineOf }, DRAWING);
    return {
      screens: Object.fromEntries(Object.entries(screens).map(([id, s]) => [id, { title: s.title, modal: s.modal, links: s.links, stopped: Boolean(errors[fileOf(id)]) }])),
      problems: rows.map(({ level, file, message, line, missing }) => ({ level, file, message, ...(line ? { line } : {}), ...(missing ? { missing } : {}) })),
    };
  }
}
