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

export type FromEditor = { type: 'op'; id: number; op: Op }
  | { type: 'report'; report: Report }
  /** Writes the code for the bot into the project folder. */
  | { type: 'export'; id: number };
export type FromServer =
  | ({ type: 'state'; by?: string; renamed?: { from: string; to: string } } & State)
  | { type: 'write'; file: string; text: string; version: number; by: string }
  | { type: 'done'; id: number; version?: number; links?: Applied['links']; unsure?: Applied['unsure']; folder?: string }
  | { type: 'refused'; id: number; message: string }
  | { type: 'stale'; id: number; file: string; text: string; version: number }
  | { type: 'show'; screen: string };
