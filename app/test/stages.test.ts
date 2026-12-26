import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idOf } from '../src/engine/names.ts';
import { run } from '../src/engine/run.ts';
import { stages } from '../src/engine/stages.ts';
import { starter } from '../src/engine/starter.ts';

const { files } = starter();
const queue = files['screens/queue.ts']!;
/** How many components a step of a screen draws. */
const parts = (file: string, code: string): number => {
  const outcome = run(file, code, files['shared.ts']!);
  if ('error' in outcome || !('screen' in outcome)) return assert.fail(`${file}: ${JSON.stringify(outcome)}\n${code}`);
  const count = (c: any): number => 1 + [...(c?.components ?? []), ...(c?.accessory ? [c.accessory] : [])].reduce((n, x) => n + count(x), 0);
  return count(outcome.screen.tree);
};

test('a screen is built one component at a time, and every step of it can be drawn', () => {
  for (const [file, code] of Object.entries(files).filter(([f]) => idOf(f))) {
    const steps = stages('', code);
    assert.equal(steps.at(-1), code);
    const sizes = steps.map((s) => parts(file, s));
    for (const [i, n] of sizes.entries()) if (i) assert.ok(n > sizes[i - 1]!, `${file} step ${i}: ${sizes}`);
  }
  // The card, the text, the row with its menu, the row with one button, the other button.
  assert.equal(stages('', queue).length, 5);
});

test('only what is new comes step by step, and a small change is made at once', () => {
  assert.deepEqual(stages(queue, queue.replace('곡 추가', '추가')), [queue.replace('곡 추가', '추가')]);
  const two = queue.replace("new ButtonBuilder().setCustomId('queue:clear')", "new ButtonBuilder().setCustomId('a').setLabel('a'),\n    new ButtonBuilder().setCustomId('b').setLabel('b'),\n    new ButtonBuilder().setCustomId('queue:clear')");
  const steps = stages(queue, two);
  assert.equal(steps.length, 3);
  for (const step of steps) assert.ok(step.includes('queue:clear') && step.includes('queue:pick'));
  assert.deepEqual(steps.map((s) => [s.includes("'a'"), s.includes("'b'")]), [[false, false], [true, false], [true, true]]);
  // Less than before, or code that cannot be read, is not taken apart.
  assert.deepEqual(stages(two, queue), [queue]);
  assert.deepEqual(stages('', 'new ('), ['new (']);
  assert.deepEqual(stages('nonsense (', queue), [queue]);
});
