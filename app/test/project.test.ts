import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, badId, badProjectName, exportProject, findRefs, freeProjectName, merge, readImport, renameRefs, type Project } from '../src/engine/project.ts';
import { starter } from '../src/engine/starter.ts';

const refs = (p: Project, id: string) => Object.values(p.files).flatMap((s) => findRefs(s).refs).filter((r) => r.id === id).length;

test('renaming a screen moves its file and every link to it, and nothing else', () => {
  const p = starter();
  const { project, links, unsure } = apply(p, { type: 'rename', from: 'add', to: 'addSong' });
  assert.deepEqual(project.order, ['queue', 'picked', 'addSong', 'empty']);
  assert.ok(project.files['screens/addSong.ts'] && !project.files['screens/add.ts']);
  assert.equal(links, 1);
  assert.equal(unsure, 0);
  // The custom_id is the same word and stays.
  assert.match(project.files['screens/addSong.ts']!, /setCustomId\('add'\)/);
  assert.equal(refs(project, 'add'), 0);
  const back = apply(project, { type: 'rename', from: 'addSong', to: 'add' }).project;
  assert.deepEqual(back, p);
});

test('a rename follows conditions, commands and files that do not parse', () => {
  assert.equal(renameRefs("b.to(ok ? 'a' : 'b')", 'a', 'z').source, "b.to(ok ? 'z' : 'b')");
  assert.equal(renameRefs("command('/a', 'a')", 'a', 'z').source, "command('/a', 'z')");
  assert.equal(renameRefs("b.to('a').x( ; command('/a', \"a\")", 'a', 'z').source, "b.to('z').x( ; command('/a', \"z\")");
  assert.deepEqual(renameRefs("const f = (to) => b.to(to); f('a')", 'a', 'z'), { source: "const f = (to) => b.to(to); f('a')", count: 0, unsure: 1 });
});

test('IDs that cannot be files, or that clash without their case, are refused', () => {
  const p = starter();
  assert.match(badId(p, 'Queue')!, /이미 있어요/);
  assert.equal(badId(p, 'Queue', 'queue'), undefined);
  for (const id of ['', '1a', 'a/b', '../x', 'a b', 'a'.repeat(41)]) assert.ok(badId(p, id), id);
  assert.equal(badId(p, '대기열'), undefined);
  assert.equal(renameRefs("b.to('대기열').x( ;", '대기열', 'q').source, "b.to('q').x( ;");
});

test('a deleted screen comes back where it was with everything pointing at it', () => {
  const p = starter();
  const gone = apply(p, { type: 'delete', id: 'picked' });
  assert.equal(gone.links, 1);
  assert.equal(gone.project.files['screens/queue.ts'], p.files['screens/queue.ts']);
  const back = apply(gone.project, { type: 'restore', id: 'picked' }).project;
  assert.deepEqual(back, p);
  const taken = apply(gone.project, { type: 'add', id: 'picked', text: '' }).project;
  assert.throws(() => apply(taken, { type: 'restore', id: 'picked' }), /이미 있어요/);
  assert.ok(apply(taken, { type: 'restore', id: 'picked', as: 'picked2' }).project.files['screens/picked2.ts']);
});

test('reordering keeps screens the sender did not know about', () => {
  assert.deepEqual(apply(starter(), { type: 'order', order: ['empty', 'queue', 'nope', 'empty'] }).project.order, ['empty', 'queue', 'picked', 'add']);
});

test('an export comes back the same, and a bad file changes nothing', () => {
  const p = starter();
  assert.deepEqual(readImport(exportProject(p)), p);
  const data = JSON.parse(exportProject(p));
  const bad = (change: (d: any) => void) => {
    const copy = structuredClone(data);
    change(copy);
    return () => readImport(JSON.stringify(copy));
  };
  assert.throws(() => readImport('{'), /프로젝트 파일이 아니에요/);
  assert.throws(bad((d) => (d.format = 'x')), /내보낸 파일이 아니/);
  assert.throws(bad((d) => (d.v = 2)), /새로운 버전/);
  assert.throws(bad((d) => d.order.push('../../etc')), /이름은 글자로/);
  assert.throws(bad((d) => d.order.push('ghost')), /ghost\.ts 내용이 없어요/);
  assert.throws(bad((d) => (d.files['../x.ts'] = '')), /목록에 없는/);
  assert.throws(bad((d) => d.order.push('QUEUE')), /이미 있어요/);
});

test('changes to different lines of one file are both kept', () => {
  assert.equal(merge('a\nb\nc\nd\ne', 'A\nb\nc\nd\nE', 'a\nb\nC\nd\ne'), 'A\nb\nC\nd\nE');
  assert.equal(merge('a\nb\nc', 'a\nb\nnew\nc', 'a!\nb\nc'), 'a!\nb\nnew\nc');
  assert.equal(merge('a\nb\nc', 'a\nc', 'a\nb\nc\nd'), 'a\nc\nd');
  assert.equal(merge('a\nb', 'a\nx', 'a\ny'), undefined);
  assert.equal(merge('a\nb', 'a\n1\nb', 'a\n2\nb'), undefined);
  assert.equal(merge('a\nb\nc\nd', 'a\nx\nc\nd', 'a\nx\nc\nd!'), 'a\nx\nc\nd!');
  assert.equal(merge('a', 'a', 'b'), 'b');
  assert.equal(merge('a', 'b', 'a'), 'b');
});

test('an older copy of a deleted screen can be chosen', () => {
  const trash = [
    { id: 'zz', text: 'old', index: 0, at: 1 },
    { id: 'zz', text: 'new', index: 0, at: 2 },
  ];
  const two = { ...starter(), trash };
  assert.equal(apply(two, { type: 'restore', id: 'zz', at: 1 }).project.files['screens/zz.ts'], 'old');
  assert.equal(apply(two, { type: 'restore', id: 'zz' }).project.files['screens/zz.ts'], 'new');
});

test('a project file finds a free name, whatever it is called', () => {
  assert.equal(freeProjectName('음악봇', []), '음악봇');
  assert.equal(freeProjectName('음악봇', ['음악봇', '음악봇 2']), '음악봇 3');
  for (const odd of ['', '../..', 'a/b:c', '.hidden', 'x'.repeat(90), 'CON', 'end. ']) assert.equal(badProjectName(freeProjectName(odd, []), []), undefined, odd);
});
