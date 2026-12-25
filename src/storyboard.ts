import { checkBoard, type Problem } from './check.ts';
import { boardHtml } from './flow.ts';
import { readBoard, type Flow } from './model.ts';
import { context, type RenderOptions } from './options.ts';
import { previewHtml } from './preview.ts';
import type { Screen } from './types.ts';

export interface Board extends RenderOptions {
  /** Title of the HTML page. */
  title?: string;
  screens: Record<string, Screen>;
  flows?: Flow[];
}

export function storyboard(board: Board) {
  const screens = readBoard(board.screens);
  const flows = board.flows ?? [];
  const check = (): Problem[] => checkBoard(screens, flows, board.lang);
  return {
    check,
    /** One HTML file: the flow boards, or a sheet of screens when there are no links yet. */
    html(): string {
      if (!flows.some((f) => f.links.length)) return previewHtml(board.screens, board);
      return boardHtml(screens, flows, check(), context(board), board);
    },
  };
}
