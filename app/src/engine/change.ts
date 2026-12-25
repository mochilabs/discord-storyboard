/** Changes made on the picture, turned into changes in the code. */
import { applyEdits, chainOf, importedIn, importNames, insertBeside, Refusal, removeArg, replaceArg, type Edit, type Scan, type Unit } from './source.ts';

/** A component as the running code built it. `__at` names the unit it was written as. */
export type Part = { type?: number; __at?: string; components?: Part[]; accessory?: Part; [field: string]: any };

export interface World {
  scans: Record<string, Scan>;
  units: Map<string, Unit>;
  trees: Record<string, Part>;
}

export type Target = { kind: 'beside' | 'row'; id: string; after: boolean } | { kind: 'accessory'; id: string };

export interface Change {
  files: Record<string, string>;
  /** The moved component as it will be built, to find it again. */
  moved?: string;
  /** What the screens must look like once the changed code has run. */
  want: string;
  /** The same as data, to check it against Discord's limits before anything is written. */
  trees: Record<string, Part>;
}

const STACK_METHOD: Record<number, string> = {
  1: 'addActionRowComponents',
  9: 'addSectionComponents',
  10: 'addTextDisplayComponents',
  12: 'addMediaGalleryComponents',
  13: 'addFileComponents',
  14: 'addSeparatorComponents',
  18: 'addLabelComponents',
  24: 'addCollapsibleComponents',
};
const ACCESSORY_METHOD: Record<number, string> = { 2: 'setButtonAccessory', 11: 'setThumbnailAccessory', 25: 'setOverflowMenuAccessory' };
export const BUILDERS: Record<number, string> = {
  1: 'ActionRowBuilder',
  2: 'ButtonBuilder',
  3: 'StringSelectMenuBuilder',
  4: 'TextInputBuilder',
  5: 'UserSelectMenuBuilder',
  6: 'RoleSelectMenuBuilder',
  7: 'MentionableSelectMenuBuilder',
  8: 'ChannelSelectMenuBuilder',
  9: 'SectionBuilder',
  10: 'TextDisplayBuilder',
  11: 'ThumbnailBuilder',
  12: 'MediaGalleryBuilder',
  13: 'FileBuilder',
  14: 'SeparatorBuilder',
  17: 'ContainerBuilder',
  18: 'LabelBuilder',
  24: 'CollapsibleBuilder',
  25: 'OverflowMenuBuilder',
};
const PRESSABLE = [2, 25];
const SELECTS = [3, 5, 6, 7, 8];

// ---- looking things up --------------------------------------------------------

export interface Spot {
  part: Part;
  parent?: Part;
  /** The list it is in; missing for an accessory, a label's field or a whole screen. */
  list?: Part[];
  screen: string;
}

function visit(part: Part, spot: Spot, each: (spot: Spot) => void): void {
  each(spot);
  const list = (parts: Part[] | undefined) => {
    for (const child of parts ?? []) visit(child, { part: child, parent: part, list: parts!, screen: spot.screen }, each);
  };
  list(part.components);
  if (part.accessory) visit(part.accessory, { part: part.accessory, parent: part, screen: spot.screen }, each);
  if (part.component) visit(part.component, { part: part.component, parent: part, screen: spot.screen }, each);
  for (const group of [...(part.items ?? []), ...(part.groups ?? [])]) if (group?.components) list(group.components);
}

/** The one place a unit shows up. Code that draws several components from one spot cannot be moved by its picture. */
export function locate(trees: Record<string, Part>, id: string): Spot {
  const spots: Spot[] = [];
  for (const [screen, tree] of Object.entries(trees)) visit(tree, { part: tree, screen }, (s) => s.part.__at === id && spots.push(s));
  if (!spots.length) throw new Refusal('이 부품이 코드 어디에서 왔는지 찾지 못했어요.');
  if (spots.length > 1) throw new Refusal('코드 한 곳에서 여러 번 그리는 부품이라 하나만 바꿀 수 없어요. 코드에서 고쳐 주세요.');
  return spots[0]!;
}

const canonical = (value: any): any => {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .filter((k) => k !== '__at' && value[k] !== undefined)
      .sort()
      .map((k) => [k, canonical(value[k])]),
  );
};
export const shape = (trees: Record<string, Part>): string => JSON.stringify(canonical(trees));

/** The unit that builds this component now, when only one does. */
export function find(trees: Record<string, Part>, built: string): string | undefined {
  const hits = new Set<string>();
  for (const [screen, tree] of Object.entries(trees)) visit(tree, { part: tree, screen }, ({ part }) => part.__at !== undefined && JSON.stringify(canonical(part)) === built && hits.add(part.__at));
  return hits.size === 1 ? [...hits][0] : undefined;
}

// ---- where a drop goes ----------------------------------------------------------

/** What dropping `fromId` at a point over `overId` would do. `x` and `y` run from 0 to 1 across the component under the pointer. */
export function targetFor(world: World, fromId: string, overId: string, x: number, y: number): Target | undefined {
  return aim(world, locate(world.trees, fromId), overId, x, y);
}
/** A part that fills its row, such as a text input, is moved by moving the row. */
export function handleOf(trees: Record<string, Part>, id: string): string {
  try {
    const spot = locate(trees, id);
    if (spot.part.type === 4 && spot.parent && [1, 18].includes(spot.parent.type!) && spot.parent.__at !== undefined) return spot.parent.__at;
  } catch {
    // Said when it is dropped.
  }
  return id;
}
/** The same for a component that is not in the code yet. */
export function targetForNew(world: World, type: number, overId: string, x: number, y: number): Target | undefined {
  return aim(world, { part: { type } }, overId, x, y);
}

const inModal = (spot: Spot): boolean => spot.parent !== undefined && spot.parent.type === undefined && 'title' in spot.parent;

function aim(world: World, from: { part: Part; parent?: Part; list?: Part[] }, overId: string, x: number, y: number): Target | undefined {
  const fresh = !from.list && from.part.__at === undefined;
  let over = locate(world.trees, overId);
  const type = from.part.type!;
  // The free room of a container belongs to the part at that end of it.
  if (over.part.type === 17 && type !== 17) {
    const end = y > 0.5 ? over.part.components?.at(-1) : over.part.components?.[0];
    if (end?.__at === undefined || end === from.part) return undefined;
    over = locate(world.trees, end.__at);
    y = y > 0.5 ? 1 : 0;
  }
  const small = PRESSABLE.includes(type) || SELECTS.includes(type);
  const up = (spot: Spot): Spot | undefined => (spot.parent?.__at === undefined ? undefined : locate(world.trees, spot.parent.__at));

  // An accessory stands for the section it sits in.
  if (over.parent?.type === 9 && !over.list) over = up(over) ?? over;

  if (type === 11 || PRESSABLE.includes(type)) {
    if (over.parent?.type === 1 && type !== 11) {
      if (over.part === from.part) return undefined;
      return PRESSABLE.includes(over.part.type!) ? { kind: 'beside', id: over.part.__at!, after: x > 0.5 } : besideRow(up(over), y);
    }
    if (over.part.type === 1 && type !== 11) {
      const last = over.part.components?.at(-1);
      if (last && PRESSABLE.includes(last.type!) && last.__at !== undefined) return last === from.part ? undefined : { kind: 'beside', id: last.__at, after: true };
      return besideRow(over, y);
    }
    const section = over.part.type === 9 ? over : over.parent?.type === 9 ? up(over) : undefined;
    const text = over.part.type === 10 ? over : section;
    if (text && (type === 11 || (y > 0.25 && y < 0.75))) {
      if (section && section.part.accessory === from.part) return undefined;
      return { kind: 'accessory', id: (section ?? over).part.__at! };
    }
    return type === 11 ? undefined : besideRow(section ?? over, y);
  }
  if (small) {
    while (over.parent && ![17, undefined].includes(over.parent.type)) {
      const above = up(over);
      if (!above) return undefined;
      over = above;
    }
    return besideRow(over, y);
  }
  if (fresh) {
    for (let at: Spot | undefined = over; at; at = up(at)) {
      if (!at.list || at.part.__at === undefined) continue;
      if (inModal(at)) return type === 18 || type === 10 ? { kind: 'beside', id: at.part.__at, after: y > 0.5 } : undefined;
      if (type !== 18 && (at.parent?.type === 17 || (at.parent && !('type' in at.parent) && at.part.type !== 17))) return { kind: 'beside', id: at.part.__at, after: y > 0.5 };
    }
    return undefined;
  }
  // A text input fills its row, so its row is what moves.
  if (type === 4) return undefined;
  // Everything else is stacked: next to something in the same kind of place.
  if (!from.list) return undefined;
  for (let at: Spot | undefined = over; at; at = up(at)) {
    if (at.part === from.part) return undefined;
    if (at.list && at.parent?.type === from.parent?.type) return at.part.__at === undefined ? undefined : { kind: 'beside', id: at.part.__at, after: y > 0.5 };
    if (at.list && at.parent?.type === 17 && from.parent?.type !== undefined && ![1, 18].includes(from.parent.type)) return { kind: 'beside', id: at.part.__at!, after: y > 0.5 };
  }
  return undefined;
}

function besideRow(over: Spot | undefined, y: number): Target | undefined {
  if (!over?.list || over.part.__at === undefined || over.parent?.type === 1 || over.parent?.type === 9 || inModal(over)) return undefined;
  return { kind: 'row', id: over.part.__at, after: y > 0.5 };
}

// ---- making the change ------------------------------------------------------------

class Draft {
  readonly world: World;
  readonly edits: Record<string, Edit[]> = {};
  constructor(world: World) {
    this.world = world;
  }
  unit(id: string | undefined): Unit {
    const unit = id === undefined ? undefined : this.world.units.get(id);
    if (!unit) throw new Refusal('이 부품은 코드에서 따로 만들어져서 여기서 바꿀 수 없어요.');
    return unit;
  }
  scan(unit: Unit): Scan {
    return this.world.scans[unit.file]!;
  }
  add(file: string, edits: Edit[]): void {
    (this.edits[file] ??= []).push(...edits);
  }
  /** Imports are asked for by several steps, and written once. */
  need(scan: Scan, names: string[]): void {
    const wanted = (this.names[scan.file] ??= new Set());
    for (const name of names) wanted.add(name);
  }
  private readonly names: Record<string, Set<string>> = {};
  finish(trees: Record<string, Part>): Change {
    for (const [file, names] of Object.entries(this.names)) this.add(file, importNames(this.world.scans[file]!, names));
    const files: Record<string, string> = {};
    for (const [file, edits] of Object.entries(this.edits)) files[file] = applyEdits(this.world.scans[file]!.source, edits);
    return { files, want: shape(trees), trees };
  }
}

/** Deletes a component from the code, along with what is empty without it. Changes `trees` the same way. */
function take(draft: Draft, spot: Spot): void {
  const { part, parent, list } = spot;
  const unit = draft.unit(part.__at);
  const scan = draft.scan(unit);
  if (!unit.call) throw new Refusal('화면의 바탕이라 뺄 수 없어요. 화면 전체는 왼쪽 목록에서 지울 수 있어요.');

  if (unit.call.slot === 'accessory') {
    // A section cannot stand without its accessory, so its texts go back to being plain texts.
    const section = draft.unit(parent!.__at);
    const place = locate(draft.world.trees, parent!.__at!);
    const chain = chainOf(scan.ast, section.node);
    const texts = chain?.calls.filter((c) => c.method === 'addTextDisplayComponents').flatMap((c) => c.args) ?? [];
    const plain = chain?.calls.every((c) => ['addTextDisplayComponents', unit.call!.method].includes(c.method));
    if (!section.call || !plain || section.file !== unit.file) throw new Refusal('이 섹션은 코드에서 직접 풀어야 해요.');
    const array = section.call.slot === 'array';
    const plainText = texts.map((t) => {
      const callback = array && t.type.startsWith('ArrowFunction') ? chainOf(scan.ast, t) : undefined;
      return callback ? `new TextDisplayBuilder()${scan.source.slice(callback.root.end, callback.end)}` : scan.source.slice(t.start, t.end);
    });
    if (array) draft.need(scan, ['TextDisplayBuilder']);
    draft.add(section.file, replaceArg(scan.source, section.call, section.index, 'addTextDisplayComponents', plainText.join(', ')));
    place.list!.splice(place.list!.indexOf(parent!), 1, ...(parent!.components ?? []));
    return;
  }
  if (!list) throw new Refusal('이 부품은 여기서 뺄 수 없어요.');
  if (list.filter((p) => p !== part).length === 0) {
    if (parent?.type === 1) return take(draft, locate(draft.world.trees, parent.__at ?? ''));
    throw new Refusal('마지막 부품이라 뺄 수 없어요. 화면에는 부품이 하나는 있어야 해요.');
  }
  draft.add(unit.file, removeArg(scan.source, unit.call, unit.index));
  list.splice(list.indexOf(part), 1);
}

/** The code of a component, as something that can be written elsewhere. */
function codeOf(draft: Draft, unit: Unit, type: number, asValue: boolean): { code: string; names: string[] } {
  const scan = draft.scan(unit);
  const names = importedIn(scan, unit).discord;
  const chain = chainOf(scan.ast, unit.node);
  if (!asValue || !unit.node.type.startsWith('ArrowFunction')) return { code: scan.source.slice(unit.start, unit.end), names };
  if (!chain?.param) throw new Refusal('이 부품은 코드에서 직접 옮겨야 해요.');
  const name = BUILDERS[type]!;
  return { code: `new ${name}()${scan.source.slice(chain.root.end, chain.end)}`, names: [...names, name] };
}

interface Piece {
  type: number;
  part: Part;
  /** Some places take a callback, others only a builder. */
  code(asValue: boolean): { code: string; names: string[] };
}

/** Writes a component into the code at the target, and into the draft's trees the same way. */
function put(draft: Draft, piece: Piece, target: Target): void {
  const { type, part } = piece;
  const to = locate(draft.world.trees, target.id);
  const dest = draft.unit(target.id);
  const scan = draft.scan(dest);
  const slot = dest.call?.slot;
  const { code, names } = piece.code(target.kind === 'row' || slot === 'array' || (target.kind === 'beside' && slot === 'list'));

  if (target.kind === 'accessory') {
    const method = ACCESSORY_METHOD[type];
    if (!method) throw new Refusal('글 옆에는 버튼, 메뉴 버튼, 작은 그림만 둘 수 있어요.');
    if (to.part.type === 9) {
      if (to.part.accessory) throw new Refusal('이 글 옆에는 이미 다른 부품이 있어요. 먼저 그 부품을 옮겨 주세요.');
      const chain = chainOf(scan.ast, dest.node);
      if (!chain) throw new Refusal('이 섹션은 코드에서 직접 고쳐야 해요.');
      draft.add(dest.file, [{ start: chain.end, end: chain.end, text: `.${method}(${code})` }]);
      to.part.accessory = part;
    } else {
      if (!dest.call || !to.list) throw new Refusal('이 글은 코드에서 직접 고쳐야 해요.');
      const text = scan.source.slice(dest.start, dest.end);
      // A chain written one call per line stays that way, a step further in.
      const gap = /^\s*/.exec(scan.source.slice(dest.call.start))![0];
      const step = gap.includes('\n') ? `${gap}  ` : '';
      const [head, body] = slot === 'array' ? ['', 'new SectionBuilder()'] : ['(section) => ', 'section'];
      if (slot === 'array') names.push('SectionBuilder');
      draft.add(dest.file, replaceArg(scan.source, dest.call, dest.index, 'addSectionComponents', `${head}${body}${step}.addTextDisplayComponents(${text})${step}.${method}(${code})`));
      to.list.splice(to.list.indexOf(to.part), 1, { type: 9, components: [to.part], accessory: part });
    }
  } else {
    if (!dest.call || !to.list) throw new Refusal('이 자리는 코드에서 직접 고쳐야 해요.');
    // A label has a method of its own, whatever the rest of the form was added with.
    const inList = slot === 'list' && type !== 18 && type !== 10;
    const method = target.kind === 'row' ? STACK_METHOD[1]! : inList ? dest.call.method : STACK_METHOD[type];
    if (!method && slot !== 'array') throw new Refusal('이 자리에는 둘 수 없는 부품이에요.');
    if (target.kind === 'row' && slot === 'list') throw new Refusal('이 자리에는 줄을 새로 만들 수 없어요.');
    const text = target.kind === 'beside' ? code : slot === 'array' ? `new ActionRowBuilder().addComponents(${code})` : `(row) => row.addComponents(${code})`;
    if (target.kind === 'row' && slot === 'array') names.push('ActionRowBuilder');
    draft.add(dest.file, insertBeside(scan.source, dest.call, dest.index, target.after, method ?? '', text));
    to.list.splice(to.list.indexOf(to.part) + (target.after ? 1 : 0), 0, target.kind === 'row' ? { type: 1, components: [part] } : part);
  }
  draft.need(scan, names);
}

export function move(world: World, fromId: string, target: Target): Change {
  const draft = new Draft({ ...world, trees: structuredClone(world.trees) });
  const from = locate(draft.world.trees, fromId);
  const unit = draft.unit(fromId);
  const dest = draft.unit(target.id);
  const part = structuredClone(from.part);

  if (dest.file === unit.file && dest.start >= unit.start && dest.end <= unit.end && target.id !== fromId) throw new Refusal('자기 안으로는 옮길 수 없어요.');
  if (dest.file !== unit.file) {
    const { other } = importedIn(draft.scan(unit), unit);
    if (other.length) throw new Refusal(`${other.join(', ')} 값을 원래 화면에서 쓰고 있어서 다른 화면으로 옮길 수 없어요.`);
  }
  put(draft, { type: part.type!, part, code: (asValue) => codeOf(draft, unit, part.type!, asValue) }, target);
  take(draft, from);
  return { ...draft.finish(draft.world.trees), moved: JSON.stringify(canonical(part)) };
}

// ---- new components ------------------------------------------------------------

/** What the toolbar can add. A number is a component type; a field is what goes in a label of a form. */
export type Kind = 2 | 3 | 5 | 6 | 8 | 9 | 10 | 12 | 14 | 24 | 25 | FieldKind;
export type FieldKind = 'short' | 'long' | 'select' | 'users' | 'roles' | 'channels' | 'file' | 'radio' | 'checks' | 'check' | 'color';
export const typeOfKind = (kind: Kind): number => (typeof kind === 'number' ? kind : 18);

const PARAMS: Record<number, string> = { 2: 'button', 3: 'menu', 5: 'menu', 6: 'menu', 8: 'menu', 9: 'section', 10: 'text', 12: 'gallery', 14: 'separator', 18: 'label', 24: 'collapsible', 25: 'menu' };
const WORDS: Record<string, string> = { 2: 'button', 3: 'select', 5: 'users', 6: 'roles', 8: 'channels', 9: 'button', 25: 'item', short: 'input', long: 'text', checks: 'choices', check: 'agree' };

interface Fresh {
  part: Part;
  chain: string;
  names: string[];
}
const OPTIONS_JSON = [
  { label: '첫 번째', value: '1' },
  { label: '두 번째', value: '2' },
];
const OPTIONS_CODE = ".addOptions({ label: '첫 번째', value: '1' }, { label: '두 번째', value: '2' })";

function freshField(kind: FieldKind, id: string): Fresh {
  const field = (label: string, method: string, param: string, component: Part, chain = '', names: string[] = []): Fresh => ({
    part: { type: 18, label, component: { ...component, custom_id: id } },
    chain: `.setLabel('${label}').set${method}Component((${param}) => ${param}.setCustomId('${id}')${chain})`,
    names,
  });
  switch (kind) {
    case 'short':
      return field('새 입력칸', 'TextInput', 'input', { type: 4, style: 1 }, '.setStyle(TextInputStyle.Short)', ['TextInputStyle']);
    case 'long':
      return field('새 입력칸', 'TextInput', 'input', { type: 4, style: 2 }, '.setStyle(TextInputStyle.Paragraph)', ['TextInputStyle']);
    case 'select':
      return field('하나 골라 주세요', 'StringSelectMenu', 'menu', { type: 3, options: OPTIONS_JSON }, OPTIONS_CODE);
    case 'users':
      return field('사용자', 'UserSelectMenu', 'menu', { type: 5 });
    case 'roles':
      return field('역할', 'RoleSelectMenu', 'menu', { type: 6 });
    case 'channels':
      return field('채널', 'ChannelSelectMenu', 'menu', { type: 8 });
    case 'file':
      return field('파일', 'FileUpload', 'upload', { type: 19 });
    case 'radio':
      return field('하나 골라 주세요', 'RadioGroup', 'group', { type: 21, options: OPTIONS_JSON }, OPTIONS_CODE);
    case 'checks':
      return field('모두 골라 주세요', 'CheckboxGroup', 'group', { type: 22, options: OPTIONS_JSON }, OPTIONS_CODE);
    case 'check':
      return field('동의해요', 'Checkbox', 'box', { type: 23 });
    case 'color':
      return field('색', 'ColorPicker', 'color', { type: 28 });
  }
}

function fresh(kind: Kind, id: string): Fresh {
  if (typeof kind === 'string') return freshField(kind, id);
  const button = `.setCustomId('${id}').setLabel('새 버튼').setStyle(ButtonStyle.Secondary)`;
  const pressed = { type: 2, custom_id: id, label: '새 버튼', style: 2 };
  switch (kind) {
    case 2:
      return { part: pressed, chain: button, names: ['ButtonStyle'] };
    case 3:
      return { part: { type: kind, custom_id: id, placeholder: '골라 주세요', options: OPTIONS_JSON }, chain: `.setCustomId('${id}').setPlaceholder('골라 주세요')${OPTIONS_CODE}`, names: [] };
    case 5:
    case 6:
    case 8:
      return { part: { type: kind, custom_id: id, placeholder: '골라 주세요' }, chain: `.setCustomId('${id}').setPlaceholder('골라 주세요')`, names: [] };
    case 9:
      return { part: { type: kind, components: [{ type: 10, content: '새 글' }], accessory: pressed }, chain: `.addTextDisplayComponents((text) => text.setContent('새 글')).setButtonAccessory(new ButtonBuilder()${button})`, names: ['ButtonStyle', 'ButtonBuilder'] };
    case 10:
      return { part: { type: kind, content: '새 글' }, chain: ".setContent('새 글')", names: [] };
    case 12:
      return { part: { type: kind, items: [{ media: { url: 'attachment://picture.png' } }] }, chain: ".addItems((item) => item.setURL('attachment://picture.png'))", names: [] };
    case 14:
      return { part: { type: kind, divider: true }, chain: '.setDivider(true)', names: [] };
    case 24:
      return {
        part: { type: kind, items: [{ label: '접는 항목', components: [{ type: 10, content: '새 글' }] }] },
        chain: ".addItems((item) => item.setLabel('접는 항목').addTextDisplayComponents((text) => text.setContent('새 글')))",
        names: [],
      };
    case 25:
      return { part: { type: kind, groups: [{ components: [{ type: 26, custom_id: id, label: '새 항목' }] }] }, chain: `.addGroups((group) => group.addComponents((item) => item.setCustomId('${id}').setLabel('새 항목')))`, names: [] };
  }
}

/** Adds a new component at the target. */
export function insert(world: World, kind: Kind, target: Target): Change {
  const type = typeOfKind(kind);
  const draft = new Draft({ ...world, trees: structuredClone(world.trees) });
  const { screen } = locate(draft.world.trees, target.id);
  const used = new Set<string>();
  visit(draft.world.trees[screen]!, { part: draft.world.trees[screen]!, screen }, ({ part }) => part.custom_id && used.add(part.custom_id));
  const items = JSON.stringify(draft.world.trees[screen]).matchAll(/"custom_id":"([^"]+)"/g);
  for (const [, inside] of items) used.add(inside!);
  let id = '';
  for (let n = 1; !id || used.has(id); n++) id = `${screen}:${WORDS[kind] ?? kind}${n === 1 ? '' : n}`;
  const { part, chain, names } = fresh(kind, id);
  put(
    draft,
    {
      type,
      part,
      code: (asValue) => {
        const param = PARAMS[type]!;
        return asValue || PRESSABLE.includes(type) ? { code: `new ${BUILDERS[type]}()${chain}`, names: [...names, BUILDERS[type]!] } : { code: `(${param}) => ${param}${chain}`, names: [...names] };
      },
    },
    target,
  );
  return { ...draft.finish(draft.world.trees), moved: JSON.stringify(canonical(part)) };
}

export function remove(world: World, id: string): Change {
  const own = { ...world, trees: structuredClone(world.trees) };
  const draft = new Draft(own);
  take(draft, locate(own.trees, id));
  return draft.finish(own.trees);
}
