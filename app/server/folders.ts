import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '../..');
/**
 * Where the projects are. STORYBOARD_DIR is a folder of projects, or one project. Without it they are in `projects/`,
 * along with `workspace/`, which held the only project before there could be several.
 */
export const folders = (open: boolean): [home: string, options: { open: boolean; elsewhere?: string[] }] =>
  process.env.STORYBOARD_DIR ? [process.env.STORYBOARD_DIR, { open }] : [path.join(repo, 'projects'), { open, elsewhere: [path.join(repo, 'workspace')] }];
