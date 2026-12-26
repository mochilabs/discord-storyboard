/** The server on its own, with no window open: running other people's code, finding what is wrong, and drawing. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Mind } from '../server/mind.ts';
import { fetchPicture, isPrivate, pictureOf } from '../server/picture.ts';
import { Store } from '../server/store.ts';
import { Workshop } from '../server/workshop.ts';
import { emojiIds, run } from '../src/engine/run.ts';
import { starter } from '../src/engine/starter.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'storyboard-mind-'));
const workshop = new Workshop();
after(async () => {
  await workshop.stop();
  rmSync(dir, { recursive: true, force: true });
});
const HEAD = "import { ContainerBuilder } from 'discord.js';\nimport { screen } from 'discord-storyboard';\n";
const job = (source: string, shared = '') => ({ file: 'screens/x.ts', source: HEAD + source, shared, emojis: {} });
const title = async (code: string, room = 'a') => {
  const outcome = await workshop.run(room, job(`export default screen(String(${code}), new ContainerBuilder());`));
  return 'screen' in outcome ? outcome.screen.title : JSON.stringify(outcome);
};

test('screens come out as they do in the browser, errors and their lines included', async () => {
  const { files, emojis } = starter();
  for (const file of Object.keys(files)) {
    const all = { file, source: files[file]!, shared: files['shared.ts']!, emojis: emojiIds(emojis) };
    assert.deepEqual(await workshop.run('a', all), JSON.parse(JSON.stringify(run(file, all.source, all.shared, all.emojis))));
  }
  const shared = "import { f } from '../shared';\nexport default screen('a', f());";
  for (const [source, base] of [["\nexport default screen(nope, new ContainerBuilder());", ''], ['export default screen(', ''], [shared, "\n\nexport const f = () => { throw new Error('in shared'); };"], [shared, 'export const f = 1;\nfoo();']] as const) {
    const one = job(source, base);
    assert.deepEqual(await workshop.run('a', one), run(one.file, one.source, base));
  }
  assert.equal(await title("(1234567.5).toLocaleString() + new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' }).format(9900) + new Date(0).toLocaleDateString('ko-KR', { timeZone: 'UTC' })"), '1,234,567.5₩9,9001970. 1. 1.');
});

test('the code of a screen cannot get out, go on for ever, or touch another project', { timeout: 20000 }, async () => {
  for (const name of ['fetch', 'process', 'require', '__write', 'XMLHttpRequest', 'WebSocket', 'setTimeout', 'WebAssembly']) assert.equal(await title(`typeof (globalThis as any).${name}`), 'undefined', name);
  // What gets code out of Node's own vm finds only the engine itself here.
  assert.equal(await title("typeof (screen as any).constructor.constructor('return this')().process"), 'undefined');
  assert.equal(await title("typeof (Number.prototype.toLocaleString as any).constructor('return this')().process"), 'undefined');
  assert.equal(await title('((globalThis as any).left = 1)'), '1');
  assert.equal(await title('(globalThis as any).left', 'b'), 'undefined');
  assert.match(JSON.stringify(await workshop.run('a', job('for (;;);'))), /2초 안에/);
  assert.ok('error' in (await workshop.run('a', job('const a: any[] = []; for (;;) a.push(new Array(1e6).fill(1));'))));
  assert.ok('error' in (await workshop.run('a', job('const f = (): any => f(); f();'))));
  assert.equal(await title('1 + 1'), '2');
});

test('it knows what is wrong, runs only what changed, and draws a broken screen as it was', { timeout: 20000 }, async () => {
  const store = new Store(path.join(dir, 'p'));
  let ran = 0;
  const counting = { run: (...args: Parameters<Workshop['run']>) => (ran++, workshop.run(...args)) } as unknown as Workshop;
  const mind = new Mind(store, counting, 'p');
  const first = await mind.look();
  assert.deepEqual([first.problems, first.screens.queue!.title, first.screens.add!.modal, ran], [[], '대기열', true, 6]);
  store.change({ type: 'write', file: 'screens/empty.ts', text: `nope;\n${store.project.files['screens/empty.ts']}` }, 'test');
  store.change({ type: 'delete', id: 'picked' }, 'test');
  const [second, same] = await Promise.all([mind.look(), mind.look()]);
  assert.deepEqual(second, same);
  assert.equal(ran, 7);
  assert.deepEqual(second.problems.filter((p) => p.level === 'error').map((p) => [p.file, p.missing ?? p.message]), [['screens/empty.ts', 'nope 이름을 찾을 수 없어요.'], ['screens/queue.ts', 'picked']]);
  assert.equal(second.screens.empty!.stopped, true);
  assert.ok((await pictureOf(workshop, store, 'empty', mind.screens.empty!, {})).png.length > 1000);

  // An error in shared.ts leaves the screens as they were.
  store.change({ type: 'write', file: 'shared.ts', text: 'oops;' }, 'test');
  assert.deepEqual((await mind.look()).problems.filter((p) => p.file === 'shared.ts').map((p) => p.message), ['oops 이름을 찾을 수 없어요.']);
  assert.equal(mind.screens.queue!.title, '대기열');
});

test('a picture is as wide as asked, grows with open menus, and has room for long text on a phone', { timeout: 20000 }, async () => {
  const store = new Store(path.join(dir, 'q'));
  store.change({ type: 'write', file: 'shared.ts', text: "export const songs = ['밤편지인데 제목이 휴대폰에서는 두 줄이에요', 'Ditto'];" }, 'test');
  const mind = new Mind(store, workshop, 'q');
  await mind.look();
  const draw = (how: object) => pictureOf(workshop, store, 'queue', mind.screens.queue!, how);
  const [wide, phone, menus] = [await draw({}), await draw({ phone: true }), await draw({ menus: true })];
  assert.deepEqual([wide.width, phone.width, menus.width], [738, 558, 738]);
  assert.ok(phone.height > wide.height && menus.height > wide.height + 60, JSON.stringify([wide.height, phone.height, menus.height]));
});

test('pictures from the web are never taken from this computer or its network', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '172.20.0.1', '169.254.169.254', '100.100.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'nonsense']) assert.ok(isPrivate(ip), ip);
  for (const ip of ['8.8.8.8', '162.159.130.233', '2606:4700::1111']) assert.ok(!isPrivate(ip), ip);
  for (const url of ['http://example.com/a.png', 'https://127.0.0.1/a.png', 'https://[::1]/a.png', 'https://2130706433/a.png', 'https://localhost/a.png', 'file:///etc/passwd', 'nope']) await assert.rejects(fetchPicture(url));
});
