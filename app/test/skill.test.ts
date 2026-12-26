/** The skill tells agents to start from its patterns, so they have to draw, link up and pass every check. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { idOf } from '../src/engine/names.ts';
import { run, type Command, type ScreenResult } from '../src/engine/run.ts';
import { boardOf } from '../src/state/board.ts';

const text = readFileSync(new URL('../../.claude/skills/discord-design/patterns.md', import.meta.url), 'utf8');
const files = Object.fromEntries([...text.matchAll(/```ts\n\/\/ (\S+\.ts)\n([\s\S]*?)```/g)].map(([, file, code]) => [file!, code!]));

test('every pattern of the design skill is drawn without a problem', () => {
  const screens: Record<string, ScreenResult> = {};
  let commands: Command[] = [];
  for (const [file, source] of Object.entries(files)) {
    if (file === 'shared.ts') continue;
    const outcome = run(file, source, files['shared.ts']!);
    if ('error' in outcome) assert.fail(`${file}: ${JSON.stringify(outcome.error)}`);
    if ('screen' in outcome) screens[idOf(file)!] = outcome.screen;
    else if ('commands' in outcome) commands = outcome.commands;
  }
  const order = Object.keys(screens);
  assert.equal(order.length, text.match(/^\/\/ screens\//gm)!.length);
  const { rows } = boardOf({ project: { order, files, trash: [], emojis: {} }, texts: files, screens, errors: {}, commands }, { lang: 'ko' });
  assert.deepEqual(rows.map((r) => `${r.file}: ${r.message}`), []);
});
