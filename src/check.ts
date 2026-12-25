import { walk } from './data.ts';
import { describePress, entryPoints, matches, type Flow, type ScreenData } from './model.ts';
import type { Lang } from './options.ts';
import type { Component } from './types.ts';

export type Rule =
  | 'invalid-screen'
  | 'unknown-type'
  | 'unknown-screen'
  | 'unknown-id'
  | 'unknown-option'
  | 'no-submit'
  | 'unlinked'
  | 'unreachable'
  | 'duplicate-id'
  | 'placement'
  | 'button'
  | 'components'
  | 'row'
  | 'count'
  | 'text-length'
  | 'length'
  | 'value'
  | 'crowded';

export interface Problem {
  level: 'error' | 'warning';
  rule: Rule;
  screen?: string;
  flow?: string;
  message: string;
  /** The component this is about, and its field, when it is about one. */
  component?: Component;
  field?: string;
}

/** More screens than this on one board and the lines cross too much to follow. */
const CROWDED = 20;
const KNOWN_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, 18, 19, 21, 22, 23, 24, 25, 26, 28]);

/** What each place in a message or modal can hold: https://docs.discord.com/developers/components/reference */
const ALLOWED = {
  message: [1, 9, 10, 12, 13, 14, 17, 24],
  modal: [1, 10, 18],
  container: [1, 9, 10, 12, 13, 14, 24],
  row: [2, 3, 5, 6, 7, 8, 25],
  // The older way to write a modal field, still accepted.
  modalRow: [4],
  sectionText: [10],
  accessory: [2, 11, 25],
  label: [3, 4, 5, 6, 7, 8, 19, 21, 22, 23, 28],
  collapsible: [1, 9, 10, 12, 13, 14],
  menu: [26],
};
type Place = keyof typeof ALLOWED;

const NAMES: Record<number, string> = {
  1: 'Action Row', 2: 'Button', 3: 'String Select', 4: 'Text Input', 5: 'User Select', 6: 'Role Select', 7: 'Mentionable Select', 8: 'Channel Select',
  9: 'Section', 10: 'Text Display', 11: 'Thumbnail', 12: 'Media Gallery', 13: 'File', 14: 'Separator', 17: 'Container', 18: 'Label', 19: 'File Upload',
  21: 'Radio Group', 22: 'Checkbox Group', 23: 'Checkbox', 24: 'Collapsible', 25: 'Overflow Menu', 26: 'Menu Action Item', 28: 'Color Picker',
};

const MESSAGES = {
  en: {
    'invalid-screen': (why: string) => why,
    'unknown-type': (type: unknown) => `Unknown component type ${type}.`,
    'unknown-screen': (name: string) => `A link points at "${name}", which is not a screen.`,
    'unknown-id': (id: string) => `No button or menu here has the custom_id ${id}.`,
    'unknown-option': (option: string, id: string) => `The menu ${id} has no option "${option}".`,
    'no-submit': () => 'A link says this is submitted, but it is not a modal.',
    'unlinked': (what: string) => `Nothing is linked to ${what}.`,
    'unreachable': () => 'No path from a command reaches this screen.',
    'duplicate-id': (id: string) => `The custom_id "${id}" is used twice.`,
    'placement': (what: string, where: string) => `${what} cannot go ${where}.`,
    'missing': (what: string, part: string) => `${what} needs ${part}.`,
    'button': (part: 'style' | 'face', id: string) => `The button ${id} needs ${part === 'style' ? 'a style' : 'a label or an emoji'}.`,
    places: {
      message: 'at the top of a message',
      modal: 'at the top of a modal',
      container: 'inside a Container',
      row: 'in an Action Row',
      modalRow: 'in an Action Row of a modal',
      sectionText: 'in the text of a Section',
      accessory: 'beside a Section',
      label: 'inside a Label',
      collapsible: 'inside a Collapsible item',
      menu: 'inside an Overflow Menu',
    } as Record<Place, string>,
    parts: { accessory: 'an accessory', component: 'a component' },
    'components': (n: number) => `${n} components. A message takes 40.`,
    'row': (why: 'buttons' | 'mixed', n: number) => (why === 'buttons' ? `${n} buttons in one row. A row takes 5.` : 'A select menu must be alone in its row.'),
    'count': (what: string, n: number, min: number, max: number) => `${what}: ${n}. Allowed: ${min} to ${max}.`,
    'text-length': (n: number) => `${n} characters of text. The limit is 4000.`,
    'length': (what: string, n: number, min: number, max: number) => (n === 0 ? `${what} is empty.` : `${what} is ${n} characters. Allowed: ${min} to ${max}.`),
    'range': (what: string, n: unknown, min: number, max: number) => `${what} is ${n}. Allowed: ${min} to ${max}.`,
    'order': (min: string, max: string) => `${min} is more than ${max}.`,
    'choices': (max: string, n: number) => `${max} is more than the ${n} options there are.`,
    'required': (min: string) => `${min} cannot be 0 while an answer is required.`,
    'url': (what: string, kinds: string) => `${what} must start with ${kinds}.`,
    'same-value': (value: string) => `Two options have the value "${value}".`,
    'disabled': () => 'Nothing in a modal can be disabled.',
    'empty': (what: string) => `${what} has nothing in it.`,
    names: {} as Record<string, string>,
    'crowded': (n: number) => `${n} screens on one board. Split the flow so the lines can be followed.`,
    submit: 'the submit button',
  },
  ko: {
    'invalid-screen': (why: string) => why,
    'unknown-type': (type: unknown) => `모르는 부품 종류예요: ${type}`,
    'unknown-screen': (name: string) => `연결이 가리키는 "${name}" 화면이 없어요.`,
    'unknown-id': (id: string) => `이 화면에는 custom_id가 ${id}인 버튼이나 메뉴가 없어요.`,
    'unknown-option': (option: string, id: string) => `${id} 메뉴에 "${option}" 선택지가 없어요.`,
    'no-submit': () => '제출 연결이 있는데 입력창이 아니에요.',
    'unlinked': (what: string) => `${what}에 연결이 없어요.`,
    'unreachable': () => '어떤 명령에서도 이 화면에 갈 수 없어요.',
    'duplicate-id': (id: string) => `custom_id "${id}"가 두 번 쓰였어요.`,
    'placement': (what: string, where: string) => `${where}에 둘 수 없는 부품이에요: ${what}`,
    'missing': (what: string, part: string) => `${what}에 ${part} 빠졌어요.`,
    'button': (part: 'style' | 'face', id: string) => `${id} 버튼에 ${part === 'style' ? '스타일이' : '글자나 이모지가'} 빠졌어요.`,
    places: {
      message: '메시지 바로 아래',
      modal: '입력창 바로 아래',
      container: 'Container 안',
      row: 'Action Row 안',
      modalRow: '입력창의 Action Row 안',
      sectionText: 'Section의 글 자리',
      accessory: 'Section 옆자리',
      label: 'Label 안',
      collapsible: 'Collapsible 항목 안',
      menu: 'Overflow Menu 안',
    } as Record<Place, string>,
    parts: { accessory: 'accessory가', component: 'component가' },
    'components': (n: number) => `부품이 ${n}개예요. 메시지 하나에는 40개까지예요.`,
    'row': (why: 'buttons' | 'mixed', n: number) => (why === 'buttons' ? `한 줄에 버튼이 ${n}개예요. 5개까지예요.` : '선택 메뉴는 한 줄에 혼자 있어야 해요.'),
    'count': (what: string, n: number, min: number, max: number) => `${what}: ${n}개예요. ${min}개부터 ${max}개까지예요.`,
    'text-length': (n: number) => `글자가 ${n}자예요. 4000자까지예요.`,
    'length': (what: string, n: number, min: number, max: number) => (n === 0 ? `${what}: 비어 있어요.` : n > max ? `${what}: ${n}자예요. ${max}자까지 쓸 수 있어요.` : `${what}: ${n}자예요. ${min}자부터 쓸 수 있어요.`),
    'range': (what: string, n: unknown, min: number, max: number) => `${what}: ${n}이에요. ${min}부터 ${max}까지 정할 수 있어요.`,
    'order': (min: string, max: string) => `${min} 값이 ${max} 값보다 커요.`,
    'choices': (max: string, n: number) => `${max} 값이 선택지 ${n}개보다 많아요.`,
    'required': (min: string) => `${min}: 꼭 답해야 하는 칸이라 1 이상이어야 해요.`,
    'url': (what: string, kinds: string) => `${what}: ${kinds}로 시작해야 해요.`,
    'same-value': (value: string) => `값이 "${value}"인 선택지가 두 개예요.`,
    'disabled': () => '입력창 안의 부품은 누를 수 없게 할 수 없어요.',
    'empty': (what: string) => `${what}: 안에 부품이 없어요.`,
    names: {
      'button label': '버튼 글자',
      'button url': '링크 주소',
      'placeholder': '안내 글',
      'value': '미리 채울 글',
      'text': '글 내용',
      'title': '입력창 제목',
      'label': '이름',
      'label description': '설명',
      'option label': '선택지 글자',
      'option value': '선택지 값',
      'option description': '선택지 설명',
      'collapsible label': '접는 항목 이름',
      'collapsible description': '접는 항목 설명',
      'menu item label': '메뉴 항목 글자',
      'menu item description': '메뉴 항목 설명',
      'image description': '그림 설명',
      'image url': '그림 주소',
      'file url': '파일 주소',
      'min_values': '최소 선택 수',
      'max_values': '최대 선택 수',
      'min_length': '최소 글자 수',
      'max_length': '최대 글자 수',
      'text input style': '입력칸 크기',
      'modal components': '입력창의 칸',
      'select options': '선택지',
      'radio options': '선택지',
      'checkbox options': '선택지',
      'section texts': '섹션의 글',
      'gallery items': '그림',
      'collapsible items': '접는 항목',
      'menu groups': '메뉴 묶음',
      'menu items': '메뉴 항목',
      'file types': '파일 종류',
      'row': '줄',
    } as Record<string, string>,
    'crowded': (n: number) => `한 장에 화면이 ${n}개예요. 선을 따라갈 수 있게 흐름을 나눠 주세요.`,
    submit: '보내기 버튼',
  },
};

type Report = (rule: Rule, message: string, level?: Problem['level'], component?: Component, field?: string) => void;
type Text = (typeof MESSAGES)['en'];

/** Each part against the place it is in. A misplaced part still has its own children checked. */
function placement(data: ScreenData, t: Text, report: Report): void {
  const visit = (list: unknown, place: Place): void => {
    for (const c of (Array.isArray(list) ? list : []) as Component[]) {
      if (!c || typeof c !== 'object') continue;
      // An unknown type is reported once, as that.
      if (KNOWN_TYPES.has(c.type) && !ALLOWED[place].includes(c.type)) report('placement', t.placement(`${NAMES[c.type]} (${c.type})`, t.places[place]), 'error', c);
      switch (c.type) {
        case 1:
          visit(c.components, data.modal ? 'modalRow' : 'row');
          break;
        case 9:
          visit(c.components, 'sectionText');
          if (c.accessory) visit([c.accessory], 'accessory');
          else report('placement', t.missing('Section', t.parts.accessory), 'error', c);
          break;
        case 17:
          visit(c.components, 'container');
          break;
        case 18:
          if (c.component) visit([c.component], 'label');
          else report('placement', t.missing('Label', t.parts.component), 'error', c);
          break;
        case 24:
          for (const item of c.items ?? []) visit(item.components, 'collapsible');
          break;
        case 25:
          for (const group of c.groups ?? []) visit(group.components, 'menu');
          break;
      }
    }
  };
  visit(data.components, data.modal ? 'modal' : 'message');
}

/** How much of a message or modal is used, against what Discord takes. */
export interface Usage {
  components: number;
  characters: number;
  /** Fields directly in a modal. */
  fields?: number;
}
export const MAX = { components: 40, characters: 4000, fields: 5 } as const;

export function measure(components: Component[], modal = false): Usage {
  let total = 0;
  let characters = 0;
  for (const { component: c } of walk(components)) {
    total++;
    if (c.type === 10) characters += String(c.content ?? '').length;
  }
  return { components: total, characters, ...(modal ? { fields: components.length } : {}) };
}

const MEDIA = /^(https?|attachment):\/\/./i;

/** Discord's limits for one message or modal: https://docs.discord.com/developers/components/reference */
function limits(data: ScreenData, t: Text, report: Report): void {
  const called = (what: string) => t.names[what] ?? what;
  const ids = new Set<string>();

  /** The checks on one component, each naming the field it is about. */
  const on = (c: Component) => {
    const say = (rule: Rule, message: string, field?: string) => report(rule, message, 'error', c, field);
    return {
      say,
      length(what: string, value: unknown, max: number, min: number, field: string) {
        const n = value === undefined || value === null ? 0 : String(value).length;
        if (n < min || n > max) say('length', t.length(called(what), n, min, max), field);
      },
      /** Something that may be left out, but not be empty. */
      optional(what: string, value: unknown, max: number, min: number, field: string) {
        if (value !== undefined && value !== null) this.length(what, value, max, min, field);
      },
      count(what: string, list: unknown, min: number, max: number) {
        const n = Array.isArray(list) ? list.length : 0;
        if (n < min || n > max) say('count', t.count(called(what), n, min, max));
      },
      range(field: string, min: number, max: number) {
        const n = c[field];
        if (n !== undefined && !(Number.isInteger(n) && n >= min && n <= max)) say('value', t.range(called(field), n, min, max), field);
      },
      /** The smallest and largest number of answers, or of letters. */
      pair(low: string, high: string, lowest: [number, number], highest: [number, number]) {
        this.range(low, ...lowest);
        this.range(high, ...highest);
        if (typeof c[low] === 'number' && typeof c[high] === 'number' && c[low] > c[high]) say('value', t.order(called(low), called(high)), low);
      },
      answers(most: number, options?: unknown[]) {
        this.pair('min_values', 'max_values', [0, most], [1, most]);
        const n = options?.length;
        if (n && c.max_values <= most && c.max_values > n) say('value', t.choices(called('max_values'), n), 'max_values');
        if (n && c.min_values <= most && c.min_values > n) say('value', t.choices(called('min_values'), n), 'min_values');
        if (data.modal && c.min_values === 0 && c.required !== false) say('value', t.required(called('min_values')), 'min_values');
      },
      id() {
        this.length('custom_id', c.custom_id, 100, 1, 'custom_id');
        if (!c.custom_id) return;
        if (ids.has(c.custom_id)) say('duplicate-id', t['duplicate-id'](c.custom_id), 'custom_id');
        ids.add(c.custom_id);
      },
      options(what: string, min: number, max: number) {
        this.count(what, c.options, min, max);
        const values = new Set<string>();
        for (const o of c.options ?? []) {
          this.length('option label', o.label, 100, 1, 'options');
          this.length('option value', o.value, 100, 1, 'options');
          this.optional('option description', o.description, 100, 1, 'options');
          if (o.value && values.has(o.value)) say('value', t['same-value'](o.value), 'options');
          values.add(o.value);
        }
      },
      image(item: any) {
        if (!MEDIA.test(item?.media?.url ?? '')) say('value', t.url(called('image url'), 'http://, https://, attachment://'), 'url');
        this.optional('image description', item?.description, 1024, 1, 'description');
      },
    };
  };

  if (data.modal) {
    const modal = data.modal as unknown as Component;
    const is = on(modal);
    is.length('title', data.modal.title, 45, 1, 'title');
    if (data.modal.custom_id !== undefined) is.id();
    is.count('modal components', data.components, 1, MAX.fields);
  }

  for (const { component: c } of walk(data.components)) {
    if (!KNOWN_TYPES.has(c.type)) report('unknown-type', t['unknown-type'](c.type), 'error', c);
    const is = on(c);
    if (data.modal && c.disabled) is.say('value', t.disabled(), 'disabled');
    switch (c.type) {
      case 1: {
        const children: Component[] = c.components ?? [];
        const pressable = children.filter((x) => x.type === 2 || x.type === 25).length;
        if (!children.length) is.say('row', t.empty(called('row')));
        if (pressable > 5) is.say('row', t.row('buttons', pressable));
        if (children.length > 1 && children.some((x) => x.type !== 2 && x.type !== 25)) is.say('row', t.row('mixed', children.length));
        break;
      }
      case 2:
        if (c.style !== 5 && c.style !== 6) is.id();
        is.optional('button label', c.label, 80, c.emoji ? 0 : 1, 'label');
        if (![1, 2, 3, 4, 5, 6].includes(c.style)) is.say('button', t.button('style', c.custom_id ?? c.label ?? ''), 'style');
        if (c.style !== 6 && (c.label === undefined || c.label === null) && !c.emoji) is.say('button', t.button('face', c.custom_id ?? ''), 'label');
        if (c.style === 5) {
          is.length('button url', c.url, 512, 1, 'url');
          if (c.url && !/^(https?|discord):\/\/./i.test(c.url)) is.say('value', t.url(called('button url'), 'http://, https://, discord://'), 'url');
        }
        break;
      case 3:
      case 5:
      case 6:
      case 7:
      case 8:
        is.id();
        is.optional('placeholder', c.placeholder, 150, 0, 'placeholder');
        if (c.type === 3) is.options('select options', 1, 25);
        is.answers(25, c.type === 3 ? c.options : undefined);
        break;
      case 4:
        is.id();
        if (c.style !== 1 && c.style !== 2) is.say('value', t.range(called('text input style'), c.style, 1, 2), 'style');
        is.optional('label', c.label, 45, 1, 'label');
        is.optional('placeholder', c.placeholder, 100, 0, 'placeholder');
        is.pair('min_length', 'max_length', [0, 4000], [1, 4000]);
        is.optional('value', c.value, Math.min(4000, c.max_length ?? 4000), 0, 'value');
        break;
      case 9:
        is.count('section texts', c.components, 1, 3);
        break;
      case 10:
        is.length('text', c.content, MAX.characters, 1, 'content');
        break;
      case 11:
        is.image(c);
        break;
      case 12:
        is.count('gallery items', c.items, 1, 10);
        for (const item of c.items ?? []) is.image(item);
        break;
      case 13:
        if (!/^attachment:\/\/./i.test(c.file?.url ?? '')) is.say('value', t.url(called('file url'), 'attachment://'), 'url');
        break;
      case 18:
        is.length('label', c.label, 45, 1, 'label');
        is.optional('label description', c.description, 100, 1, 'description');
        break;
      case 19:
        is.id();
        is.answers(10);
        if ((c.file_types?.length ?? 0) > 10) is.count('file types', c.file_types, 0, 10);
        break;
      case 23:
      case 28:
        is.id();
        break;
      case 21:
        is.id();
        is.options('radio options', 2, 10);
        break;
      case 22:
        is.id();
        is.options('checkbox options', 1, 10);
        is.answers(10, c.options);
        break;
      case 24:
        is.count('collapsible items', c.items, 1, 10);
        for (const item of c.items ?? []) {
          is.length('collapsible label', item.label, 100, 1, 'items');
          is.optional('collapsible description', item.description, 100, 1, 'items');
        }
        break;
      case 25:
        is.count('menu groups', c.groups, 1, 8);
        is.count('menu items', (c.groups ?? []).flatMap((g: any) => g.components ?? []), 1, 8);
        break;
      case 26:
        if (c.style !== 3) is.id();
        is.length('menu item label', c.label, 80, 1, 'label');
        is.optional('menu item description', c.description, 100, 1, 'description');
        break;
    }
  }
  const { components, characters } = measure(data.components);
  if (!data.modal && components > MAX.components) report('components', t.components(components));
  if (characters > MAX.characters) report('text-length', t['text-length'](characters));
}

export function checkBoard(screens: Map<string, ScreenData>, flows: Flow[], lang: Lang = 'en'): Problem[] {
  const t: Text = MESSAGES[lang] ?? MESSAGES.en;
  const problems: Problem[] = [];
  const seen = new Set<string>();
  const add = (problem: Problem) => {
    const key = JSON.stringify(problem);
    if (!seen.has(key)) problems.push(problem);
    seen.add(key);
  };
  const on =
    (screen: string): Report =>
    (rule, message, level = 'error', component, field) =>
      add({ level, rule, screen, message, ...(component ? { component } : {}), ...(field ? { field } : {}) });

  for (const data of screens.values()) {
    if (data.error) on(data.id)('invalid-screen', t['invalid-screen'](data.error));
    else {
      limits(data, t, on(data.id));
      placement(data, t, on(data.id));
    }
  }

  const links = flows.flatMap((flow) => flow.links);
  // Screens alone are a preview: there are no connections to hold to account.
  if (!links.length) return problems;

  const entries = entryPoints(flows, Object.fromEntries(screens));
  for (const [index, flow] of flows.entries()) {
    const flowName = flow.title ?? String(index + 1);
    const shown = new Set<string>();
    for (const link of flow.links) {
      for (const name of [link.from, link.to]) {
        if (screens.has(name)) shown.add(name);
        else if (!(name === link.from && entries.has(name))) add({ level: 'error', rule: 'unknown-screen', flow: flowName, message: t['unknown-screen'](name) });
      }
      const from = screens.get(link.from);
      if (!from || from.error) continue;
      if (link.submit && !from.modal) on(from.id)('no-submit', t['no-submit']());
      if (link.press === undefined) continue;
      const hit = from.controls.filter((c) => matches(link.press!, c.id));
      if (!hit.length) on(from.id)('unknown-id', t['unknown-id'](describePress(link.press)));
      else if (link.option !== undefined && !hit.some((c) => !c.options || c.options.some((o) => o.value === link.option)))
        on(from.id)('unknown-option', t['unknown-option'](link.option, describePress(link.press)));
    }
    if (shown.size > CROWDED) add({ level: 'warning', rule: 'crowded', flow: flowName, message: t.crowded(shown.size) });
  }

  const listed = new Set(flows.flatMap((f, i) => [f.id, f.title ?? String(i + 1)]));
  for (const data of screens.values()) {
    // A screen that belongs to a flow left out of this board has its links there.
    if (data.error || (data.screen.home !== undefined && !listed.has(data.screen.home))) continue;
    const out = links.filter((l) => l.from === data.id);
    for (const control of data.controls) {
      if (control.disabled || out.some((l) => l.press !== undefined && matches(l.press, control.id))) continue;
      const c = control.component;
      const name = c.label ?? c.placeholder ?? c.emoji?.name;
      on(data.id)('unlinked', t.unlinked(name ? `"${name}" (${control.id})` : control.id), 'warning', c);
    }
    if (data.modal && !out.some((l) => l.submit)) on(data.id)('unlinked', t.unlinked(t.submit), 'warning');
  }

  const reached = new Set(entries);
  const queue = [...entries];
  while (queue.length) {
    const at = queue.shift()!;
    for (const link of links)
      if (link.from === at && !reached.has(link.to)) {
        reached.add(link.to);
        queue.push(link.to);
      }
  }
  for (const id of screens.keys()) if (!reached.has(id)) on(id)('unreachable', t.unreachable(), 'warning');

  return problems;
}
