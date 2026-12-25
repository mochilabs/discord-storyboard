import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storyboard } from '../../src/index.ts';
import { handleOf, insert, locate, move, remove, shape, targetFor, targetForNew, typeOfKind, type Change, type Kind, type Part, type Target, type World } from '../src/engine/change.ts';
import { botCode } from '../src/engine/botcode.ts';
import { customEmoji, readFields, writeField } from '../src/engine/inspect.ts';
import { fileOf, idOf } from '../src/engine/names.ts';
import { run, type ScreenResult } from '../src/engine/run.ts';
import { starter } from '../src/engine/starter.ts';
import { worldOf } from '../src/engine/world.ts';

const HEAD = `import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SectionBuilder, TextDisplayBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
`;
const btn = (id: string) => `new ButtonBuilder().setCustomId('${id}').setLabel('${id}').setStyle(ButtonStyle.Primary).to('s')`;

type Files = Record<string, string>;
const results = (files: Files): Record<string, ScreenResult> => {
  const screens: Record<string, ScreenResult> = {};
  for (const [file, source] of Object.entries(files)) {
    const id = idOf(file);
    if (!id) continue;
    const outcome = run(file, source, files['shared.ts'] ?? '');
    if ('error' in outcome) assert.fail(`${file}: ${JSON.stringify(outcome.error)}\n${source}`);
    if ('screen' in outcome) screens[id] = outcome.screen;
  }
  return screens;
};
const world = (files: Files): World => worldOf(files, results(files));
const one = (body: string, head = HEAD): Files => ({ [fileOf('s')]: `${head}\nexport default screen('S', ${body});\n` });

/** The unit of the component with this custom_id or content. */
function at(w: World, what: string): string {
  let hit: string | undefined;
  const look = (p: Part) => {
    if (p.custom_id === what || p.content === what) hit = p.__at;
    for (const c of [...(p.components ?? []), p.accessory, p.component]) if (c) look(c);
  };
  Object.values(w.trees).forEach(look);
  assert.ok(hit, `no component ${what}`);
  return hit;
}
const rowOf = (w: World, what: string) => locate(w.trees, at(w, what)).parent!.__at!;

/** Runs the changed code and checks that it builds exactly what the change said it would. */
function check(files: Files, change: Change): Files {
  const next = { ...files, ...change.files };
  assert.equal(shape(world(next).trees), change.want, Object.values(change.files).join('\n'));
  return next;
}
const body = (files: Files) => files[fileOf('s')]!.slice(files[fileOf('s')]!.indexOf('export default'));

const queue = () =>
  one(`new ContainerBuilder()
  .setAccentColor(1)
  .addTextDisplayComponents(new TextDisplayBuilder().setContent('title'), new TextDisplayBuilder().setContent('second'))
  .addActionRowComponents((row) => row.addComponents(
    ${btn('a')}, // first
    ${btn('b')},
    ${btn('c')},
  ), (row) => row.addComponents(${btn('d')}))`);

test('a button changes places in its row, and comments stay where they were', () => {
  const files = queue();
  const w = world(files);
  const next = check(files, move(w, at(w, 'c'), { kind: 'beside', id: at(w, 'a'), after: false }));
  assert.match(body(next), /setCustomId\('c'\)[^\n]*,\n\s+new ButtonBuilder\(\)\.setCustomId\('a'\)[^\n]*, \/\/ first/);
  assert.equal(body(next).match(/first/g)!.length, 1);
});

test('the last button of a row takes the empty row with it', () => {
  const files = queue();
  const w = world(files);
  const next = check(files, move(w, at(w, 'd'), { kind: 'beside', id: at(w, 'a'), after: true }));
  assert.equal(body(next).match(/row\.addComponents/g)!.length, 1);
});

test('a button dropped on a text becomes the accessory of a section', () => {
  const files = queue();
  const w = world(files);
  const target = targetFor(w, at(w, 'b'), at(w, 'title'), 0.5, 0.5);
  assert.deepEqual(target, { kind: 'accessory', id: at(w, 'title') });
  const next = check(files, move(w, at(w, 'b'), target!));
  assert.match(body(next), /\.addSectionComponents\(\(section\) => section\s+\.addTextDisplayComponents\(new TextDisplayBuilder\(\)\.setContent\('title'\)\)\s+\.setButtonAccessory\(new ButtonBuilder\(\)\.setCustomId\('b'\)/);
  assert.match(body(next), /=> section\n    \.addTextDisplayComponents[^\n]*\n    \.setButtonAccessory/);
  // And back out again: the section turns back into a plain text.
  const w2 = world(next);
  const back = check(next, move(w2, at(w2, 'b'), { kind: 'beside', id: at(w2, 'a'), after: true }));
  assert.doesNotMatch(body(back), /Section(Components|Builder\()/);
  assert.equal(shape(world(back).trees), shape(w.trees));
});

test('a text in the middle of a call is split out for its section', () => {
  const files = one(`new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('1'), (t) => t.setContent('2'), (t) => t.setContent('3')).addActionRowComponents((row) => row.addComponents(${btn('a')}, ${btn('b')}))`);
  const w = world(files);
  check(files, move(w, at(w, 'a'), { kind: 'accessory', id: at(w, '2') }));
});

test('a second accessory is refused, with the reason', () => {
  const files = one(`new ContainerBuilder().addSectionComponents((s) => s.addTextDisplayComponents((t) => t.setContent('x')).setButtonAccessory((b) => b.setCustomId('q').setLabel('q').setStyle(1))).addActionRowComponents((row) => row.addComponents(${btn('a')}))`);
  const w = world(files);
  const target = targetFor(w, at(w, 'a'), at(w, 'x'), 0.5, 0.5)!;
  assert.throws(() => move(w, at(w, 'a'), target), /이미 다른 부품/);
  // A callback becomes a builder when it moves somewhere that takes only builders.
  const next = check(files, move(w, at(w, 'q'), { kind: 'beside', id: at(w, 'a'), after: true }));
  assert.match(body(next), /new ButtonBuilder\(\)\.setCustomId\('q'\)/);
});

test('a button dropped on the edge of a text gets a row of its own', () => {
  const files = queue();
  const w = world(files);
  const target = targetFor(w, at(w, 'a'), at(w, 'second'), 0.5, 0.95);
  assert.deepEqual(target, { kind: 'row', id: at(w, 'second'), after: true });
  check(files, move(w, at(w, 'a'), target!));
});

test('rows and texts move up and down', () => {
  const files = queue();
  const w = world(files);
  check(files, move(w, rowOf(w, 'd'), { kind: 'beside', id: at(w, 'title'), after: false }));
  check(files, move(w, at(w, 'title'), { kind: 'beside', id: rowOf(w, 'a'), after: true }));
  const between = check(files, move(w, rowOf(w, 'a'), { kind: 'beside', id: at(w, 'title'), after: true }));
  assert.equal(body(between).match(/addTextDisplayComponents/g)!.length, 2);
});

test('code written as separate statements moves too', () => {
  const files = {
    [fileOf('s')]: `${HEAD}
const view = new ContainerBuilder();
view.addTextDisplayComponents((t) => t.setContent('one'));
view.addTextDisplayComponents((t) => t.setContent('two'));
view.addActionRowComponents((row) => row.addComponents(${btn('a')}));
export default screen('S', view);
`,
  };
  const w = world(files);
  const next = check(files, move(w, at(w, 'one'), { kind: 'beside', id: rowOf(w, 'a'), after: true }));
  assert.doesNotMatch(next[fileOf('s')]!, /^view;$/m);
  const w2 = world(files);
  check(files, move(w2, at(w2, 'a'), { kind: 'accessory', id: at(w2, 'two') }));
});

test('a message made of several parts keeps its list', () => {
  const files = one(`[new TextDisplayBuilder().setContent('x'), new ActionRowBuilder().addComponents(${btn('a')}, ${btn('b')})]`);
  const w = world(files);
  const next = check(files, move(w, at(w, 'a'), { kind: 'accessory', id: at(w, 'x') }));
  assert.match(body(next), /\[new SectionBuilder\(\)/);
  check(files, move(w, at(w, 'a'), { kind: 'row', id: at(w, 'x'), after: false }));
});

test('what one line draws many times cannot be moved', () => {
  const files = one(`new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('x')).addActionRowComponents(...[1, 2].map((n) => new ActionRowBuilder().addComponents(${btn('a').replace("'a'", '`a${n}`')}, ${btn('b').replace("'b'", '`b${n}`')})))`);
  const w = world(files);
  assert.throws(() => move(w, at(w, 'a1'), { kind: 'accessory', id: at(w, 'x') }), /여러 번 그리는/);
});

test('a button moves to another screen with the imports it needs, unless it uses something left behind', () => {
  const files = {
    [fileOf('s')]: `${HEAD}const name = 'n';\nexport default screen('S', new ContainerBuilder().addActionRowComponents((row) => row.addComponents(${btn('a')}, ${btn('b')}, new ButtonBuilder().setCustomId('c').setLabel(name).setStyle(1))));\n`,
    [fileOf('t')]: `import { ContainerBuilder } from 'discord.js';\nimport { screen } from 'discord-storyboard';\nexport default screen('T', new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('there')));\n`,
  };
  const w = world(files);
  const next = check(files, move(w, at(w, 'a'), { kind: 'accessory', id: at(w, 'there') }));
  assert.match(next[fileOf('t')]!, /import \{ ContainerBuilder, ButtonBuilder, ButtonStyle \} from 'discord\.js'/);
  assert.throws(() => move(w, at(w, 'c'), { kind: 'accessory', id: at(w, 'there') }), /name 값을/);
});

test('deleting takes the code out, but never the last part of a screen', () => {
  const files = queue();
  const w = world(files);
  check(files, remove(w, at(w, 'b')));
  check(files, remove(w, at(w, 'd')));
  const last = one(`new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('only'))`);
  const w2 = world(last);
  assert.throws(() => remove(w2, at(w2, 'only')), /하나는 있어야/);
});

test('every drop in the starter project either works exactly or says why not', () => {
  const files = starter().files;
  const w = world(files);
  const ids = [...w.units.keys()].filter((id) => {
    try {
      return locate(w.trees, id).parent;
    } catch {
      return false;
    }
  });
  let done = 0;
  for (const from of ids)
    for (const over of ids)
      for (const y of [0.1, 0.5, 0.9]) {
        const target: Target | undefined = from === over ? undefined : targetFor(w, from, over, 0.8, y);
        if (!target) continue;
        let change: Change;
        try {
          change = move(w, from, target);
        } catch (error) {
          assert.equal((error as Error).name, 'Refusal', String((error as Error).stack));
          continue;
        }
        check(files, change);
        done++;
      }
  assert.ok(done > 40, `${done} moves`);
});

test('properties are read from the code and written back to it', () => {
  const files = queue();
  const w = world(files);
  const fields = readFields(w, at(w, 'a'), 2)!;
  const field = (method: string) => fields.find((f) => f.method === method)!;
  assert.equal(field('setLabel').value, 'a');
  assert.equal(field('setStyle').value, 'Primary');
  assert.equal(field('to').value, 's');
  assert.equal(field('setDisabled').value, undefined);
  const write = (method: string, value: string | boolean | null) => writeField(w, at(w, 'a'), field(method), value).source;
  assert.match(write('setLabel', "it's"), /setLabel\('it\\'s'\)/);
  assert.match(write('setStyle', 'Danger'), /setCustomId\('a'\)\.setLabel\('a'\)\.setStyle\(ButtonStyle\.Danger\)/);
  assert.match(write('setDisabled', true), /\.to\('s'\)\.setDisabled\(true\)/);
  assert.doesNotMatch(write('to', null).split('\n').find((l) => l.includes("'a'"))!, /\.to\(/);
  const heart = writeField(w, at(w, 'a'), field('setEmoji'), ':heart').source;
  assert.match(heart, /\.setEmoji\(emoji\('heart'\)\)/);
  assert.match(heart, /import \{ screen, emoji \} from 'discord-storyboard'/);
  const link = writeField(w, at(w, 'a'), field('setStyle'), 'Link').source;
  assert.match(link, /setStyle\(ButtonStyle\.Link\)\.setURL/);
  results({ [fileOf('s')]: link });
});

test('a value worked out in code is shown, not overwritten', () => {
  const w = world(starter().files);
  const fields = readFields(w, at(w, 'queue:pick'), 3)!;
  assert.equal(fields.find((f) => f.method === 'setPlaceholder')!.value, '곡을 선택하세요');
  const text = Object.values(w.trees.queue!.components![0]!.components!)[0]!;
  assert.match(readFields(w, text.__at!, 10)![0]!.code!, /songs\.map/);
});

test('every new component goes in wherever it is allowed, and builds what it should', () => {
  const files = { ...starter().files, ...one(`[new TextDisplayBuilder().setContent('x'), new ActionRowBuilder().addComponents(${btn('a')})]`) };
  const w = world(files);
  const KINDS: Kind[] = [2, 3, 5, 6, 8, 9, 10, 12, 14, 24, 25, 'short', 'long', 'select', 'users', 'roles', 'channels', 'file', 'radio', 'checks', 'check', 'color'];
  const count: Record<string, number> = {};
  for (const type of KINDS)
    for (const over of w.units.keys())
      for (const y of [0.1, 0.5, 0.9]) {
        let target: Target | undefined;
        try {
          target = targetForNew(w, typeOfKind(type), over, 0.8, y);
        } catch {
          continue;
        }
        if (!target) continue;
        let change: Change;
        try {
          change = insert(w, type, target);
        } catch (error) {
          assert.equal((error as Error).name, 'Refusal', String((error as Error).stack));
          continue;
        }
        check(files, change);
        count[type] = (count[type] ?? 0) + 1;
      }
  for (const type of KINDS) assert.ok(count[type]! > 1, `${type}: ${count[type]}`);
  // And none of them breaks a limit of Discord by itself.
  for (const type of KINDS) {
    const field = typeof type === 'string';
    const place = [...w.units.values()].find((u) => u.file === `screens/${field ? 'add' : 'empty'}.ts` && u.call?.slot === 'stack')!.id;
    const target = targetForNew(w, typeOfKind(type), place, 0.5, 0.95)!;
    const { trees } = insert(w, type, target);
    const tree = trees[field ? 'add' : 'empty'] as any;
    assert.deepEqual(storyboard({ screens: { s: field ? { modal: tree } : { message: tree } } }).check(), [], String(type));
  }
  // A form takes fields, and a message does not.
  const field = [...w.units.values()].find((u) => u.file === 'screens/add.ts' && u.call?.slot === 'stack')!.id;
  assert.equal(targetForNew(w, 2, field, 0.5, 0.5), undefined);
  assert.equal(targetForNew(w, 14, field, 0.5, 0.5), undefined);
  assert.equal(targetForNew(w, 18, at(w, 'x'), 0.5, 0.5), undefined);
});

test('our check holds every limit the builders have', async () => {
  // A copy the editor has not touched, as a bot would have it.
  const builders = await import(`${import.meta.resolve('@discordjs/builders')}?untouched`);
  // The same code, once as the real builders judge it and once as the editor does.
  const long = (n: number) => `'${'x'.repeat(n)}'`;
  const button = (chain: string) => `new ContainerBuilder().addActionRowComponents((r) => r.addComponents(new d.ButtonBuilder().setCustomId('a').setLabel('a').setStyle(1)${chain}))`;
  const menu = (chain: string) => `new ContainerBuilder().addActionRowComponents((r) => r.addComponents(new d.StringSelectMenuBuilder().setCustomId('a').addOptions({ label: 'a', value: 'a' })${chain}))`;
  const form = (chain: string, label = "'l'") => `new d.ModalBuilder().setCustomId('m').setTitle('t').addLabelComponents((l) => l.setLabel(${label}).setTextInputComponent((i) => i.setCustomId('a').setStyle(1)${chain}))`;
  const cases = [
    button(`.setLabel(${long(81)})`),
    button(".setLabel('')"),
    button(`.setCustomId(${long(101)})`),
    button(".setCustomId('')"),
    `new ContainerBuilder().addActionRowComponents((r) => r.addComponents(new d.ButtonBuilder().setLabel('a').setStyle(5).setURL('nope')))`,
    `new ContainerBuilder().addActionRowComponents((r) => r.addComponents(new d.ButtonBuilder().setLabel('a').setStyle(5).setURL('https://x.y/' + ${long(512)})))`,
    menu(`.setPlaceholder(${long(151)})`),
    menu('.setMinValues(26)'),
    menu('.setMaxValues(26)'),
    menu(`.addOptions({ label: ${long(101)}, value: 'b' })`),
    menu(`.addOptions({ label: 'b', value: ${long(101)} })`),
    menu(`.addOptions({ label: 'b', value: 'b', description: ${long(101)} })`),
    menu(".addOptions(Array.from({ length: 25 }, (_, i) => ({ label: 'x', value: 'v' + i })))"),
    form(`.setPlaceholder(${long(101)})`),
    form(`.setValue(${long(4001)})`),
    form('.setMinLength(4001)'),
    form('.setMaxLength(4001)'),
    form('', long(46)),
    `new d.ModalBuilder().setCustomId('m').setTitle(${long(46)}).addTextDisplayComponents((t) => t.setContent('x'))`,
    `new ContainerBuilder().addTextDisplayComponents((t) => t.setContent(''))`,
    `new ContainerBuilder().addTextDisplayComponents((t) => t.setContent(${long(4001)}))`,
    `new ContainerBuilder().addSectionComponents((s) => s.addTextDisplayComponents((t) => t.setContent('x')).setThumbnailAccessory((t) => t.setURL('https://x.y/a.png').setDescription(${long(1025)})))`,
  ];
  const source = (body: string) => `import * as d from 'discord.js';\nimport { ContainerBuilder } from 'discord.js';\nimport { screen } from 'discord-storyboard';\nexport default screen('S', ${body});`;
  for (const body of cases) {
    let strict: unknown;
    try {
      new Function('d', 'ContainerBuilder', `return (${body}).toJSON()`)(builders, builders.ContainerBuilder);
    } catch (error) {
      strict = error;
    }
    // Missing values are let through on purpose, and are the check's to find.
    if (!/setLabel\(''\)|setCustomId\(''\)/.test(body)) assert.ok(strict, `the builders take ${body.slice(0, 200)}`);
    // Values taken from the builder as they are, so nothing here depends on its own checks.
    const loose = run(fileOf('s'), source(body), '');
    assert.ok('screen' in loose, `${body.slice(0, 200)}: ${JSON.stringify(loose).slice(0, 200)}`);
    const tree = loose.screen.tree as any;
    const problems = storyboard({ screens: { s: loose.screen.modal ? { modal: tree } : { message: tree } } }).check();
    assert.ok(problems.some((p) => p.level === 'error'), `not found: ${body.slice(0, 200)}`);
  }
});

test('a component that lacks something is drawn as far as it goes', () => {
  const lacking = ['new d.ButtonBuilder()', "new d.ButtonBuilder().setStyle(1)", 'new d.StringSelectMenuBuilder()'].map((b) => `new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('here')).addActionRowComponents((r) => r.addComponents(${b}))`);
  lacking.push("new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('here')).addSectionComponents((s) => s.addTextDisplayComponents((t) => t.setContent('x')))", "new d.ModalBuilder().addTextDisplayComponents((t) => t.setContent('here'))");
  for (const body of lacking) {
    const outcome = run(fileOf('s'), `import * as d from 'discord.js';\nimport { ContainerBuilder } from 'discord.js';\nimport { screen } from 'discord-storyboard';\nexport default screen('S', ${body});`, '');
    assert.ok('screen' in outcome, `${body}: ${JSON.stringify(outcome)}`);
    const tree = outcome.screen.tree as any;
    const board = storyboard({ screens: { s: outcome.screen.modal ? { modal: { title: '', ...tree } } : { message: tree } } });
    assert.ok(board.check().length, body);
    assert.match(board.html(), /here/);
  }
});

const file = (code: string): Files => ({ [fileOf('s')]: `import * as d from 'discord.js';\nimport { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, ModalBuilder, SectionBuilder, TextDisplayBuilder, TextInputBuilder } from 'discord.js';\nimport { screen } from 'discord-storyboard';\n${code}\n` });
const code = (files: Files) => files[fileOf('s')]!;

test('taking a part out of an if without braces leaves the next line alone', () => {
  const files = file(`const help: boolean = true;
const view = new ContainerBuilder();
view.addTextDisplayComponents((t) => t.setContent('title'));
if (help) view.addTextDisplayComponents((t) => t.setContent('tip'));
view.addActionRowComponents((row) => row.addComponents(${btn('a')}));
export default screen('S', view);`);
  const w = world(files);
  const next = check(files, remove(w, at(w, 'tip')));
  assert.match(code(next), /if \(help\) \{\}\nview\.addActionRow/);
});

test('a part takes its own comment with it, and no other', () => {
  const files = file(`export default screen('S', new ContainerBuilder().addActionRowComponents((row) => row.addComponents(
  // play and pause
  ${btn('a')},
  // stops and clears the queue
  ${btn('b')}, // careful
  // opens settings
  ${btn('c')},
)));`);
  const w = world(files);
  const without = (id: string) => code(check(files, remove(w, at(w, id))));
  assert.doesNotMatch(without('a'), /play and pause/);
  assert.match(without('a'), /stops and clears[^]*careful[^]*opens settings/);
  assert.doesNotMatch(without('b'), /stops|careful/);
  assert.match(without('b'), /play and pause[^]*opens settings/);
  assert.doesNotMatch(without('c'), /opens settings/);
  assert.match(without('c'), /careful/);
});

test('names that do not say enough are left to the code', () => {
  const spread = world(file(`const button = new ButtonBuilder();
button.setCustomId('a');
button.setLabel('Old').setStyle(ButtonStyle.Primary);
export default screen('S', new ContainerBuilder().addActionRowComponents((row) => row.addComponents(button)));`));
  assert.equal(readFields(spread, at(spread, 'a'), 2), null);

  const shadowed = world(file(`const rowOf = (button: ButtonBuilder) => new ActionRowBuilder<ButtonBuilder>().addComponents(button);
const button = ${btn('a')};
const other = ${btn('b')};
export default screen('S', new ContainerBuilder().addActionRowComponents(rowOf(other)).addSectionComponents((s) => s.addTextDisplayComponents((t) => t.setContent('x')).setButtonAccessory(button)));`));
  assert.equal(readFields(shadowed, at(shadowed, 'b'), 2), null);
  assert.equal(readFields(shadowed, at(shadowed, 'a'), 2)!.find((f) => f.method === 'setLabel')!.value, 'a');
});

test('the exported code of .to() after parentheses still runs', () => {
  const source = code(file(`const on: boolean = true;
const [play, pause] = [${btn('a')}, ${btn('b')}];
export default screen('S', new ContainerBuilder().addActionRowComponents((row) => row.addComponents((on ? pause : play).to('s'), (${btn('c')} as any).to('s'))));`));
  const out = botCode(fileOf('s'), source, {});
  assert.match(out, /addComponents\(\(on \? pause : play\), \(new ButtonBuilder/);
});

test('discord.js itself is what the editor runs: no less, and no more', () => {
  const build = (body: string) => run(fileOf('s'), code(file(`export default screen('S', ${body});`)), '');
  const row = (body: string) => `new ContainerBuilder().addActionRowComponents((row) => row.addComponents(${body}))`;
  const tree = (body: string) => {
    const outcome = build(body);
    assert.ok('screen' in outcome, `${body}: ${JSON.stringify(outcome)}`);
    return outcome.screen.tree.components![0]!;
  };
  assert.equal(tree('new ContainerBuilder().setAccentColor(d.Colors.Blurple).addTextDisplayComponents((t) => t.setContent("x"))').accent_color, 0x5865f2);
  assert.deepEqual(tree(row("new d.StringSelectMenuBuilder().setCustomId('m').addOptions({ label: 'a', value: 'a', emoji: '🎵' })")).components![0]!.components![0]!.options[0].emoji, { name: '🎵' });
  const made = tree(row("new ButtonBuilder({ customId: 'm', label: 'a', style: 1, emoji: '<:xx:123456789012345678>' })")).components![0]!.components![0]!;
  assert.deepEqual([made.custom_id, made.emoji.id], ['m', '123456789012345678']);
  // A bot stops here too.
  const strict = build("new ContainerBuilder().addSectionComponents((s) => s.addTextDisplayComponents((t) => t.setContent('x')).setButtonAccessory((b) => b.setCustomId('q').setLabel('q').setStyle(1).setEmoji('🎵')))");
  assert.ok('error' in strict && /이모지를 글자로/.test(strict.error.message) && strict.error.line);
  // So the panel writes it in a way that works.
  const files = file("export default screen('S', new ContainerBuilder().addSectionComponents((s) => s.addTextDisplayComponents((t) => t.setContent('x')).setButtonAccessory((b) => b.setCustomId('q').setLabel('q').setStyle(1))));");
  const w = world(files);
  const emoji = readFields(w, at(w, 'q'), 2)!.find((f) => f.method === 'setEmoji')!;
  const written = writeField(w, at(w, 'q'), emoji, '🎵').source;
  assert.match(written, /setButtonAccessory\(new ButtonBuilder\(\)\.setCustomId\('q'\)/);
  results({ [fileOf('s')]: written });
});

test('a screen written as a list can be rearranged like any other', () => {
  const files = file(`export default screen('S', [new TextDisplayBuilder().setContent('x'), new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('in')), new SectionBuilder().addTextDisplayComponents((t) => t.setContent('y')).setButtonAccessory(${btn('q')}), new ActionRowBuilder<ButtonBuilder>().addComponents(${btn('a')})]);`);
  const w = world(files);
  const container = locate(w.trees, at(w, 'in')).parent!.__at!;
  check(files, move(w, container, { kind: 'beside', id: at(w, 'x'), after: false }));
  check(files, move(w, at(w, 'q'), { kind: 'beside', id: at(w, 'a'), after: true }));
  check(files, remove(w, at(w, 'q')));
});

test('a text input is moved by its row', () => {
  const input = (id: string) => `new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('${id}').setLabel('l').setStyle(1))`;
  const files = file(`export default screen('S', new ModalBuilder().setCustomId('m').setTitle('t').addComponents(${input('i1')}, ${input('i2')}));`);
  const w = world(files);
  assert.equal(targetFor(w, at(w, 'i1'), at(w, 'i2'), 0.5, 0.9), undefined);
  const held = handleOf(w.trees, at(w, 'i1'));
  const target = targetFor(w, held, at(w, 'i2'), 0.5, 0.9)!;
  check(files, move(w, held, target));
});

test('a hole in the data is an error of that screen, in words', () => {
  for (const body of ['{ type: 17, components: [null] }', '{ type: 24, items: [null] }', "{ type: 12, items: [{ media: { url: 5 } }] }", "{ title: 'x', components: [null] }", '{ type: 3, options: [null] }']) {
    const outcome = run(fileOf('s'), code(file(`export default screen('S', ${body} as any);`)), '');
    assert.ok('error' in outcome, body);
    assert.ok(outcome.error.message.length < 200);
  }
});

test('an emoji name counts once it is whole and known', () => {
  assert.deepEqual([':', ':hea', ':heart', ':heart:', '🎵'].map((t) => customEmoji(t, ['heart'])), [undefined, undefined, 'heart', 'heart', undefined]);
});
