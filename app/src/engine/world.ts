import type { World } from './change.ts';
import { SHARED, fileOf } from './names.ts';
import type { ScreenResult } from './run.ts';
import { scan, type Range, type Scan } from './source.ts';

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

/**
 * The components a stretch of code is about, the best guess first: what mostly lies within it, such as a button
 * that was just written, and then what it lies in, such as the button whose label it is.
 */
export function unitsAt(world: World, file: string, { start, end }: Range): string[] {
  const all = [...world.units.values()].filter((u) => u.file === file);
  const size = (u: Range) => u.end - u.start;
  const within = all.filter((u) => Math.min(u.end, end) - Math.max(u.start, start) >= size(u) / 2).sort((a, b) => size(b) - size(a));
  const around = all.filter((u) => u.start <= start && u.end >= end && !within.includes(u)).sort((a, b) => size(a) - size(b));
  return [...within, ...around].map((u) => u.id);
}
