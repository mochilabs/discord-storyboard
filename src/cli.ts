#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { storyboard } from './storyboard.ts';

const USAGE = 'Usage: discord-storyboard <board.json> [-o board.html]';
const IMAGE: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

/** Local image paths in the JSON are read relative to it and embedded, so the HTML works on its own. */
function embed(value: string, base: string): string {
  if (/^(https?:|data:)/i.test(value)) return value;
  const type = IMAGE[extname(value).toLowerCase()];
  if (!type) throw new Error(`Not an image file: ${value}`);
  return `data:${type};base64,${readFileSync(resolve(base, value)).toString('base64')}`;
}

const embedAll = (map: Record<string, string> | undefined, base: string) =>
  map && Object.fromEntries(Object.entries(map).map(([key, value]) => [key, embed(value, base)]));

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' } },
  });
  const [input] = positionals;
  if (values.help || !input) {
    console.log(USAGE);
    process.exit(values.help ? 0 : 2);
  }
  const board = JSON.parse(readFileSync(input, 'utf8'));
  if (!board.screens) throw new Error('The JSON needs a "screens" object.');
  const base = dirname(resolve(input));
  const options = { ...board.options };
  options.emoji = embedAll(options.emoji, base);
  options.media = embedAll(options.media, base);
  if (options.app?.avatar) options.app = { ...options.app, avatar: embed(options.app.avatar, base) };

  const out = values.out ?? input.replace(/\.json$/i, '') + '.html';
  mkdirSync(dirname(resolve(out)), { recursive: true });
  const result = storyboard({ ...options, title: board.title, screens: board.screens, flows: board.flows });
  writeFileSync(out, result.html());
  const problems = result.check();
  for (const p of problems) console.error(`${p.level} ${p.screen ?? p.flow ?? ''}: ${p.message}`);
  console.log(out);
  if (problems.some((p) => p.level === 'error')) process.exitCode = 1;
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
