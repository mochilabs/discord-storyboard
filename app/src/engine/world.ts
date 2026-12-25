import type { World } from './change.ts';
import { SHARED, fileOf } from './names.ts';
import type { ScreenResult } from './run.ts';
import { scan, type Scan } from './source.ts';

const scans = new Map<string, Scan>();
function scanned(file: string, source: string): Scan | undefined {
  const known = scans.get(file);
  if (known?.source === source) return known;
  try {
    const found = scan(file, source);
    scans.set(file, found);
    return found;
  } catch {
    return undefined;
  }
}

/** Joins what the code says with what it built. Files that do not parse are left out. */
export function worldOf(files: Record<string, string>, screens: Record<string, ScreenResult>): World {
  const world: World = { scans: {}, units: new Map(), trees: {} };
  for (const [id, screen] of Object.entries(screens)) world.trees[id] = screen.tree;
  for (const file of [SHARED, ...Object.keys(screens).map(fileOf)]) {
    const found = files[file] === undefined ? undefined : scanned(file, files[file]);
    if (!found) continue;
    world.scans[file] = found;
    for (const unit of found.units) world.units.set(unit.id, unit);
  }
  return world;
}
