import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bundle, reachable, zip } from '../src/engine/bundle.ts';
import { idOf } from '../src/engine/names.ts';
import { apply } from '../src/engine/project.ts';
import { run, type Command, type ScreenResult } from '../src/engine/run.ts';
import { newMessage, starter } from '../src/engine/starter.ts';

function built(project = starter()) {
  const screens: Record<string, ScreenResult> = {};
  let commands: Command[] = [];
  const ids = { heart: { id: '100000000000000001', animated: false } };
  for (const [file, text] of Object.entries(project.files)) {
    const outcome = run(file, text, project.files['shared.ts']!, ids);
    assert.ok(!('error' in outcome), JSON.stringify(outcome));
    if ('screen' in outcome) screens[idOf(file)!] = outcome.screen;
    if ('commands' in outcome) commands = outcome.commands;
  }
  return { project, commands, screens };
}

test('a command takes only the screens it leads to, with every link written down', () => {
  let project = apply(starter(), { type: 'add', id: 'help', text: newMessage('도움말') }).project;
  project = apply(project, { type: 'write', file: 'flow.ts', text: `${project.files['flow.ts']}command('/도움말', 'help');\n` }).project;
  const { commands, screens } = built(project);
  assert.deepEqual(reachable('/대기열', commands, screens), ['queue', 'picked', 'add', 'empty']);

  const all = bundle('/대기열', project, commands, screens).files;
  assert.deepEqual(Object.keys(all).sort(), ['README.md', 'flow.json', 'screens/add.ts', 'screens/empty.ts', 'screens/picked.ts', 'screens/queue.ts', 'shared.ts']);
  const flow = JSON.parse(all['flow.json']!);
  assert.equal(flow.screens.add.kind, 'modal');
  assert.deepEqual(flow.links.find((l: any) => l.customId === 'queue:add'), { from: 'queue', to: 'add', how: 'press', customId: 'queue:add', label: '곡 추가', type: 'Button' });
  assert.deepEqual(flow.links.find((l: any) => l.how === 'submit'), { from: 'add', to: 'queue', how: 'submit', customId: 'add', type: 'Modal' });
  assert.match(all['README.md']!, /\| `queue` \| Button `queue:clear` \| 비우기 \|  \| `empty` \|/);

  const help = bundle('/도움말', project, commands, screens).files;
  assert.deepEqual(Object.keys(help).sort(), ['README.md', 'flow.json', 'screens/help.ts']);
  assert.throws(() => bundle('/없음', project, commands, screens), /명령이 없어요/);
});

test('a missing screen stops it, and an emoji without an ID is left to fill in', () => {
  const gone = apply(starter(), { type: 'delete', id: 'empty' }).project;
  const b = built(gone);
  assert.throws(() => bundle('/대기열', gone, b.commands, b.screens), /empty 화면이 없어서/);

  let project = apply(starter(), { type: 'emoji-add', name: 'heart', emoji: { file: 'heart.png', animated: false } }).project;
  const text = project.files['screens/empty.ts']!.replace("import { screen }", "import { screen, emoji }").replace("'대기열이 비어 있어요.'", "`${emoji('heart')} 비었어요.`");
  project = apply(project, { type: 'write', file: 'screens/empty.ts', text }).project;
  const h = built(project);
  const { files, emojis } = bundle('/대기열', project, h.commands, h.screens);
  assert.deepEqual(emojis, ['heart']);
  assert.match(files['screens/empty.ts']!, /<:heart:EMOJI_ID>/);
  assert.match(files['README.md']!, /## 이모지/);
});

test('the zip opens with an ordinary unzip, Korean names and all', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'zip-'));
  try {
    writeFileSync(path.join(dir, 'a.zip'), zip({ 'README.md': '# 대기열\n', 'screens/대기열.ts': 'export {};\n', 'emojis/x.png': Uint8Array.of(0, 255, 7) }));
    execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])', path.join(dir, 'a.zip'), path.join(dir, 'out')]);
    assert.equal(readFileSync(path.join(dir, 'out/screens/대기열.ts'), 'utf8'), 'export {};\n');
    assert.deepEqual([...readFileSync(path.join(dir, 'out/emojis/x.png'))], [0, 255, 7]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
