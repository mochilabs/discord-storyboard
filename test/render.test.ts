import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { previewHtml, renderScreen, walk } from '../src/index.ts';

const board = JSON.parse(readFileSync(new URL('../examples/preview.json', import.meta.url), 'utf8'));
const html = previewHtml(board.screens, board.options);
const text = (content: string, options = {}) => renderScreen({ message: [{ type: 10, content }] }, options);

/** https://docs.discord.com/developers/components/reference */
const DOCUMENTED = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, 18, 19, 21, 22, 23, 24, 25, 26, 28];

test('the sample sheet holds every documented component type and draws all of them', () => {
  const seen = new Set<number>();
  for (const screen of Object.values<any>(board.screens)) {
    const message = screen.message;
    const roots = screen.modal?.components ?? (Array.isArray(message) ? message : message.components);
    for (const { component } of walk(roots)) seen.add(component.type);
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), DOCUMENTED);
  assert.doesNotMatch(html, /class="unsupported"/);
});

test('every custom_id stays on the page for flow lines to start from', () => {
  for (const id of ['p:queue', 'queue:pick', 's:channel', 'm:remove', 'm:in', 'modal:inputs', 'prize', 'color'])
    assert.ok(html.includes(`data-id="${id}"`), id);
});

test('mark names each component it is given, and nothing by default', () => {
  const message = [{ type: 1, components: [{ type: 2, style: 1, label: 'A', custom_id: 'a' }] }];
  const marked = renderScreen({ message }, { mark: (c) => (c.type === 2 ? '<1>' : undefined) });
  assert.match(marked, /<span data-at="&lt;1&gt;" class="btn/);
  assert.equal(marked.match(/data-at/g)!.length, 1);
  assert.doesNotMatch(renderScreen({ message }), /data-at/);
  const modal = { title: 'T', components: [{ type: 18, label: 'L', component: { type: 4, custom_id: 'i', style: 1 } }] };
  const all = renderScreen({ modal }, { mark: (c) => c.type ?? 'modal' });
  assert.deepEqual([...all.matchAll(/data-at="(\w+)"/g)].map((m) => m[1]), ['modal', '18', '4']);
});

test('a screen that cannot be drawn says why, and the rest are still drawn', () => {
  const page = previewHtml({ bad: {}, good: { message: [{ type: 10, content: 'here' }] } });
  assert.match(page, /class="broken">A screen needs a message or a modal/);
  assert.match(page, /here/);
});

test('builders with toJSON work like plain JSON', () => {
  const builder = { toJSON: () => ({ type: 17, components: [{ type: 10, content: '**hi**' }] }) };
  assert.match(renderScreen({ message: [builder] }), /<b>hi<\/b>/);
  assert.match(renderScreen({ message: { components: [builder] } }), /<b>hi<\/b>/);
  assert.match(renderScreen({ modal: { toJSON: () => ({ title: 'T', components: [] }) } }), /<b>T<\/b>/);
});

test('text from the bot cannot add markup or attributes', () => {
  const out = renderScreen({
    message: [
      { type: 10, content: '<img src=x onerror=alert(1)> [a](https://x.y/"onmouseover=1)' },
      { type: 1, components: [{ type: 2, style: 2, custom_id: '"><script>', label: '<script>' }] },
      { type: 12, items: [{ media: { url: 'javascript:alert(1)' }, description: '"><svg>' }] },
    ],
  });
  assert.doesNotMatch(out, /<script|<img src=x|src="javascript|"onmouseover|<svg>/);
});

test('markdown', () => {
  assert.match(text('a **b** *c* __d__ ~~e~~ ||f||'), /<b>b<\/b> <em>c<\/em> <u>d<\/u> <s>e<\/s> <span class="spoiler">f<\/span>/);
  assert.match(text('`**not bold**` snake_case_name \\*kept\\*'), /<code>\*\*not bold\*\*<\/code> snake_case_name \*kept\*/);
  assert.match(text('## T\n-# s'), /class="h2">T<\/div><div class="subtext">s</);
  assert.match(text('> a\n> b'), /<blockquote><div>a<\/div><div>b<\/div><\/blockquote>/);
  assert.match(text('```js\n<x>\n```'), /<pre>&lt;x&gt;<\/pre>/);
});

test('mentions, timestamps and custom emoji', () => {
  const names = { users: { '1': 'Mina' } };
  assert.match(text('<@1> <@!2>', { names }), /@Mina<\/span> <span class="mention">@user/);
  assert.match(text('<t:0:D>', { timeZone: 'UTC' }), /January 1, 1970/);
  assert.match(text('<t:3600:R>', { now: 0 }), /in 1 hour/);
  assert.match(text('<:ok:12>'), /cdn\.discordapp\.com\/emojis\/12\.png/);
  assert.match(text('<a:ok:12>'), /emojis\/12\.gif/);
  assert.match(text('<:ok:12>', { emoji: { ok: 'ok.png' } }), /src="ok\.png"/);
});

test('words the preview adds follow lang', () => {
  const screen = { message: { flags: 64, components: [{ type: 1, components: [{ type: 5, custom_id: 'u' }] }] } };
  assert.match(renderScreen(screen), /Make a selection.*Only you can see this/s);
  assert.match(renderScreen(screen, { lang: 'ko' }), /선택하기.*나만 볼 수 있어요/s);
});

test('a type the renderer does not know is shown, not dropped', () => {
  assert.match(renderScreen({ message: [{ type: 99 }] }), /class="unsupported"/);
});

test('numbers with two digits get the room they need, and the ones above line up', () => {
  assert.equal(text('9. a\n10. b').match(/class="li d0 wide"/g)?.length, 2);
  assert.doesNotMatch(text('1. a\n2. b\n- c'), /wide/);
});
