/** The editor in a real Chrome, on a server and project folder of its own. Run with `npm run test:browser`. */
import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type Frame, type Locator, type Page } from 'playwright-core';

const PORT = Number(process.env.TEST_PORT ?? 5390);
const home = mkdtempSync(path.join(tmpdir(), 'storyboard-e2e-'));
/** Every test has a project of its own. */
let project = '';
let dir = '';
let count = 0;
const here = (name = project) => `http://localhost:${PORT}/?project=${encodeURIComponent(name)}`;
const root = path.resolve(import.meta.dirname, '../..');
let server: ChildProcess;
let browser: Browser;
let page: Page;
const errors: string[] = [];

before(async () => {
  server = spawn(path.join(root, 'node_modules/.bin/vite'), ['--bypass-lock'], { cwd: root, env: { ...process.env, PORT: String(PORT), STORYBOARD_DIR: home, STORYBOARD_OPEN: '0', STORYBOARD_CACHE: path.join(root, 'node_modules/.vite-test') }, stdio: 'ignore', detached: true });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => {
  if (process.env.SHOT) await page?.screenshot({ path: process.env.SHOT }).catch(() => {});
  await browser?.close();
  if (server?.pid) process.kill(-server.pid);
  rmSync(home, { recursive: true, force: true });
});

const read = (file: string) => readFileSync(path.join(dir, file), 'utf8');
const row = (id: string) => page.locator(`[data-row="s:${id}"]`);
const tabs = () => page.locator('[role=tab]').evaluateAll((all) => all.map((t) => t.textContent!.trim() + (t.classList.contains('preview') ? '*' : '')));
const picture = (): Frame => page.frames()[1]!;
const node = (id: string) => picture().locator(`.node[data-node="${id}"]`);
const inNode = (id: string, text: string) => node(id).locator('[data-at]').filter({ hasText: text }).last();
const code = () => page.evaluate(async () => (await import(/* @vite-ignore */ `${location.origin}/src/state/editor.svelte.ts`)).app.editor?.getValue() as string);
const state = <T>(pick: string): Promise<T> => page.evaluate(async (p) => new Function('app', `return ${p}`)((await import(/* @vite-ignore */ `${location.origin}/src/state/editor.svelte.ts`)).app), pick) as Promise<T>;
const until = async (what: string, check: () => unknown) => {
  let last: unknown;
  for (let i = 0; i < 60; i++) {
    try {
      if (await check()) return;
    } catch (error) {
      last = error;
    }
    await page.waitForTimeout(50);
  }
  const said = await page.locator('.notice').allInnerTexts();
  assert.fail(`${what}${last ? `: ${last}` : ''} | notice: ${said} | errors: ${errors}`);
};
/** Saved, and every file run. The flow runs last and moves the whole picture over by a column. */
const settled = () => until('settled', () => state('app.loaded && app.connected && !app.unsaved.size && app.project.order.every((id) => app.screens[id] || app.errors[`screens/${id}.ts`]) && (app.commands.length > 0 || !!app.errors["flow.ts"] || !app.project.files["flow.ts"].includes("command("))'));

/** Moves by hand: press, a few steps, release. */
async function drag(from: Locator, to: Locator, at: { x: number; y: number } = { x: 0.5, y: 0.5 }, scroll = true) {
  if (scroll) await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * at.x, b.y + b.height * at.y, { steps: 8 });
  await page.mouse.up();
}
/** Puts the cursor at the end of a line of the open file and types. */
async function typeAt(line: number, text: string) {
  await page.evaluate(async (n) => {
    const { app } = await import(/* @vite-ignore */ `${location.origin}/src/state/editor.svelte.ts`);
    app.editor.setPosition({ lineNumber: n, column: 1e6 });
    app.editor.focus();
  }, line);
  await page.keyboard.insertText(text);
}

beforeEach(async () => {
  await page?.context().close();
  errors.length = 0;
  // Every test starts from the example.
  project = `시험 ${++count}`;
  dir = path.join(home, project);
  assert.ok((await fetch(`http://localhost:${PORT}/api/projects/create?name=${encodeURIComponent(project)}`, { method: 'POST' })).ok);
  const open = await browser.newContext({ viewport: { width: 1900, height: 1000 }, colorScheme: 'light' });
  page = await open.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location().url}`));
  await page.goto(here());
  await settled();
});
const clean = () => assert.deepEqual(errors, []);

test('it opens with the example, one tab, the whole flow and no problems', async () => {
  assert.deepEqual(await tabs(), ['queue']);
  await until('drawn', async () => (await picture().locator('.node').count()) === 5);
  assert.match(await page.locator('[aria-label="문제"]').innerText(), /문제가 없어요/);
  // The code has no type errors either, with the real types of the builders.
  await page.waitForTimeout(2500);
  const marks = await page.evaluate(async () => (await import(/* @vite-ignore */ `${location.origin}/src/ui/monaco.ts`)).monaco.editor.getModelMarkers({}).map((m: any) => m.message));
  assert.deepEqual(marks, []);
  clean();
});

test('one click reuses the preview tab, and typing keeps it', async () => {
  await state('((globalThis.first = app.editor), 0)');
  await row('picked').click();
  await row('add').click();
  assert.deepEqual(await tabs(), ['queue', 'add*']);
  assert.equal(await state('app.current'), 'add');
  assert.ok(await node('add').evaluate((n) => n.classList.contains('is-current')));
  await typeAt(1, ' ');
  assert.deepEqual(await tabs(), ['queue', 'add']);
  await row('empty').click();
  assert.deepEqual(await tabs(), ['queue', 'add', 'empty*']);
  assert.ok(await state('globalThis.first === app.editor'), 'one code editor for every tab');
  clean();
});

test('a new screen is made from the keyboard and drawn at once', async () => {
  await page.keyboard.press('Alt+n');
  await page.keyboard.type('Queue');
  assert.match(await page.locator('#name-reason').innerText(), /이미 있어요/);
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('.naming input').isVisible());
  await page.locator('.naming input').fill('help');
  await page.keyboard.press('Enter');
  await until('drawn', () => state('app.screens.help'));
  assert.ok(existsSync(path.join(dir, 'screens/help.ts')));
  assert.deepEqual(await state('app.project.order'), ['queue', 'help', 'picked', 'add', 'empty']);
  // The title is selected, ready to be typed over.
  await page.waitForTimeout(100);
  await page.keyboard.type('도움말');
  await until('title', () => state("app.screens.help.title === '도움말'"));
  clean();
});

test('a rename takes every link along, and one undo brings it all back', async () => {
  await row('queue').click();
  await page.keyboard.press('F2');
  await page.keyboard.type('songs');
  await page.keyboard.press('Enter');
  await until('renamed', () => existsSync(path.join(dir, 'screens/songs.ts')));
  await settled();
  assert.match(read('flow.ts'), /'songs'/);
  assert.equal(read('screens/picked.ts').match(/\.to\('songs'\)/g)!.length, 2);
  assert.match(read('screens/songs.ts'), /setCustomId\('queue:add'\)/);
  assert.deepEqual(await tabs(), ['songs']);
  assert.equal(await state('app.rows.length'), 0);
  await row('picked').dblclick();
  await page.keyboard.press('Control+z');
  await until('undone', () => existsSync(path.join(dir, 'screens/queue.ts')) && !existsSync(path.join(dir, 'screens/songs.ts')));
  await settled();
  assert.match(read('flow.ts'), /'queue'/);
  assert.doesNotMatch(read('screens/picked.ts'), /songs/);
  clean();
});

test('a deleted screen leaves a gap that says so, and comes back from the notice or the list', async () => {
  await row('empty').click();
  await page.keyboard.press('Delete');
  await until('gone', () => !existsSync(path.join(dir, 'screens/empty.ts')));
  assert.match(await page.locator('.notice').innerText(), /가리키는 곳이 1곳/);
  assert.match(await node('empty').innerText(), /empty 화면이 아직 없어요/);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await until('back', () => existsSync(path.join(dir, 'screens/empty.ts')));
  await settled();
  assert.deepEqual(await state('app.project.order'), ['queue', 'picked', 'add', 'empty']);

  await row('empty').click();
  await page.keyboard.press('Delete');
  await until('gone', () => !existsSync(path.join(dir, 'screens/empty.ts')));
  await picture().getByRole('button', { name: '메시지로 만들기' }).click();
  await until('made', () => existsSync(path.join(dir, 'screens/empty.ts')));
  await settled();
  assert.equal(await state('app.rows.length'), 0);
  clean();
});

test('a broken file stops alone, keeps its last picture, and says where', async () => {
  await typeAt(5, ' (');
  await until('stopped', () => state("app.errors['screens/queue.ts']"));
  assert.match(await page.locator('.stopped').innerText(), /번째 줄에서 멈췄어요/);
  assert.ok(await node('queue').evaluate((n) => n.classList.contains('is-stale')));
  assert.match(await row('queue').innerText(), /멈춤/);
  await page.reload();
  await until('stopped again', () => state("app.errors['screens/queue.ts']"));
  assert.ok(await node('queue').evaluate((n) => n.classList.contains('is-stale')));
  await page.getByRole('button', { name: '그때 코드로 되돌리기' }).click();
  await until('works', () => state("!app.errors['screens/queue.ts']"));
  clean();
});

test('code that never ends is stopped, and the page lives on', async () => {
  await row('empty').dblclick();
  await typeAt(2, '\nwhile (true) {}');
  await until('stopped', () => state("app.errors['screens/empty.ts']?.message.includes('2초')"));
  await row('picked').click();
  assert.match(await code(), /고른 곡/);
  await typeAt(6, ' ');
  await settled();
  clean();
});

test('an error in shared.ts is one error, not one for every screen', async () => {
  await page.locator('[data-row="f:shared.ts"]').click();
  assert.equal(await state('app.current'), 'queue');
  await typeAt(2, ' (');
  await until('stopped', () => state("app.errors['shared.ts']"));
  assert.deepEqual(await state('Object.keys(app.errors)'), ['shared.ts']);
  assert.equal(await picture().locator('.is-stale').count(), 0);
  clean();
});

test('a link to nowhere is an error on its line, with a button that makes the screen', async () => {
  await page.evaluate(async () => {
    const { app } = await import(/* @vite-ignore */ `${location.origin}/src/state/editor.svelte.ts`);
    const model = app.editor.getModel();
    const at = model.getValue().indexOf("'empty'") + 1;
    model.pushEditOperations([], [{ range: { startLineNumber: model.getPositionAt(at).lineNumber, endLineNumber: model.getPositionAt(at).lineNumber, startColumn: model.getPositionAt(at).column, endColumn: model.getPositionAt(at + 5).column }, text: 'help' }], () => null);
  });
  await until('missing', () => state("app.rows.some((r) => r.missing === 'help' && r.line)"));
  await page.locator('[aria-label="문제"] .sum').click();
  await page.getByRole('button', { name: 'help 화면 만들기' }).click();
  await until('made', () => existsSync(path.join(dir, 'screens/help.ts')));
  assert.equal(await state('app.active'), 'screens/queue.ts');
  await until('fixed', () => state('!app.rows.some((r) => r.missing)'));
  clean();
});

test('buttons are dragged in their row, onto a text and to another screen, and undone in one step', async () => {
  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  const before = read('screens/queue.ts');
  await drag(inNode('queue', '비우기'), inNode('queue', '곡 추가'), { x: 0.1, y: 0.5 });
  await until('order', () => read('screens/queue.ts').indexOf('queue:clear') < read('screens/queue.ts').indexOf('queue:add'));
  await page.keyboard.press('Control+z');
  await until('back', () => read('screens/queue.ts') === before);
  await settled();

  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  await drag(inNode('queue', '비우기'), node('queue').locator('.text').first(), { x: 0.5, y: 0.5 });
  assert.equal(await state('app.editor.getScrollLeft()'), 0);
  await until('accessory', () => /setButtonAccessory\(new ButtonBuilder\(\)\.setCustomId\('queue:clear'\)/.test(read('screens/queue.ts')));
  assert.equal(await page.locator('aside h2').innerText(), '버튼 Button');
  await page.keyboard.press('Control+z');
  await until('back', () => read('screens/queue.ts') === before);
  await settled();

  const picked = read('screens/picked.ts');
  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  await drag(inNode('picked', '돌아가기'), inNode('queue', '곡 추가'), { x: 0.9, y: 0.5 });
  await until('moved', () => read('screens/queue.ts').includes('song:back') && !read('screens/picked.ts').includes('song:back'));
  await page.keyboard.press('Control+z');
  await until('both back', () => read('screens/queue.ts') === before && read('screens/picked.ts') === picked);
  clean();
});

test('a component is edited in the panel, and the code follows', async () => {
  await inNode('queue', '비우기').click();
  assert.deepEqual((await page.locator('aside .label, aside .flag').allInnerTexts()).map((t) => t.replace(/\s*\d+\/\d+$/, '')), ['글자', '스타일', '이모지', '누르면 갈 화면', 'custom_id', '누를 수 없게']);
  await page.getByLabel('글자').fill('모두 비우기');
  await page.getByLabel('스타일').selectOption('Success');
  await page.getByLabel('누르면 갈 화면').selectOption('picked');
  await until('written', () => /setLabel\('모두 비우기'\)\.setStyle\(ButtonStyle\.Success\)\.to\('picked'\)/.test(read('screens/queue.ts')));
  await until('drawn', () => inNode('queue', '모두 비우기').isVisible());
  await page.getByLabel('글자').fill('가'.repeat(81));
  // Counted as it is typed: said at the field and on the picture, which goes on being drawn.
  await page.locator('aside .reason').getByText('버튼 글자: 81자예요. 80자까지 쓸 수 있어요.').waitFor();
  assert.ok(await node('queue').locator('.btn.has-problem').isVisible());
  assert.match(await picture().locator('.type-name.chosen').innerText(), /81자예요/);
  assert.deepEqual(await state('Object.keys(app.errors)'), []);
  assert.ok(await state("app.rows.some((r) => r.field === 'label' && r.line === 17)"));
  await page.getByLabel('글자').fill('짧게');
  await until('fine', () => state('!app.rows.some((r) => r.level === "error")'));
  clean();
});

test('an uploaded emoji is stored, picked in the panel and drawn', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  await page.locator('input[type=file][accept^="image"]').setInputFiles({ name: 'heart.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: '올리기', exact: true }).click();
  await until('stored', () => existsSync(path.join(dir, 'emojis/heart.png')));
  await inNode('queue', '비우기').click();
  await page.locator('aside').getByRole('button', { name: 'heart' }).click();
  await until('drawn', () => node('queue').locator('img.emoji[src$="/heart"]').isVisible());
  await until('written', () => /\.setEmoji\(emoji\('heart'\)\)/.test(read('screens/queue.ts')));
  clean();
});

test('new parts come out of the toolbar, by dragging and by a click', async () => {
  const tool = (name: string) => page.getByRole('button', { name: `${name} 넣기` });
  await drag(tool('버튼'), inNode('queue', '곡 추가'), { x: 0.9, y: 0.5 });
  await until('button', () => /queue:add.*\n.*setCustomId\('queue:button'\)\.setLabel\('새 버튼'\)/.test(read('screens/queue.ts')));
  assert.equal(await page.locator('aside h2').innerText(), '버튼 Button');
  // The panel is open on it: name it at once.
  await page.getByLabel('글자').fill('섞기');
  await until('named', () => inNode('queue', '섞기').isVisible());

  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  await drag(tool('버튼'), node('picked').locator('.text').first(), { x: 0.5, y: 0.5 });
  await until('accessory', () => /setButtonAccessory\(new ButtonBuilder/.test(read('screens/picked.ts')));
  await page.keyboard.press('Control+z');
  await until('undone', () => !read('screens/picked.ts').includes('Accessory'));

  await row('empty').click();
  await tool('구분선').click();
  await until('separator', () => read('screens/empty.ts').includes('addSeparatorComponents'));
  // A form has tools of its own, and the other set is one click away.
  await row('add').click();
  assert.equal(await tool('버튼').count(), 0);
  await page.getByRole('button', { name: '메시지', exact: true }).click();
  await tool('버튼').click();
  assert.match(await page.locator('.notice').innerText(), /입력창에는 글과 입력칸만/);
  await page.getByRole('button', { name: '입력창', exact: true }).click();
  await tool('한 줄 입력').click();
  await until('field', () => read('screens/add.ts').includes("setCustomId('add:input')"));
  await settled();
  assert.deepEqual(await state('Object.keys(app.errors)'), []);
  clean();
});

test('what Discord would refuse is refused while it is dragged, with the reason', async () => {
  const tool = (name: string) => page.getByRole('button', { name: `${name} 넣기` });
  await inNode('queue', '곡 추가').click();
  for (let i = 0; i < 3; i++) {
    await tool('버튼').click();
    await until(`button ${i}`, () => (read('screens/queue.ts').match(/queue:button/g) ?? []).length === i + 1);
    await settled();
  }
  // Five in the row: a sixth goes nowhere.
  const full = read('screens/queue.ts');
  const from = (await tool('버튼').boundingBox())!;
  const to = (await inNode('queue', '곡 추가').boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width - 4, to.y + to.height / 2, { steps: 6 });
  assert.match(await page.locator('.hint').innerText(), /한 줄에 버튼이 6개예요/);
  assert.equal(await picture().locator('.is-refused').count(), 1);
  await page.mouse.up();
  assert.match(await page.locator('.notice').innerText(), /한 줄에 버튼이 6개예요/);
  assert.equal(read('screens/queue.ts'), full);

  // Five fields in a form, and the tools say so before they are pressed.
  await row('add').click();
  for (let i = 1; i < 5; i++) {
    await tool('한 줄 입력').click();
    await until(`field ${i}`, () => (read('screens/add.ts').match(/setTextInputComponent/g) ?? []).length === i + 1);
    await settled();
  }
  assert.match(await page.locator('.meters').innerText(), /칸 5\/5/);
  assert.equal(await tool('한 줄 입력').getAttribute('aria-disabled'), 'true');
  assert.match((await tool('한 줄 입력').getAttribute('title'))!, /입력창의 칸: 6개/);
  clean();
});

test('screens and components say what they are', async () => {
  assert.match(await node('add').locator('header').innerText(), /입력창/);
  assert.match(await node('queue').locator('header').innerText(), /메시지/);
  await inNode('queue', '곡 추가').hover();
  assert.equal(await picture().locator('.type-name.hovered').innerText(), '버튼Button');
  await node('queue').locator('.text').first().click();
  assert.equal(await picture().locator('.type-name.chosen').innerText(), '글Text Display');
  clean();
});

test('the simulator goes through the flow like Discord', async () => {
  await page.getByRole('button', { name: '시뮬레이터', exact: true }).click();
  const sim = page.getByRole('region', { name: '시뮬레이터' });
  await page.keyboard.type('/대');
  await page.keyboard.press('Enter');
  await sim.getByRole('button', { name: '곡 추가' }).click();
  // The form keeps back an empty field, as Discord does.
  await sim.locator('[data-submit]').click();
  assert.match(await sim.locator('.note').innerText(), /꼭 채워야 해요/);
  await sim.getByLabel('곡 제목 또는 주소').fill('Ditto');
  await sim.locator('[data-submit]').click();
  assert.equal(await sim.getByRole('dialog').count(), 0);
  await sim.locator('summary').click();
  await sim.locator('.option').first().click();
  await sim.getByText('이 곡을 어떻게 할까요?').waitFor();
  assert.equal(await sim.locator('.chat > .message').count(), 1);
  await sim.getByRole('button', { name: '돌아가기' }).click();
  await sim.getByRole('button', { name: '비우기' }).click();
  await sim.getByText('대기열이 비어 있어요.').waitFor();
  // What is changed in the code shows here at once.
  writeFileSync(path.join(dir, 'screens/empty.ts'), read('screens/empty.ts').replace('비어 있어요', '텅 비었어요'));
  await sim.getByText('대기열이 텅 비었어요.').waitFor();
  await sim.getByRole('button', { name: '처음부터' }).click();
  assert.equal(await sim.locator('.chat > .message').count(), 0);
  clean();
});

test('a line is pulled from a button to a screen, or to nowhere for a new one', async () => {
  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  const port = () => picture().locator('.port');
  await inNode('picked', '빼기').hover();
  await drag(port(), node('empty').locator('header'), undefined, false);
  await until('linked', () => /song:remove.*\.to\('empty'\)/.test(read('screens/picked.ts')));
  await page.keyboard.press('Control+z');
  await until('undone', () => /song:remove.*\.to\('queue'\)/.test(read('screens/picked.ts')));
  await settled();

  // A new button, led to a screen that is made on the spot.
  await row('empty').click();
  await page.getByRole('button', { name: '버튼 넣기' }).click();
  await until('button', () => read('screens/empty.ts').includes('empty:button'));
  await settled();
  const frame = (await page.locator('iframe').boundingBox())!;
  const at = (await port().boundingBox())!;
  await page.mouse.move(at.x + 5, at.y + 5);
  await page.mouse.down();
  await page.mouse.move(frame.x + 80, frame.y + frame.height - 90, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('menuitem', { name: '새 메시지를 만들어 잇기' }).click();
  await until('made', () => existsSync(path.join(dir, 'screens/screen.ts')) && read('screens/empty.ts').includes(".to('screen')"));
  await page.keyboard.type('help');
  await page.keyboard.press('Enter');
  await until('named', () => existsSync(path.join(dir, 'screens/help.ts')) && read('screens/empty.ts').includes(".to('help')"));
  await settled();
  assert.deepEqual(await state('app.rows.filter((r) => r.level === "error")'), []);

  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  await node('add').locator('.modal-title').hover();
  await drag(port(), node('picked').locator('header'), undefined, false);
  await until('form', () => read('screens/add.ts').includes(".to('picked')"));
  clean();
});

test('the code and the design can each be put away, but not both', async () => {
  const button = (name: string) => page.getByRole('group', { name: '패널' }).getByRole('button', { name });
  await button('코드').click();
  assert.equal(await page.locator('.monaco-editor').first().isVisible(), false);
  await inNode('queue', '곡 추가').click();
  assert.equal(await page.locator('aside h2').innerText(), '버튼 Button');
  await button('디자인').click();
  assert.ok(await page.locator('.monaco-editor').first().isVisible());
  assert.equal(await page.locator('iframe').isVisible(), false);
  await page.reload();
  await settled();
  assert.equal(await page.locator('iframe').isVisible(), false);
  await button('디자인').click();
  await until('picture', () => node('queue').isVisible());
  clean();
});

test('bot code is copied and saved without anything of the editor', async () => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const open = () => page.getByRole('button', { name: '내보내기' }).click();
  await open();
  await page.getByRole('menuitem', { name: '이 화면 코드 복사' }).click();
  await until('copied', async () => (await page.evaluate(() => navigator.clipboard.readText())).includes('export default new ContainerBuilder()'));
  assert.doesNotMatch(await page.evaluate(() => navigator.clipboard.readText()), /\.to\(|storyboard/);
  await open();
  await page.getByRole('menuitem', { name: '모든 화면을 bot 폴더에 저장' }).click();
  await until('saved', () => existsSync(path.join(dir, 'bot/screens/picked.ts')));
  await open();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: '/대기열 명령을 zip으로 받기' }).click()]);
  assert.equal(file.suggestedFilename(), '대기열.zip');
  assert.ok(readFileSync(await file.path()).includes('flow.json'));
  clean();
});

test('the flows are printed as a PDF, each on one page of its size', async () => {
  // The print window cannot be pressed from here, so what would be printed is kept instead.
  await state(`(new MutationObserver((all) => {
    for (const n of all.flatMap((m) => [...m.addedNodes])) if (n.tagName === 'IFRAME') n.contentWindow.print = () => (globalThis.printed = n.contentDocument.documentElement.outerHTML);
  }).observe(document.body, { childList: true }), 0)`);
  await page.getByRole('button', { name: '내보내기' }).click();
  await page.getByRole('menuitem', { name: '모든 흐름을 PDF로 저장' }).click();
  await until('printed', () => page.evaluate(() => (globalThis as any).printed));
  const html = (await page.evaluate(() => (globalThis as any).printed)) as string;
  const paper = await page.context().newPage();
  await paper.setContent(html.replace(/<script>[^]*?<\/script>/, ''));
  const flows = await paper.locator('[data-page]').count();
  assert.ok(flows > 0);
  const pdf = (await paper.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  assert.equal(pdf.match(/\/Type \/Page\b/g)?.length, flows);
  clean();
});

test('the canvas moves by hand and grows where the pointer is', async () => {
  const frame = (await page.locator('iframe').boundingBox())!;
  const box = async (id = 'queue') => (await node(id).boundingBox())!;
  const empty = { x: frame.x + 60, y: frame.y + frame.height - 60 };
  const pull = async (from: { x: number; y: number }, button: 'left' | 'middle' = 'left') => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button });
    await page.mouse.move(from.x + 120, from.y - 90, { steps: 5 });
    await page.mouse.up({ button });
  };
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 3, `${a} is not ${b}`);
  let was = await box();
  await pull(empty);
  let now = await box();
  close(now.x, was.x + 120);
  close(now.y, was.y - 90);

  // On a button: the wheel button and the space bar move the canvas and leave the button alone.
  const before = read('screens/queue.ts');
  for (const by of ['middle', 'space'] as const) {
    was = await box();
    const b = (await inNode('queue', '곡 추가').boundingBox())!;
    const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await page.mouse.move(at.x, at.y);
    if (by === 'space') await page.keyboard.down('Space');
    await pull(at, by === 'space' ? 'left' : 'middle');
    if (by === 'space') await page.keyboard.up('Space');
    now = await box();
    close(now.x, was.x + 120);
    assert.equal(await state('app.selected ?? null'), null);
  }
  assert.equal(read('screens/queue.ts'), before);

  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  was = await box();
  await page.mouse.move(was.x, was.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -60);
  await page.keyboard.up('Control');
  await until('bigger', async () => (await box()).width > was.width * 1.1);
  now = await box();
  close(now.x, was.x);
  close(now.y, was.y);

  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  for (const id of ['queue', 'picked', 'add', 'empty']) {
    const b = await box(id);
    assert.ok(b.x >= frame.x && b.y >= frame.y && b.x + b.width <= frame.x + frame.width && b.y + b.height <= frame.y + frame.height, id);
  }
  clean();
});

test('tabs close, reopen where they were, move and overflow', async () => {
  await row('picked').dblclick();
  await typeAt(4, '');
  await page.keyboard.press('Alt+w');
  assert.deepEqual(await tabs(), ['queue']);
  assert.ok(existsSync(path.join(dir, 'screens/picked.ts')));
  await page.keyboard.press('Alt+Shift+t');
  assert.deepEqual(await tabs(), ['queue', 'picked']);
  assert.equal(await state('app.editor.getPosition().lineNumber'), 4);
  await row('add').dblclick();
  await page.keyboard.press('Alt+[');
  assert.equal(await state('app.active'), 'screens/picked.ts');
  await page.locator('[role=tab]').nth(2).dragTo(page.locator('[role=tab]').first(), { targetPosition: { x: 5, y: 10 } });
  assert.deepEqual(await tabs(), ['add', 'queue', 'picked']);
  await page.reload();
  await settled();
  assert.deepEqual(await tabs(), ['add', 'queue', 'picked']);
  await page.locator('[role=tab]').first().click();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Alt+w');
  assert.deepEqual(await tabs(), []);
  assert.ok(await page.getByText('왼쪽에서 화면을 고르면 코드가 열려요.').isVisible());
  clean();
});

test('quick open finds a screen by the text of its button', async () => {
  await page.keyboard.press('Control+p');
  await page.keyboard.type('돌아가기');
  await page.keyboard.press('Enter');
  assert.equal(await state('app.active'), 'screens/picked.ts');
  assert.equal(await page.locator('dialog').count(), 0);
  await page.keyboard.press('Control+p');
  await page.keyboard.press('Enter');
  assert.equal(await state('app.active'), 'screens/queue.ts');
  clean();
});

test('two windows show the same, and outside edits arrive', async () => {
  const other = await page.context().newPage();
  await other.goto(here());
  await other.locator('[data-row="s:empty"]').waitFor();
  await row('empty').dblclick();
  await typeAt(1, ' // hi');
  await until('second window', () => other.evaluate(async () => (await import(/* @vite-ignore */ `${location.origin}/src/state/editor.svelte.ts`)).app.texts['screens/empty.ts'].includes('// hi')));
  await other.close();
  writeFileSync(path.join(dir, 'screens/empty.ts'), read('screens/empty.ts').replace('비어 있어요', '텅 비었어요'));
  await until('from disk', async () => (await node('empty').innerText()).includes('텅 비었어요'));
  clean();
});

test('narrow windows keep every part within reach', async () => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.reload();
  await settled();
  assert.equal(await page.locator('.list').count(), 0);
  await page.keyboard.press('Control+b');
  await row('picked').click();
  await until('list left', async () => (await page.locator('.list').count()) === 0);
  await page.setViewportSize({ width: 700, height: 800 });
  await page.getByRole('button', { name: '디자인', exact: true }).click();
  assert.ok(await page.locator('iframe').isVisible());
  await page.getByRole('button', { name: '코드', exact: true }).click();
  assert.ok(await page.locator('.monaco-editor').first().isVisible());
  clean();
});

/** Runs a change on the store of the open page. */
const act = (body: string) => page.evaluate(async (b) => new Function('app', `return (async () => { ${b} })()`)((await import(/* @vite-ignore */ `${location.origin}/src/state/editor.svelte.ts`)).app), body);
/** Replaces text in a file as typing would. */
const swap = (file: string, from: string, to: string) =>
  act(`const m = app.modelOf(${JSON.stringify(file)}); const at = m.getValue().indexOf(${JSON.stringify(from)}); if (at < 0) throw new Error('not there'); const p = m.getPositionAt(at), q = m.getPositionAt(at + ${from.length}); m.pushEditOperations([], [{ range: { startLineNumber: p.lineNumber, startColumn: p.column, endLineNumber: q.lineNumber, endColumn: q.column }, text: ${JSON.stringify(to)} }], () => null);`);

test('the selection stays on its component when the code above it changes', async () => {
  await inNode('queue', '비우기').click();
  await swap('screens/queue.ts', "new ButtonBuilder().setCustomId('queue:add')", "new ButtonBuilder().setCustomId('front').setLabel('앞').setStyle(ButtonStyle.Success),\n    new ButtonBuilder().setCustomId('queue:add')");
  await until('drawn', () => inNode('queue', '앞').isVisible());
  assert.equal(await page.getByLabel('글자').inputValue(), '비우기');
  await picture().locator('body').press('Delete');
  await until('deleted', () => !read('screens/queue.ts').includes('queue:clear'));
  assert.match(read('screens/queue.ts'), /queue:add/);
  clean();
});

test('typing goes on being saved through a rename and a broken connection', async () => {
  await swap('screens/queue.ts', '### 대기열', '### 노래');
  await act("await app.rename('queue', 'songs')");
  await swap('screens/songs.ts', '### 노래', '### 노래들');
  await until('saved under the new name', () => read('screens/songs.ts').includes('### 노래들'));
  await settled();

  // The server is away for a moment, and the window is left alone after.
  await act("app.socket.close(); app.connected = false;");
  await swap('screens/empty.ts', '비어 있어요', '텅 비었어요');
  await until('saved after coming back', () => read('screens/empty.ts').includes('텅 비었어요'));
  await settled();
  clean();
});

test('code in a screen cannot reach the network or the project', async () => {
  const tried = await act(`
    const code = (body) => "import { ContainerBuilder } from 'discord.js';\\nimport { screen } from 'discord-storyboard';\\nlet g: any = globalThis, f: any;\\nwhile (g && !f) { f = Object.getOwnPropertyDescriptor(g, 'fetch')?.value; g = Object.getPrototypeOf(g); }\\n" + body + "\\nexport default screen('x', new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('x')));";
    const before = performance.getEntriesByType('resource').length;
    app.modelOf('screens/empty.ts').setValue(code("f?.call(globalThis, location.origin + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'delete_screen', arguments: { id: 'add' } } }) }).catch(() => {});"));
    await new Promise((r) => setTimeout(r, 900));
    return app.project.order;
  `);
  assert.deepEqual(tried, ['queue', 'picked', 'add', 'empty']);
  assert.ok(existsSync(path.join(dir, 'screens/add.ts')));
  assert.ok(await state('app.screens.empty.title === "x"'), 'the rest of the code still runs');
});

test('a line reaches a screen nothing leads to yet, and one bad screen leaves the others drawn', async () => {
  await act("await app.add('lonely', 'message', { open: false })");
  await settled();
  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  await inNode('picked', '빼기').hover();
  await drag(picture().locator('.port'), node('lonely').locator('header'), undefined, false);
  await until('linked', () => /song:remove.*\.to\('lonely'\)/.test(read('screens/picked.ts')));

  await swap('screens/lonely.ts', "new ContainerBuilder()", "{ type: 17, components: [null] } as any, {}) || (0 as any, new ContainerBuilder()");
  await until('said', () => state("app.errors['screens/lonely.ts']"));
  await swap('screens/empty.ts', '비어 있어요', '텅 비었어요');
  await until('others go on', async () => (await node('empty').innerText()).includes('텅 비었어요'));
});

test('every panel leaves the picture room, and nothing slides out of reach', async () => {
  const inside = async (el: Locator, width: number) => {
    const b = (await el.boundingBox())!;
    assert.ok(b && b.x >= 0 && b.x + b.width <= width + 1, `${await el.evaluate((e) => e.outerHTML.slice(0, 80))}: ${JSON.stringify(b)}`);
  };
  for (const width of [1440, 1000]) {
    await page.setViewportSize({ width, height: 900 });
    if (width < 1100) await act('app.listOpen = false');
    await inNode('queue', '곡 추가').click();
    await page.getByRole('button', { name: '시뮬레이터', exact: true }).click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('main')!.scrollLeft === 0), true);
    await inside(page.getByRole('region', { name: '시뮬레이터' }), width);
    await page.getByRole('button', { name: '시뮬레이터 닫기' }).click();
    for (const name of ['한눈에 맞추기', '크게', '부품 더 보기']) await inside(page.getByRole('button', { name }), width);
    await act('app.select(undefined)');
  }
  // One pane alone has all the width.
  await page.setViewportSize({ width: 1440, height: 900 });
  await act('app.showCode = false');
  assert.ok((await page.locator('iframe').boundingBox())!.width > 1100);
  await act('app.showCode = true; app.showPicture = false');
  assert.ok((await page.locator('.monaco-editor').first().boundingBox())!.width > 1100);
  await act('app.showPicture = true');
  clean();
});

test('a form with several outcomes asks which, where it can be seen', async () => {
  await swap('screens/add.ts', ".to('queue')", ".to('queue', '찾았을 때').to('empty', '못 찾았을 때')");
  await settled();
  await until('links', () => state('app.screens.add.links.length === 2'));
  await page.getByRole('button', { name: '시뮬레이터', exact: true }).click();
  const sim = page.getByRole('region', { name: '시뮬레이터' });
  await sim.getByRole('button', { name: '/대기열' }).click();
  await sim.getByRole('button', { name: '곡 추가' }).click();
  await sim.getByLabel('곡 제목 또는 주소').fill('Ditto');
  await sim.locator('[data-submit]').click();
  await sim.getByRole('button', { name: '못 찾았을 때' }).click();
  await sim.getByText('대기열이 비어 있어요.').waitFor();
  clean();
});

/** Calls an MCP tool the way an agent does. */
async function tool(name: string, args: object): Promise<string> {
  const res = await fetch(`http://localhost:${PORT}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { project, ...args } } }),
  });
  const body = await res.text();
  const { content } = JSON.parse(body.startsWith('{') ? body : /^data: (.*)$/m.exec(body)![1]!).result;
  return content[0].text ?? content[0].data;
}

test('agents are seen at work, each with its own cursor, and can be followed', async () => {
  await page.getByRole('button', { name: '한눈에 맞추기' }).click();
  const cursor = (name: string) => picture().locator('.agent-cursor', { hasText: name });
  const on = async (name: string, id: string, text: string) => {
    const [c, b] = [(await cursor(name).locator('svg').boundingBox())!, (await inNode(id, text).boundingBox())!];
    return c.x >= b.x && c.x <= b.x + b.width && c.y >= b.y && c.y <= b.y + b.height;
  };
  const [first, second] = [
    tool('edit_file', { file: 'screens/queue.ts', old_text: "setLabel('비우기')", new_text: "setLabel('모두 비우기')" }),
    tool('edit_file', { file: 'screens/picked.ts', old_text: "setLabel('빼기')", new_text: "setLabel('대기열에서 빼기')", agent: '디자이너' }),
  ];
  assert.match(await first, /No problems/);
  assert.match(await second, /No problems/);
  await until('on their buttons', async () => (await on('Agent', 'queue', '모두 비우기')) && (await on('디자이너', 'picked', '대기열에서 빼기')));
  // The file that is open shows the name in the code too.
  await until('in the code', async () => (await page.locator('.agent-name').allInnerTexts()).join() === 'Agent');
  // A redrawn or resized picture leaves the cursor on its button.
  await page.getByRole('button', { name: '크게' }).click();
  await until('after zooming', () => on('Agent', 'queue', '모두 비우기'));

  await page.getByRole('button', { name: '디자이너' }).click();
  await until('opened', () => state("app.active === 'screens/picked.ts'"));
  await tool('add_screen', { id: 'help', title: '도움말', agent: '디자이너' });
  await until('along', () => state("app.active === 'screens/help.ts'"));
  await until('in view', async () => {
    const [n, f] = [(await node('help').boundingBox())!, (await page.locator('iframe').boundingBox())!];
    return n.y >= f.y && n.y + n.height <= f.y + f.height;
  });
  // Any click of one's own ends it.
  await row('queue').click();
  await tool('read_file', { file: 'screens/add.ts', agent: '디자이너' });
  await until('over there', () => state("app.agents.some((a) => a.file === 'screens/add.ts')"));
  assert.equal(await state('app.active'), 'screens/queue.ts');
  clean();
});

test('projects are made, opened, closed, renamed and deleted from the list', async () => {
  const list = () => page.locator('main li a b').allInnerTexts();
  await typeAt(1, ' // last words');
  // Closing waits for what was typed.
  await page.locator('header .project').click();
  await page.getByRole('menuitem', { name: '프로젝트 닫기' }).click();
  await page.getByRole('heading', { name: '프로젝트' }).waitFor();
  assert.match(read('screens/queue.ts'), /last words/);
  assert.ok((await list()).includes(project));

  await page.getByRole('button', { name: '새 프로젝트' }).click();
  await page.keyboard.type(project);
  assert.match(await page.locator('#why').innerText(), /이미 있어요/);
  await page.getByLabel('프로젝트 이름').fill('음악봇');
  await page.getByLabel('빈 프로젝트').check();
  await page.getByRole('button', { name: '만들기' }).click();
  await page.waitForURL(/project=/);
  await until('open', () => state('app.loaded && app.project.order.length === 0'));
  assert.equal(await page.title(), '음악봇');

  // Straight from one to the other, and back by the browser's own button.
  await page.locator('header .project').click();
  await page.getByRole('menuitem', { name: `${project} 열기` }).click();
  await until('the first one', () => state('app.project.order.length === 4').catch(() => false));
  await page.goBack();
  await until('back', async () => (await page.title()) === '음악봇');

  // Renamed from elsewhere, the window goes along.
  await until('connected', () => state('app.connected'));
  await fetch(`http://localhost:${PORT}/api/projects/rename?name=${encodeURIComponent('음악봇')}&to=${encodeURIComponent('노래봇')}`, { method: 'POST' });
  await until('renamed', async () => (await page.title()) === '노래봇');

  await page.goto(`http://localhost:${PORT}/`);
  await page.getByRole('button', { name: '노래봇 더 보기' }).click();
  await page.getByRole('menuitem', { name: '이름 바꾸기' }).click();
  await page.keyboard.type('새봇');
  await page.keyboard.press('Enter');
  await until('renamed here', async () => (await list()).includes('새봇') && !(await list()).includes('노래봇'));
  await page.getByRole('button', { name: '새봇 더 보기' }).click();
  await page.getByRole('menuitem', { name: '지우기' }).click();
  await until('deleted', async () => !(await list()).includes('새봇'));
  await page.getByRole('button', { name: '되돌리기' }).click();
  await until('restored', async () => (await list()).includes('새봇'));
  await page.goto(here('없는 봇'));
  await until('told', async () => /없는 봇 프로젝트가 없어요/.test(await page.locator('.notice').innerText().catch(() => '')));
  assert.deepEqual(errors, []);
});

test('a project is saved as one .dstory file, and opens as another project', async () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  await act(`await app.addEmoji('heart', new File([new Uint8Array([${[...PNG]}])], 'x.png'))`);
  await until('emoji', () => state("'heart' in app.project.emojis"));
  await page.locator('header .project').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: '.dstory 파일로 저장' }).click()]);
  assert.equal(file.suggestedFilename(), `${project}.dstory`);
  await page.locator('header .project').click();
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: '파일 열기' }).click()]);
  await picker.setFiles({ name: `${project}.dstory`, mimeType: 'application/octet-stream', buffer: readFileSync(await file.path()) });
  await until('another', async () => (await page.title()) === `${project} 2`);
  await settled();
  assert.deepEqual(readFileSync(path.join(home, `${project} 2`, 'emojis/heart.png')), PNG);
  assert.equal(readFileSync(path.join(home, `${project} 2`, 'screens/queue.ts'), 'utf8'), read('screens/queue.ts'));
});

test('the panel tells what every agent does and did, and whoever only watches is taken along', async () => {
  const card = (name: string) => page.locator('section[aria-label="에이전트"] article', { hasText: name });
  await tool('read_file', { file: 'screens/queue.ts', agent: '디자이너' });
  // Nobody has touched this window.
  await until('taken along', () => state("app.following === '디자이너'"));
  await page.getByRole('button', { name: '에이전트', exact: true }).click();
  assert.equal(await state('app.following ?? null'), null);
  assert.match(await card('디자이너').locator('.now').innerText(), /queue[^]*읽는 중/);

  const making = tool('add_screen', { id: 'copy', code: read('screens/queue.ts').replaceAll('queue:', 'copy:'), agent: '작가' });
  await until('step by step', async () => /copy[^]*화면 만드는 중[^]*2\/4/.test(await card('작가').innerText()));
  await card('작가').getByRole('button', { name: '따라가기' }).click();
  await until('along', () => state("app.active === 'screens/copy.ts'"));
  await making;
  assert.equal(await card('작가').getByRole('button', { name: '따라가는 중' }).count(), 1);
  assert.equal(await page.locator('iframe.along').count(), 1);
  for (const [from, to] of [['곡 추가', '노래 추가'], ['노래 추가', '넣기']]) await tool('edit_file', { file: 'screens/copy.ts', old_text: from, new_text: to, agent: '작가' });
  await tool('read_file', { file: 'screens/add.ts', agent: '작가' });
  await until('what came before', async () => (await card('작가').locator('li .did').allInnerTexts()).join() === '고침 2번,화면 만듦');
  // What was done is a way there.
  await card('디자이너').locator('.now').click();
  assert.equal(await state('app.active'), 'screens/queue.ts');
  assert.equal(await state('app.following ?? null'), null);

  // It is all there again in a window that opens later, with nobody busy who is not.
  await page.waitForTimeout(3700);
  await page.reload();
  await settled();
  assert.deepEqual(await page.locator('.who b').allInnerTexts(), ['디자이너', '작가']);
  assert.match(await page.locator('section[aria-label="에이전트"] header').innerText(), /모두 쉬는 중/);
  assert.match(await card('디자이너').locator('.now').innerText(), /읽음[^]*방금/);
  clean();
});

test('an agent gets a picture of a screen, of the flow, and of a phone', async () => {
  /** Size and the color at a place, as a share of the picture, read by the browser. */
  const look = (png: string, x: number, y: number) =>
    page.evaluate(async ([data, px, py]) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const pen = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
      pen.drawImage(img, 0, 0);
      return { width: img.width, height: img.height, color: [...pen.getImageData(Math.floor(img.width * px), Math.floor(img.height * py), 1, 1).data.slice(0, 3)] };
    }, [png, x, y] as const);
  const one = await look(await tool('see_screen', { id: 'queue' }), 0.5, 0.99);
  assert.equal(one.width, 738);
  assert.deepEqual(one.color, [238, 240, 243]);
  // The card itself is Discord's dark.
  assert.ok((await look(await tool('see_screen', { id: 'queue' }), 0.9, 0.5)).color.every((c) => c < 60));
  const phone = await look(await tool('see_screen', { id: 'queue', phone: true }), 0, 0);
  assert.equal(phone.width, 558);
  // The whole card is on it: the page shows again to the right of it.
  assert.deepEqual((await look(await tool('see_screen', { id: 'queue', phone: true }), 0.985, 0.6)).color, [238, 240, 243]);
  assert.ok((await look(await tool('see_screen', { id: 'queue', phone: true }), 0.95, 0.6)).color.every((c) => c < 60));
  await tool('edit_file', { file: 'shared.ts', old_text: '밤편지', new_text: '밤편지인데 제목이 휴대폰에서는 두 줄이에요' });
  const [wide, narrow] = [await look(await tool('see_screen', { id: 'queue' }), 0, 0), await look(await tool('see_screen', { id: 'queue', phone: true }), 0, 0)];
  assert.ok(narrow.height > wide.height, `${narrow.height} is not more than ${wide.height}`);
  assert.ok((await look(await tool('see_screen', { id: 'queue', menus: true }), 0, 0)).height > 0);
  const flow = await look(await tool('see_screen', {}), 0, 0);
  assert.ok(flow.width > 1400 && flow.height > 600, JSON.stringify(flow));
  // Nothing of it stays behind, and people see what the agent saw.
  assert.equal(await page.locator('iframe').count(), 1);
  await page.getByRole('button', { name: '에이전트', exact: true }).click();
  const shot = page.locator('.shot');
  assert.match(await shot.innerText(), /전체 흐름/);
  assert.ok((await page.locator('.thumb').count()) >= 3);
  await shot.click();
  const open = page.getByRole('dialog', { name: '에이전트가 본 그림' });
  await until('in full', () => open.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 1400));
  await page.keyboard.press('Escape');
  await until('closed', async () => (await open.count()) === 0);
  // The picture lights up when it is taken.
  const lit = picture().locator('.agent-flash').first().waitFor({ state: 'attached' });
  await tool('see_screen', { id: 'queue' });
  await lit;
  clean();
});

test('with several commands the list is grouped by them, and moves, folds and finds by group', async () => {
  const group = (name: string) => page.locator('.sub', { hasText: name });
  const order = async () => (await page.locator('[role=tree] [data-row]').evaluateAll((all) => all.map((r) => (r as HTMLElement).dataset.row!))).filter((r) => /^(s:|g:in:)/.test(r));
  // One command needs no groups.
  assert.equal(await page.locator('.sub').count(), 0);
  await tool('add_screen', { id: 'help' });
  await tool('add_screen', { id: 'help-more' });
  await tool('edit_file', { file: 'flow.ts', old_text: "command('/대기열', 'queue');", new_text: "command('/대기열', 'queue');\ncommand('/도움말', 'help');\ncommand('/도움말', 'help-more', '두 번째');" });
  await until('grouped', async () => (await order()).join() === 'g:in:/대기열,s:queue,s:picked,s:add,s:empty,g:in:/도움말,s:help,s:help-more');

  // The arrow keys and Alt move within the group only.
  await row('help').click();
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+ArrowDown');
  await until('moved', async () => (await order()).slice(-2).join() === 's:help-more,s:help');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await until('folded', async () => (await order()).at(-1) === 'g:in:/도움말');
  assert.match((await group('/도움말').getAttribute('class'))!, /holds/);
  await page.reload();
  await settled();
  await until('still folded', async () => (await order()).at(-1) === 'g:in:/도움말');

  // Looking for a command finds its screens, folded or not.
  await page.getByRole('searchbox', { name: '화면 찾기' }).fill('도움');
  await until('found', async () => (await order()).join() === 'g:in:/도움말,s:help-more,s:help');
  await page.keyboard.press('Escape');
  await group('/도움말').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '이 명령의 흐름만 보기' }).click();
  await until('only its flow', async () => (await state('app.only')) === '/도움말' && (await node('queue').count()) === 0);
  await page.getByRole('button', { name: '목록 보기 방식' }).click();
  await page.getByRole('menuitem', { name: '묶지 않고 순서대로 보기' }).click();
  await until('flat', async () => (await page.locator('.sub').count()) === 0 && (await page.locator('[data-row^="c:"]').count()) === 3);
  clean();
});
