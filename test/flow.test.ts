import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { storyboard, type Board } from '../src/index.ts';

const example = (): Board => {
  const board = JSON.parse(readFileSync(new URL('../examples/queue.json', import.meta.url), 'utf8'));
  return { ...board.options, title: board.title, screens: board.screens, flows: board.flows };
};

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const edges = (html: string) => JSON.parse(unescape(html.match(/data-edges="([^"]*)"/)![1]!)) as any[];
const column = (html: string, id: string) => Number(html.match(new RegExp(`data-node="${id}"[^>]*data-col="(\\d+)"`))![1]);

test('the example has no problems', () => {
  assert.deepEqual(storyboard(example()).check(), []);
});

test('the common path goes one column at a time', () => {
  const html = storyboard(example()).html();
  assert.deepEqual(['/대기열', 'queue', 'picked', 'move'].map((id) => column(html, id)), [0, 1, 2, 3]);
});

test('lines start at the button, menu or submit button that leads there', () => {
  const drawn = edges(storyboard(example()).html());
  const line = (from: string, to: string) => drawn.find((e) => e.from === from && e.to === to);
  assert.deepEqual([line('queue', 'picked').kind, line('queue', 'picked').key, line('queue', 'picked').n], ['id', 'queue:pick', 2]);
  assert.equal(line('picked', 'move').label, '번호 직접 쓰기');
  // A command and a situation have no button, so the line starts at a note under the node.
  assert.equal(line('/대기열', 'queue').kind, 'chip');
  assert.equal(line('/대기열', 'empty').kind, 'chip');
  // Going back is written under the screen instead of drawn across the board.
  assert.equal(line('move', 'queue'), undefined);
});

test('the condition of a press is written under the screen, next to its line', () => {
  const board = example();
  board.flows![0]!.links.find((l) => l.from === 'queue' && l.to === 'picked')!.when = '곡이 있을 때';
  assert.match(storyboard(board).html(), /\(곡이 있을 때\) <span>→ /);
});

test('one link over several buttons names each one that is switched on', () => {
  const button = (custom_id: string, label: string, disabled = false) => ({ type: 2, style: 2, custom_id, label, disabled });
  const html = storyboard({
    screens: { a: { message: [{ type: 1, components: [button('v:down', 'down'), button('v:up', 'up'), button('v:off', 'off', true)] }] } },
    flows: [{ start: '/x', links: [{ from: '/x', to: 'a' }, { from: 'a', to: 'a', press: /^v:/ }] }],
  }).html();
  assert.match(html, /\[down\], \[up\]<\/span>/);
});

test('a screen is drawn by one flow and only mentioned by the others', () => {
  const board = example();
  board.screens.empty!.home = 'elsewhere';
  const html = storyboard(board).html();
  assert.doesNotMatch(html, /data-node="empty"/);
  assert.match(html, /<small>elsewhere<\/small> 빈 대기열/);
});

test('a screen in no flow is still shown, with the problems listed above', () => {
  const board = example();
  board.screens.lost = { title: 'Lost', message: [{ type: 10, content: 'lost' }] };
  const html = storyboard(board).html();
  assert.match(html, /class="loose"/);
  assert.match(html, /class="problems"/);
  assert.match(html, />lost</);
});

test('a screen with a home nobody draws and nothing mentions is not lost', () => {
  const board = example();
  board.screens.typo = { home: 'no such flow', message: [{ type: 10, content: 'still here' }] };
  assert.match(storyboard(board).html(), />still here</);
});

test('without links the output is a sheet of screens', () => {
  const html = storyboard({ screens: example().screens }).html();
  assert.match(html, /class="dsb-sheet"/);
  assert.doesNotMatch(html, /data-edges/);
});
