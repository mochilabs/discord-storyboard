import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { Projects } from '../server/projects.ts';
import { Store } from '../server/store.ts';
import { exportProject } from '../src/engine/project.ts';
import { starter } from '../src/engine/starter.ts';
import type { FromEditor, FromServer } from '../src/engine/protocol.ts';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
const dir = mkdtempSync(path.join(tmpdir(), 'storyboard-'));
new Store(dir);
const projects = new Projects(dir);
const PROJECT = projects.only!;
const { store } = projects.hub(PROJECT)!;
const server = createServer((req, res) => void (projects.handle(req, res) || res.writeHead(404).end()));
server.on('upgrade', (req, socket, head) => void (projects.upgrade(req, socket, head) || socket.destroy()));
let base = '';
const open: WebSocket[] = [];

before(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  for (const socket of open) socket.terminate();
  projects.stop();
  server.closeAllConnections();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

/** An editor: sends messages, and waits for one that fits. */
async function editor() {
  const socket = new WebSocket(`ws://${base}/sync?project=${PROJECT}`, { origin: `http://${base}` });
  open.push(socket);
  const got: FromServer[] = [];
  let wake = () => {};
  socket.on('message', (raw) => {
    got.push(JSON.parse(String(raw)));
    wake();
  });
  const next = async <T extends FromServer['type']>(type: T): Promise<Extract<FromServer, { type: T }>> => {
    for (;;) {
      const at = got.findIndex((m) => m.type === type);
      if (at >= 0) return got.splice(at, 1)[0] as any;
      await new Promise<void>((resolve) => (wake = resolve));
    }
  };
  const state = await next('state');
  return { state, next, send: (m: FromEditor) => socket.send(JSON.stringify(m)) };
}
const tool = async (name: string, args: object = {}) => {
  const res = await fetch(`http://${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { project: PROJECT, ...args } } }),
  });
  const body = await res.text();
  const message = JSON.parse(body.startsWith('{') ? body : /^data: (.*)$/m.exec(body)![1]!);
  return { text: message.result?.content?.[0]?.text ?? JSON.stringify(message), isError: Boolean(message.result?.isError), content: message.result?.content };
};

test('a new folder gets the starter project as plain files', () => {
  assert.deepEqual(readdirSync(path.join(dir, 'screens')).sort(), ['add.ts', 'empty.ts', 'picked.ts', 'queue.ts']);
  assert.ok(existsSync(path.join(dir, 'flow.ts')));
});

test('one editor sees what the other writes, and an old write is not taken', { timeout: 5000 }, async () => {
  const [a, b] = await Promise.all([editor(), editor()]);
  const version = a.state.versions['shared.ts']!;
  a.send({ type: 'op', id: 1, op: { type: 'write', file: 'shared.ts', text: '// a\n', version } });
  assert.equal((await a.next('done')).version, version + 1);
  assert.equal((await b.next('write')).text, '// a\n');
  b.send({ type: 'op', id: 2, op: { type: 'write', file: 'shared.ts', text: '// b\n', version } });
  const stale = await b.next('stale');
  assert.deepEqual([stale.text, stale.version], ['// a\n', version + 1]);
  assert.equal(readFileSync(path.join(dir, 'shared.ts'), 'utf8'), '// a\n');
  b.send({ type: 'op', id: 3, op: { type: 'rename', from: 'queue', to: '../x' } });
  assert.match((await b.next('refused')).message, /이름은 글자로/);
});

test('websites and other pages cannot reach the project', { timeout: 5000 }, async () => {
  const status = (headers: Record<string, string>, at = '/mcp') =>
    new Promise<number>((resolve) => request(`http://${base}${at}`, { method: 'POST', headers }, (res) => (res.resume(), resolve(res.statusCode!))).end());
  assert.equal(await status({ origin: 'https://evil.example' }), 403);
  assert.equal(await status({ origin: 'http://localhost:3000' }, '/api/emoji?name=xx'), 403);
  assert.equal(await status({ host: 'evil.example' }), 403);
  // Not even the editor's own page: the code of a screen could be behind it.
  assert.equal(await status({ origin: `http://${base}` }), 403);
  // And an address that is none is answered, not fatal.
  for (const at of ['//', '/%E0%A4%A']) assert.equal(await status({}, at), at === '//' ? 404 : 400);
  await assert.rejects(new Promise((ok, no) => new WebSocket(`ws://${base}/sync`, { origin: 'https://evil.example' }).on('open', ok).on('error', no)), /403/);
});

test('emoji are checked by what is in the file, not by its name', { timeout: 5000 }, async () => {
  const upload = (name: string, body: Buffer) => fetch(`http://${base}/api/emoji?project=${PROJECT}&name=${encodeURIComponent(name)}`, { method: 'POST', body: new Uint8Array(body) });
  assert.equal((await upload('heart', PNG)).status, 200);
  const shown = await fetch(`http://${base}/emojis/${PROJECT}/heart`);
  assert.deepEqual([shown.status, shown.headers.get('content-type')], [200, 'image/png']);
  for (const [name, body, why] of [
    ['heart', PNG, /이미 있어요/],
    ['svg', Buffer.from('<svg onload="x()">'), /PNG, JPG/],
    ['../../x', PNG, /이모지 이름/],
    ['big', Buffer.concat([PNG, Buffer.alloc(300_000)]), /256KB/],
  ] as const) {
    const res = await upload(name, body);
    assert.equal(res.status, 400);
    assert.match((await res.json()).message, why);
  }
  assert.deepEqual(readdirSync(path.join(dir, 'emojis')), ['heart.png']);
});

test('MCP tools change the project in front of the editor', { timeout: 15000 }, async () => {
  const e = await editor();
  const edited = tool('edit_file', { file: 'screens/empty.ts', old_text: '대기열이 비어 있어요.', new_text: '비었어요.' });
  const seen = await e.next('write');
  assert.match(seen.text, /비었어요/);
  assert.equal(seen.by, 'mcp:Agent');
  assert.match((await edited).text, /Changed screens\/empty\.ts/);
  assert.match((await tool('edit_file', { file: 'screens/empty.ts', old_text: 'export default', new_text: 'oops;\nexport default' })).text, /error screens\/empty\.ts:4 oops 이름을/);
  await tool('edit_file', { file: 'screens/empty.ts', old_text: 'oops;\n', new_text: '' });

  e.send({ type: 'view', current: 'queue', selected: { file: 'screens/queue.ts', line: 3, code: 'x' } });
  const project = JSON.parse((await tool('get_project')).text);
  assert.deepEqual([project.user.screen, project.user.selected.line, project.emojis, project.editorOpen], ['queue', 3, ['heart'], true]);
  assert.ok((await tool('edit_file', { file: 'flow.ts', old_text: 'nope', new_text: '' })).isError);
  assert.ok((await tool('read_file', { file: '../../etc/passwd' })).isError);
  assert.ok((await tool('add_emoji', { name: 'passwd', path: '/etc/passwd' })).isError);
  // What was typed after an agent read the file is not written over.
  const { version } = { version: store.versions['shared.ts']! };
  store.change({ type: 'write', file: 'shared.ts', text: '// typed by hand\n' }, 'test');
  const late = await tool('write_file', { file: 'shared.ts', text: '// from an agent\n', version });
  assert.ok(late.isError);
  assert.match(late.text, /typed by hand/);
  await tool('show_screen', { id: 'picked' });
  assert.equal((await e.next('show')).screen, 'picked');
});

test('editors see which agent is where, before and after its change', { timeout: 15000 }, async () => {
  const e = await editor();
  const file = 'screens/picked.ts';
  const old = store.project.files[file]!;
  await tool('read_file', { file, agent: '  디자이너\n' + 'x'.repeat(50) });
  const read = await e.next('agent');
  assert.deepEqual([read.act, read.file, read.name.startsWith('디자이너 x'), read.name.length], ['read', file, true, 24]);

  const at = old.indexOf('빼기');
  const edited = tool('edit_file', { file, old_text: "setLabel('빼기')", new_text: "setLabel('지우기')", agent: '작가' });
  const going = await e.next('agent');
  assert.deepEqual([going.name, going.start, going.done], ['작가', at, undefined]);
  assert.equal(store.project.files[file], old);
  assert.equal((await e.next('write')).by, 'mcp:작가');
  const there = await e.next('agent');
  assert.equal(there.done, true);
  assert.equal(store.project.files[file]!.slice(there.start, there.end), '지우');
  assert.match((await edited).text, /No problems in screens\/picked\.ts/);

  // What the user typed while the cursor was on its way is kept, and a change that no longer fits is refused.
  const late = tool('edit_file', { file, old_text: "setLabel('지우기')", new_text: "setLabel('빼기')" });
  assert.equal((await e.next('agent')).name, 'Agent');
  store.change({ type: 'write', file, text: old }, 'test');
  assert.ok((await late).isError);
  assert.equal(store.project.files[file], old);
});

test('an agent hears about its own file first, and empty code is refused', { timeout: 10000 }, async () => {
  const e = await editor();
  for (const [name, args] of [['add_screen', { id: 'nothing', code: ' \n' }], ['write_file', { file: 'screens/queue.ts', text: '', version: store.versions['screens/queue.ts'] }]] as const) {
    const res = await tool(name, args);
    assert.ok(res.isError);
    assert.match(res.text, /The code is empty/);
  }
  assert.ok(!store.project.order.includes('nothing') && store.project.files['screens/queue.ts']);

  const file = 'screens/queue.ts';
  const now = store.project.files[file]!;
  const [shared, add] = [store.project.files['shared.ts']!, store.project.files['screens/add.ts']!];
  store.change({ type: 'write', file: 'shared.ts', text: starter().files['shared.ts']! }, 'test');
  store.change({ type: 'write', file: 'screens/add.ts', text: `theirs;\n${add}` }, 'test');
  const { text } = await tool('edit_file', { file, old_text: "setLabel('곡 추가').setStyle(ButtonStyle.Primary).to('add')", new_text: "setLabel('곡 추가'.repeat(30)).setStyle(ButtonStyle.Primary).to('later')" });
  assert.match(text, /error screens\/queue\.ts:\d+ .*120자예요/);
  assert.match(text, /not made yet: later/);
  assert.match(text, /problems of their own: screens\/add\.ts/);
  assert.doesNotMatch(text, /theirs/);
  store.change({ type: 'write', file: 'screens/add.ts', text: add }, 'test');
  store.change({ type: 'write', file: 'shared.ts', text: shared }, 'test');
  store.change({ type: 'write', file, text: now }, 'test');
});

test('a new screen arrives component by component, and what is typed meanwhile stays', { timeout: 15000 }, async () => {
  const e = await editor();
  const code = starter().files['screens/queue.ts']!;
  const added = tool('add_screen', { id: 'steps', code });
  const came = await e.next('state');
  assert.ok(!came.project.files['screens/steps.ts']!.includes('addTextDisplayComponents'));
  const texts: string[] = [];
  for (let i = 0; i < 4; i++) texts.push((await e.next('write')).text);
  assert.ok(texts.every((t, i) => !i || t.length > texts[i - 1]!.length));
  assert.equal(texts.at(-1), code);
  assert.match((await added).text, /Added screens\/steps\.ts/);

  // A window that comes later is told what was done, and how long ago.
  const late = await editor();
  const { moves } = await late.next('history');
  const last = moves.at(-1)!;
  assert.deepEqual([last.name, last.act, last.file, last.step, last.done], ['Agent', 'add', 'screens/steps.ts', [4, 4], true]);
  assert.ok(last.ago >= 0 && last.ago < 5000 && moves[0]!.ago >= last.ago);

  const typed = tool('add_screen', { id: 'typed', code });
  await e.next('write');
  store.change({ type: 'write', file: 'screens/typed.ts', text: `// mine\n${store.project.files['screens/typed.ts']}` }, 'test');
  while (!store.project.files['screens/typed.ts']!.includes('queue:clear')) await new Promise((r) => setTimeout(r, 50));
  await typed;
  assert.equal(store.project.files['screens/typed.ts'], `// mine\n${code}`);
  for (const id of ['steps', 'typed']) store.change({ type: 'delete', id }, 'test');
});

test('a picture is drawn with no help from a window, and the windows are told of it', { timeout: 15000 }, async () => {
  assert.match((await tool('see_screen', { id: 'nope' })).text, /No screen nope/);
  store.change({ type: 'write', file: 'shared.ts', text: starter().files['shared.ts']! }, 'test');
  const e = await editor();
  const { content } = await tool('see_screen', { id: 'queue', phone: true });
  const png = Buffer.from(content[0].data, 'base64');
  assert.deepEqual([content[0].mimeType, png.subarray(1, 4).toString(), png.readUInt32BE(16)], ['image/png', 'PNG', 558]);
  assert.match(content[1].text, /queue, as on a phone/);
  let taken = await e.next('agent');
  while (!taken.shot) taken = await e.next('agent');
  assert.deepEqual([taken.act, taken.file, taken.shot.phone, taken.shot.width], ['see', 'screens/queue.ts', true, 558]);
  const kept = await fetch(`http://${base}/shots/${PROJECT}/${taken.shot.id}`);
  assert.deepEqual([kept.headers.get('content-type'), Buffer.from(await kept.arrayBuffer())], ['image/png', png]);
  assert.equal((await fetch(`http://${base}/shots/${PROJECT}/999`)).status, 404);

  // Only the flow needs one, because a browser lays out its lines.
  e.send({ type: 'view', current: 'queue' });
  const flow = tool('see_screen', {});
  e.send({ type: 'shot', ask: (await e.next('shoot')).ask, shot: { png: PNG.toString('base64'), width: 1, height: 1, missed: 2 } });
  assert.match((await flow).content[1].text, /The flow[^]*2 pictures from the web/);
  const failed = tool('see_screen', { command: '/x' });
  const { ask, command } = await e.next('shoot');
  assert.equal(command, '/x');
  e.send({ type: 'shot', ask, why: 'No command /x.' });
  assert.match((await failed).text, /No command \/x/);
});

test('files changed by another program are followed, new ones included', { timeout: 5000 }, async () => {
  const stop = store.watch();
  try {
    const e = await editor();
    writeFileSync(path.join(dir, 'screens', 'help.ts'), '// new\n');
    let state = await e.next('state');
    assert.equal(state.project.files['screens/help.ts'], '// new\n');
    assert.equal(state.project.order.at(-1), 'help');
    writeFileSync(path.join(dir, 'screens', 'help.ts'), '// newer\n');
    assert.equal((await e.next('write')).text, '// newer\n');
    // Again after the server itself has saved the file, which replaces it.
    store.change({ type: 'write', file: 'screens/help.ts', text: '// ours\n' }, 'test');
    await e.next('write');
    await new Promise((r) => setTimeout(r, 150));
    writeFileSync(path.join(dir, 'screens', 'help.ts'), '// theirs\n');
    assert.equal((await e.next('write')).text, '// theirs\n');
  } finally {
    stop();
  }
});

test('the folder opens again as it was left', () => {
  store.change({ type: 'delete', id: 'help' }, 'test');
  assert.ok(!existsSync(path.join(dir, 'screens', 'help.ts')));
  assert.deepEqual(new Store(dir).project, store.project);
});

test('files that are there are never replaced by the example, and a broken list costs nothing', async () => {
  const own = mkdtempSync(path.join(tmpdir(), 'storyboard-own-'));
  try {
    mkdirSync(path.join(own, 'screens'));
    writeFileSync(path.join(own, 'flow.ts'), '// MY FLOW\n');
    writeFileSync(path.join(own, 'screens/queue.ts'), '// MY QUEUE\n');
    const mine = new Store(own);
    assert.equal(readFileSync(path.join(own, 'flow.ts'), 'utf8'), '// MY FLOW\n');
    assert.equal(readFileSync(path.join(own, 'screens/queue.ts'), 'utf8'), '// MY QUEUE\n');
    assert.deepEqual(mine.project.order, ['queue']);

    writeFileSync(path.join(own, 'screens/other.ts'), '// other\n');
    writeFileSync(path.join(own, 'storyboard.json'), '<<<<<<< HEAD\n{');
    mine.reload();
    assert.deepEqual(mine.project.order, ['queue', 'other']);
    assert.deepEqual(new Store(own).project.order, ['other', 'queue']);
    assert.ok(readdirSync(own).some((f) => f.startsWith('storyboard.broken-')));

    // A whole folder swapped, as git does.
    const stop = mine.watch();
    renameSync(path.join(own, 'screens'), path.join(own, 'away'));
    mkdirSync(path.join(own, 'screens'));
    writeFileSync(path.join(own, 'screens/queue.ts'), '// swapped\n');
    await new Promise((r) => setTimeout(r, 250));
    writeFileSync(path.join(own, 'screens/queue.ts'), '// after\n');
    await new Promise((r) => setTimeout(r, 250));
    stop();
    assert.equal(mine.project.files['screens/queue.ts'], '// after\n');
  } finally {
    rmSync(own, { recursive: true, force: true });
  }
});

test('a new emoji never takes the picture of a renamed one', () => {
  store.change({ type: 'emoji-rename', from: 'heart', to: 'old' }, 'test');
  store.addEmoji('heart', Buffer.concat([PNG, Buffer.from([1])]), 'test');
  assert.notEqual(store.project.emojis.old!.file, store.project.emojis.heart!.file);
  assert.deepEqual(readFileSync(path.join(dir, 'emojis', store.project.emojis.old!.file)), PNG);
});

test('projects are made, renamed, deleted and brought back, each in a folder of its own', { timeout: 10000 }, async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'storyboard-home-'));
  const old = path.join(home, '..', `${path.basename(home)}-workspace`);
  new Store(old);
  const all = new Projects(home, { elsewhere: [old] });
  const web = createServer((req, res) => void (all.handle(req, res) || res.writeHead(404).end()));
  web.on('upgrade', (req, socket, head) => void (all.upgrade(req, socket, head) || socket.destroy()));
  await new Promise<void>((done) => web.listen(0, '127.0.0.1', done));
  const at = `127.0.0.1:${(web.address() as AddressInfo).port}`;
  const ask = async (what: string, query: Record<string, string>, body?: string) => {
    const res = await fetch(`http://${at}/api/projects/${what}?${new URLSearchParams(query)}`, { method: 'POST', ...(body === undefined ? {} : { body }) });
    return { status: res.status, ...(await res.json()) };
  };
  const names = async () => (await (await fetch(`http://${at}/api/projects`)).json()).projects.map((p: any) => p.name).sort();
  const first = (project: string) =>
    new Promise<any>((resolve) => {
      const socket = new WebSocket(`ws://${at}/sync?project=${encodeURIComponent(project)}`);
      open.push(socket);
      socket.on('message', (raw) => resolve({ ...JSON.parse(String(raw)), socket }));
      socket.on('close', (code) => resolve({ code }));
    });
  try {
    assert.deepEqual(await names(), [path.basename(old)]);
    assert.equal((await ask('create', { name: '음악봇' })).name, '음악봇');
    assert.equal((await ask('create', { name: '빈 봇', from: 'blank' })).name, '빈 봇');
    assert.deepEqual([(await first('음악봇')).project.order.length, (await first('빈 봇')).project.order.length, (await first('없음')).code], [4, 0, 4404]);
    for (const [name, why] of [['음악봇', /이미 있어요/], ['../밖', /쓸 수 없어요/], ['.deleted', /점이나/], ['', /적어 주세요/], ['CON', /윈도우/]] as const) {
      const res = await ask('create', { name });
      assert.equal(res.status, 400);
      assert.match(res.message, why);
    }
    // A window of a renamed project is told where it went, and a change after that lands in the new folder.
    const { socket } = await first('음악봇');
    const moved = new Promise<any>((resolve) => socket.on('message', (raw: Buffer) => resolve(JSON.parse(String(raw)))));
    assert.equal((await ask('rename', { name: '음악봇', to: '노래봇' })).name, '노래봇');
    assert.deepEqual(await moved, { type: 'moved', to: '노래봇' });
    all.hub('노래봇')!.store.change({ type: 'write', file: 'shared.ts', text: '// new\n' }, 'test');
    assert.equal(readFileSync(path.join(home, '노래봇', 'shared.ts'), 'utf8'), '// new\n');
    assert.ok(!existsSync(path.join(home, '음악봇')));
    // The one from before there could be several moves in once it gets a name.
    await ask('rename', { name: path.basename(old), to: '옛날 봇' });
    assert.ok(existsSync(path.join(home, '옛날 봇', 'flow.ts')) && !existsSync(old));

    const { kept } = await ask('delete', { name: '노래봇' });
    assert.deepEqual(await names(), ['빈 봇', '옛날 봇']);
    assert.equal((await ask('restore', { name: `../${kept}` })).name, '노래봇');
    assert.equal(all.hub('노래봇')!.store.project.files['shared.ts'], '// new\n');

    // A file brings its emoji, and never lands on a project that is there.
    const { store: from } = all.hub('노래봇')!;
    from.addEmoji('heart', PNG, 'test');
    from.change({ type: 'emoji-id', name: 'heart', id: '123456789012345678' }, 'test');
    const file = exportProject(from.project, { heart: PNG.toString('base64') });
    assert.equal((await ask('receive', { name: '노래봇' }, file)).name, '노래봇 2');
    const got = all.hub('노래봇 2')!.store;
    assert.deepEqual([got.project.files, got.project.order, got.project.emojis.heart!.id], [from.project.files, from.project.order, '123456789012345678']);
    assert.deepEqual(readFileSync(got.emojiFile('heart')!.path), PNG);
    assert.match((await ask('receive', { name: 'x' }, 'nope')).message, /프로젝트 파일이 아니에요/);
    assert.deepEqual(await names(), ['노래봇', '노래봇 2', '빈 봇', '옛날 봇']);
    assert.equal((await fetch(`http://${at}/api/projects/delete?name=x`, { method: 'POST', headers: { origin: 'https://evil.example' } })).status, 403);
  } finally {
    all.stop();
    web.closeAllConnections();
    web.close();
    for (const d of [home, old]) rmSync(d, { recursive: true, force: true });
  }
});

test('an agent works on the project that is open, and has to say which when there are several', { timeout: 10000 }, async () => {
  const project = JSON.parse((await tool('get_project', { project: undefined })).text);
  assert.deepEqual([project.project, project.otherProjects], [PROJECT, []]);
  const wrong = await tool('read_file', { project: 'nope', file: 'flow.ts' });
  assert.ok(wrong.isError);
  assert.match(wrong.text, new RegExp(`No project nope. Projects: ${PROJECT}`));
});

test('a cursor has the name of the tool, whichever it is, when the agent gives none', { timeout: 10000 }, async () => {
  const e = await editor();
  const post = (body: object, agent: string) =>
    fetch(`http://${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': agent }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) }).then((r) => r.text());
  const as = async (agent: string, name?: string) => {
    await post({ method: 'tools/call', params: { name: 'read_file', arguments: { project: PROJECT, file: 'flow.ts', ...(name ? { agent: name } : {}) } } }, agent);
    return (await e.next('agent')).name;
  };
  assert.deepEqual([await as('claude-code/2.1.355 (cli)'), await as('opencode/latest/2.4.4/cli'), await as('codex_cli_rs/1.0'), await as('node')], ['Claude', 'OpenCode', 'Codex', 'Agent']);
  assert.equal(await as('codex_cli_rs/1.0', '디자이너'), '디자이너');
  // One whose requests say nothing is known by how it introduced itself.
  const hello = (name: string, title?: string) => ({ method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name, version: '1', ...(title ? { title } : {}) } } });
  await post(hello('gemini-cli-mcp-client'), 'undici');
  await post(hello('my-tool', '  My\nTool  '), 'Go-http-client/2.0');
  assert.deepEqual([await as('undici'), await as('Go-http-client/2.0')], ['Gemini', 'My Tool']);
});
