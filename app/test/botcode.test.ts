import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allBotCode, botCode } from '../src/engine/botcode.ts';
import { shape } from '../src/engine/change.ts';
import { run } from '../src/engine/run.ts';
import { starter } from '../src/engine/starter.ts';

const drawn = (source: string, shared: string, emojis = {}) => {
  const outcome = run('screens/x.ts', source, shared, emojis);
  assert.ok('screen' in outcome, JSON.stringify(outcome));
  return shape({ x: outcome.screen.tree });
};
/** Puts exported code back into a screen, to see that it still builds the same. */
const again = (code: string) => `import { screen } from 'discord-storyboard';\n${code.replace('export default ', 'const built = ')}\nexport default screen('x', built);`;

test('exported code has nothing of the editor in it, and builds the same screens', () => {
  const project = starter();
  const out = allBotCode(project);
  assert.deepEqual(Object.keys(out), ['screens/queue.ts', 'screens/picked.ts', 'screens/add.ts', 'screens/empty.ts', 'shared.ts']);
  for (const [file, code] of Object.entries(out)) {
    assert.doesNotMatch(code, /\.to\(|storyboard|\bscreen\(/, file);
    if (file !== 'shared.ts') assert.equal(drawn(again(code), out['shared.ts']!), drawn(project.files[file]!, project.files['shared.ts']!), file);
  }
  assert.match(out['screens/empty.ts']!, /^import \{ ContainerBuilder \} from 'discord\.js';\n\nexport default new ContainerBuilder\(\)/);
});

test('emoji become what Discord reads, and one without an ID stops the export', () => {
  const source = "import { screen, emoji } from 'discord-storyboard';\nimport { TextDisplayBuilder } from 'discord.js';\nexport default screen('t', [new TextDisplayBuilder().setContent(`${emoji('heart')} hi`)], { ephemeral: true });\n";
  const code = botCode('screens/x.ts', source, { heart: { file: 'heart.png', animated: false, id: '123456789012345678' } });
  assert.match(code, /^\/\/ 나만 보이는/);
  assert.match(code, /\$\{'<:heart:123456789012345678>'\} hi/);
  assert.match(code, /export default \[new TextDisplayBuilder/);
  assert.throws(() => botCode('screens/x.ts', source, { heart: { file: 'heart.png', animated: false } }), /heart 이모지의 디스코드 ID/);
  assert.throws(() => botCode('screens/x.ts', 'const (', {}), /x: 코드 오류/);
});
