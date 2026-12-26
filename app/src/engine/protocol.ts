/** What the editor and the server say to each other over the websocket. */
import type { Applied, Op, Project } from './project.ts';
import type { Link } from './run.ts';

export interface State {
  project: Project;
  versions: Record<string, number>;
}
export interface ProblemRow {
  level: 'error' | 'warning';
  /** A screen, or a file when it is not one. */
  file: string;
  message: string;
  line?: number;
  /** The screen it leads to, which nobody has made yet. */
  missing?: string;
}
export interface Report {
  /** The version of each file these results are for. */
  versions: Record<string, number>;
  screens: Record<string, { title: string; modal: boolean; links: Link[]; stopped: boolean }>;
  problems: ProblemRow[];
  current?: string;
  /** The component selected in the picture, as code. */
  selected?: { file: string; line: number; code: string };
}

/** What an agent does through MCP, and where, so that people can watch it work. */
export interface AgentMove {
  name: string;
  act: 'look' | 'see' | 'read' | 'write' | 'add' | 'rename' | 'delete' | 'restore' | 'order' | 'show' | 'emoji' | 'export';
  file?: string;
  /** The stretch of the file: what will change, or with `done`, what has. */
  start?: number;
  end?: number;
  done?: boolean;
  /** Which of how many components of a screen it has put in place. */
  step?: [number, number];
  /** The picture it was given to look at. */
  shot?: Taken;
}
export interface Taken extends Omit<ShotAsk, 'screen'> {
  /** The server keeps the last ones, at /shots/<project>/<id>. */
  id: number;
  width: number;
  height: number;
}
/** How long a cursor is on its way, in ms. A change waits for it, so that it is seen to happen where the cursor is. */
export const TRAVEL = 200;
/** Who changed something, when it was an agent. */
export const agentIn = (by: string | undefined): string | undefined => (by?.startsWith('mcp:') ? by.slice(4) : undefined);

/** How the server closes a window's connection when the project is not there, or not any more. */
export const GONE = 4404;
export interface ProjectInfo {
  name: string;
  screens: number;
  /** When a file of it last changed. */
  changed: number;
  /** How many windows it is open in. */
  windows: number;
}

/** A picture the editor is asked for: one screen, or the flow of a command. */
export interface ShotAsk {
  screen?: string;
  command?: string;
  phone?: boolean;
  menus?: boolean;
}
export interface Shot {
  /** In base64. */
  png: string;
  width: number;
  height: number;
  /** Pictures from the web that could not be put in. */
  missed: number;
}

export type FromEditor = { type: 'op'; id: number; op: Op }
  | { type: 'report'; report: Report }
  | { type: 'shot'; ask: number; shot?: Shot; why?: string }
  /** Writes the code for the bot into the project folder. */
  | { type: 'export'; id: number };
export type FromServer =
  | ({ type: 'state'; by?: string; renamed?: { from: string; to: string } } & State)
  | { type: 'write'; file: string; text: string; version: number; by: string }
  | { type: 'done'; id: number; version?: number; links?: Applied['links']; unsure?: Applied['unsure']; folder?: string }
  | { type: 'refused'; id: number; message: string }
  | { type: 'stale'; id: number; file: string; text: string; version: number }
  | { type: 'show'; screen: string }
  | ({ type: 'shoot'; ask: number } & ShotAsk)
  /** The project has another name now, or without one, it is gone. */
  | { type: 'moved'; to?: string }
  | ({ type: 'agent' } & AgentMove)
  /** What agents did before this window came, the oldest first. `ago` is in ms, since two clocks need not agree. */
  | { type: 'history'; moves: Array<AgentMove & { ago: number }> };
