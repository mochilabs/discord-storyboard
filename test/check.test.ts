import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { measure, storyboard, type Board, type Rule } from '../src/index.ts';

const button = (custom_id: string, label = 'B') => ({ type: 2, style: 2, custom_id, label });
const row = (...components: object[]) => ({ type: 1, components }) as any;
const text = (content: string) => ({ type: 10, content });
const select = (custom_id: string, values: string[]) => ({ type: 3, custom_id, options: values.map((v) => ({ label: v, value: v })) });

/** A board with nothing wrong. Each case below breaks one thing in a copy of it. */
const good = (): Board => ({
  screens: {
    queue: { message: [text('queue'), row(button('queue:clear')), row(select('queue:pick', ['1', '2']))] },
    move: { modal: { title: 'Move', components: [{ type: 18, label: 'Position', component: { type: 4, custom_id: 'n', style: 1 } }] } },
  },
  flows: [
    {
      title: 'Queue',
      start: '/queue',
      links: [
        { from: '/queue', to: 'queue', main: true },
        { from: 'queue', press: 'queue:clear', to: 'queue' },
        { from: 'queue', press: /^queue:pick/, option: '2', to: 'move' },
        { from: 'move', submit: true, to: 'queue' },
      ],
    },
  ],
});

const message = (board: Board) => board.screens.queue!.message as any[];
const firstButton = (board: Board) => message(board)[1].components[0];
const links = (board: Board) => board.flows![0]!.links;

const broken: Array<[string, Rule, 'error' | 'warning', (board: Board) => void]> = [
  ['a screen with nothing to draw', 'invalid-screen', 'error', (b) => (b.screens.queue = {})],
  ['a component type Discord does not have', 'unknown-type', 'error', (b) => message(b).push({ type: 99 })],
  ['a link to a screen that does not exist', 'unknown-screen', 'error', (b) => links(b).push({ from: 'queue', press: 'queue:clear', to: 'gone' })],
  ['a custom_id that is not on the screen', 'unknown-id', 'error', (b) => links(b).push({ from: 'queue', press: 'queue:shuffle', to: 'queue' })],
  ['an option the menu does not have', 'unknown-option', 'error', (b) => links(b).push({ from: 'queue', press: 'queue:pick', option: '9', to: 'queue' })],
  ['submitting something that is not a modal', 'no-submit', 'error', (b) => links(b).push({ from: 'queue', submit: true, to: 'queue' })],
  ['a button with no link', 'unlinked', 'warning', (b) => message(b).push(row(button('queue:shuffle')))],
  ['a screen nothing leads to', 'unreachable', 'warning', (b) => (b.screens.lost = { message: [text('lost')] })],
  ['the same custom_id twice', 'duplicate-id', 'error', (b) => message(b).push(row(button('queue:clear')))],
  ['a button outside a row', 'placement', 'error', (b) => message(b).push({ ...button('loose'), disabled: true })],
  ['a button without a style', 'button', 'error', (b) => delete (firstButton(b) as any).style],
  ['a button without a label or emoji', 'button', 'error', (b) => delete (firstButton(b) as any).label],
  ['more answers than options', 'value', 'error', (b) => (message(b)[2].components[0].max_values = 3)],
  ['a smallest number above the largest', 'value', 'error', (b) => Object.assign(message(b)[2].components[0], { min_values: 2, max_values: 1 })],
  ['two options with one value', 'value', 'error', (b) => (message(b)[2] = row(select('queue:pick', ['1', '2', '2'])))],
  ['a link that is not an address', 'value', 'error', (b) => message(b).push(row({ type: 2, style: 5, label: 'L', url: 'example.com' }))],
  ['an empty text', 'length', 'error', (b) => message(b).push(text(''))],
  ['a disabled part in a modal', 'value', 'error', (b) => ((b.screens.move!.modal as any).components[0].component.disabled = true)],
  ['41 components', 'components', 'error', (b) => message(b).push(...Array.from({ length: 36 }, () => text('.')))],
  ['six buttons in a row', 'row', 'error', (b) => (message(b)[1] = row(button('queue:clear'), ...[1, 2, 3, 4, 5].map((i) => ({ ...button(`x${i}`), disabled: true }))))],
  ['26 options', 'count', 'error', (b) => (message(b)[2] = row(select('queue:pick', Array.from({ length: 26 }, (_, i) => String(i)))))],
  ['4001 characters', 'text-length', 'error', (b) => message(b).push(text('a'.repeat(3000)), text('b'.repeat(997)))],
  ['an 81 character label', 'length', 'error', (b) => (message(b)[1] = row(button('queue:clear', 'x'.repeat(81))))],
  [
    '21 screens on one board',
    'crowded',
    'warning',
    (b) => {
      for (let i = 0; i < 19; i++) {
        b.screens[`s${i}`] = { message: [text(String(i))] };
        links(b).push({ from: 'queue', when: `case ${i}`, to: `s${i}` });
      }
    },
  ],
];

test('a sound board has no problems', () => {
  assert.deepEqual(storyboard(good()).check(), []);
});

for (const [name, rule, level, breakIt] of broken)
  test(`finds ${name}`, () => {
    const board = good();
    breakIt(board);
    const problems = storyboard(board).check();
    assert.deepEqual([...new Set(problems.map((p) => `${p.level} ${p.rule}`))], [`${level} ${rule}`], JSON.stringify(problems, null, 1));
  });

const container = (...components: object[]) => ({ type: 17, components });
const loose = { type: 2, style: 5, url: 'https://x.y', label: 'L' };
const thumb = { type: 11, media: { url: 'https://x.y/a.png' } };
const input = { type: 4, custom_id: 'i', style: 1 };

const misplaced: Array<[string, object]> = [
  ['a button at the top of a message', loose],
  ['a thumbnail on its own', thumb],
  ['a container inside a container', container(container())],
  ['a text input in a message', row(input)],
  ['a label in a message', { type: 18, label: 'l', component: { type: 23, custom_id: 'c' } }],
  ['text in a row', row(text('x'))],
  ['a button as section text', { type: 9, components: [loose], accessory: thumb }],
  ['text beside a section', { type: 9, components: [text('x')], accessory: text('y') }],
  ['a section without an accessory', { type: 9, components: [text('x')] }],
  ['a container inside a collapsible', { type: 24, items: [{ label: 'l', components: [container()] }] }],
  ['a button straight inside a menu', { type: 9, components: [text('x')], accessory: { type: 25, groups: [{ components: [loose] }] } }],
];

for (const [name, part] of misplaced)
  test(`finds ${name}`, () => {
    const problems = storyboard({ screens: { a: { message: [part as any] } } }).check();
    assert.deepEqual([...new Set(problems.map((p) => p.rule))], ['placement'], JSON.stringify(problems, null, 1));
  });

test('finds what cannot go in a modal', () => {
  const rules = (...components: any[]) => storyboard({ screens: { a: { modal: { title: 'T', components } } } }).check().map((p) => p.rule);
  assert.deepEqual(rules(input), ['placement']);
  assert.deepEqual(rules(container()), ['placement']);
  assert.deepEqual(rules({ type: 18, label: 'l', component: text('x') }), ['placement']);
  assert.deepEqual(rules({ type: 18, label: 'l' }), ['placement']);
  // The older row around a text input is still accepted.
  assert.deepEqual(rules(row(input), text('x')), []);
});

test('the sample sheet puts every part somewhere it is allowed', () => {
  const board = JSON.parse(readFileSync(new URL('../examples/preview.json', import.meta.url), 'utf8'));
  assert.deepEqual(storyboard({ screens: board.screens }).check(), []);
});

test('a problem names its component and field, and usage is counted', () => {
  const board = good();
  const bad = firstButton(board);
  bad.label = 'x'.repeat(81);
  const [problem] = storyboard({ ...board, lang: 'ko' }).check();
  assert.equal(problem!.component!.custom_id, 'queue:clear');
  assert.equal(problem!.field, 'label');
  assert.equal(problem!.message, '버튼 글자: 81자예요. 80자까지 쓸 수 있어요.');
  assert.deepEqual(measure(message(board)), { components: 5, characters: 5 });
});

test('a custom_id can be matched by text, pattern or function', () => {
  for (const press of ['queue:clear', /clear$/g, { pattern: '^queue:cl' }, (id: string) => id.endsWith('clear')]) {
    const board = good();
    links(board)[1]!.press = press;
    assert.deepEqual(storyboard(board).check(), [], String(press));
  }
});

test('screens without flows are a preview, so links are not asked for', () => {
  assert.deepEqual(storyboard({ screens: good().screens }).check(), []);
});

test('messages follow lang', () => {
  const board = good();
  links(board).push({ from: 'queue', press: 'nope', to: 'queue' });
  assert.match(storyboard({ ...board, lang: 'ko' }).check()[0]!.message, /버튼이나 메뉴가 없어요/);
});
