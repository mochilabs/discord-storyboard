/** The properties a component can have, read from and written to its code. */
import { BUILDERS, type World } from './change.ts';
import { applyEdits, chainOf, importNames, literal, quote, Refusal, setCall, type Edit } from './source.ts';

export type Kind = 'text' | 'long' | 'number' | 'flag' | 'choice' | 'color' | 'screen' | 'emoji';

export interface Prop {
  method: string;
  label: string;
  kind: Kind;
  max?: number;
  /** For choices: the enum and its members with what people call them. */
  enum?: string;
  options?: Array<[member: string, label: string]>;
  required?: boolean;
  /** What Discord takes it as when the code does not say. */
  on?: boolean;
  hint?: string;
}

/** The name a property has in Discord's data, which is what a problem is about. */
export const FIELD: Record<string, string> = {
  setLabel: 'label',
  setStyle: 'style',
  setCustomId: 'custom_id',
  setURL: 'url',
  setPlaceholder: 'placeholder',
  setValue: 'value',
  setContent: 'content',
  setTitle: 'title',
  setDescription: 'description',
  setDisabled: 'disabled',
  setMinValues: 'min_values',
  setMaxValues: 'max_values',
  setMinLength: 'min_length',
  setMaxLength: 'max_length',
};

export interface Field extends Prop {
  /** What the code says now. Missing when it is not set. */
  value?: string | number | boolean;
  /** Set to something worked out in code, which only the code can change. */
  code?: string;
}

const id: Prop = { method: 'setCustomId', label: 'custom_id', kind: 'text', max: 100, required: true };
const disabled: Prop = { method: 'setDisabled', label: '누를 수 없게', kind: 'flag' };
const to: Prop = { method: 'to', label: '누르면 갈 화면', kind: 'screen' };
const spoiler: Prop = { method: 'setSpoiler', label: '스포일러로 가리기', kind: 'flag' };
const needed: Prop = { method: 'setRequired', label: '꼭 채워야 함', kind: 'flag', on: true };
const answers = (max: number): Prop[] => [
  { method: 'setMinValues', label: '최소 선택 수', kind: 'number', max },
  { method: 'setMaxValues', label: '최대 선택 수', kind: 'number', max },
];
const menu = (...more: Prop[]): Prop[] => [
  { method: 'setPlaceholder', label: '안내 글', kind: 'text', max: 150 },
  to,
  id,
  ...answers(25),
  ...more,
  disabled,
];

export const PROPS: Record<number, Prop[]> = {
  2: [
    { method: 'setLabel', label: '글자', kind: 'text', max: 80 },
    {
      method: 'setStyle',
      label: '스타일',
      kind: 'choice',
      enum: 'ButtonStyle',
      required: true,
      options: [
        ['Primary', '파란색'],
        ['Secondary', '회색'],
        ['Success', '초록색'],
        ['Danger', '빨간색'],
        ['Link', '링크'],
      ],
    },
    { method: 'setEmoji', label: '이모지', kind: 'emoji' },
    to,
    id,
    { method: 'setURL', label: '링크 주소', kind: 'text', max: 512 },
    disabled,
  ],
  3: menu(),
  4: [
    { method: 'setLabel', label: '이름', kind: 'text', max: 45 },
    {
      method: 'setStyle',
      label: '크기',
      kind: 'choice',
      enum: 'TextInputStyle',
      options: [
        ['Short', '한 줄'],
        ['Paragraph', '여러 줄'],
      ],
    },
    { method: 'setPlaceholder', label: '안내 글', kind: 'text', max: 100 },
    { method: 'setValue', label: '미리 채울 글', kind: 'long', max: 4000 },
    needed,
    { method: 'setMinLength', label: '최소 글자 수', kind: 'number', max: 4000 },
    { method: 'setMaxLength', label: '최대 글자 수', kind: 'number', max: 4000 },
    id,
  ],
  5: menu(),
  6: menu(),
  7: menu(),
  8: menu(),
  10: [{ method: 'setContent', label: '내용', kind: 'long', max: 4000, required: true }],
  11: [{ method: 'setURL', label: '그림 주소', kind: 'text', required: true }, { method: 'setDescription', label: '설명', kind: 'text', max: 1024 }, spoiler],
  13: [{ method: 'setURL', label: '파일 주소', kind: 'text', required: true }, spoiler],
  14: [
    { method: 'setDivider', label: '선 보이기', kind: 'flag', on: true },
    {
      method: 'setSpacing',
      label: '간격',
      kind: 'choice',
      enum: 'SeparatorSpacingSize',
      options: [
        ['Small', '좁게'],
        ['Large', '넓게'],
      ],
    },
  ],
  17: [{ method: 'setAccentColor', label: '왼쪽 줄 색', kind: 'color' }, spoiler],
  18: [
    { method: 'setLabel', label: '이름', kind: 'text', max: 45, required: true },
    { method: 'setDescription', label: '설명', kind: 'text', max: 100 },
  ],
  19: [id, needed, ...answers(10)],
  21: [id, needed],
  22: [id, needed, ...answers(10)],
  23: [id, { method: 'setDefault', label: '미리 체크', kind: 'flag' }],
  28: [id, needed],
};
/** Modals have no component type of their own. */
export const MODAL_PROPS: Prop[] = [{ method: 'setTitle', label: '제목', kind: 'text', max: 45, required: true }, { ...to, label: '보내면 갈 화면' }, id];

export const NAMES: Record<number, string> = {
  1: '줄',
  2: '버튼',
  3: '선택 메뉴',
  4: '글자 입력칸',
  5: '사용자 메뉴',
  6: '역할 메뉴',
  7: '멘션 메뉴',
  8: '채널 메뉴',
  9: '섹션',
  10: '글',
  11: '작은 그림',
  12: '그림 모음',
  13: '파일',
  14: '구분선',
  17: '컨테이너',
  18: '라벨',
  19: '파일 올리기',
  21: '하나 고르기',
  22: '여러 개 고르기',
  23: '체크박스',
  24: '접는 항목',
  25: '메뉴 버튼',
  26: '메뉴 항목',
  28: '색 고르기',
};
export const nameOf = (type: number | undefined): string => (type === undefined ? '입력창' : (NAMES[type] ?? '부품'));
/** What the Discord documentation calls it. */
export const typeOf = (type: number | undefined): string => (type === undefined ? 'Modal' : (BUILDERS[type]?.replace('Builder', '').replace('SelectMenu', 'Select').replace(/(?<=[a-z])(?=[A-Z])/g, ' ') ?? `type ${type}`));
export const builderOf = (type: number | undefined): string => (type === undefined ? 'ModalBuilder' : (BUILDERS[type] ?? ''));

const propsOf = (type: number | undefined): Prop[] => (type === undefined ? MODAL_PROPS : (PROPS[type] ?? []));

/** The uploaded emoji that `:name` or `:name:` means. Undefined while it is only being typed. */
export const customEmoji = (text: string, known: Iterable<string>): string | undefined => {
  const name = /^:(\w+):?$/.exec(text)?.[1];
  return name !== undefined && [...known].includes(name) ? name : undefined;
};

/** Null when the code that builds the component is too indirect to edit from here. */
export function readFields(world: World, unitId: string, type: number | undefined): Field[] | null {
  const unit = world.units.get(unitId);
  const scan = unit && world.scans[unit.file];
  const chain = unit && scan && chainOf(scan.ast, unit.node);
  if (!chain) return null;
  const link = chain.calls.some((c) => c.method === 'setURL') || chain.calls.some((c) => c.method === 'setStyle' && c.args[0]?.property?.name === 'Link');
  return propsOf(type)
    .filter((p) => type !== 2 || (link ? !['setCustomId', 'to'].includes(p.method) : p.method !== 'setURL'))
    .map((prop) => {
      const calls = chain.calls.filter((c) => c.method === prop.method);
      if (!calls.length) return prop;
      const [arg, ...rest] = calls[0]!.args;
      if (calls.length > 1 || rest.length || (!arg && prop.kind !== 'flag')) return { ...prop, code: scan.source.slice(calls[0]!.start, calls.at(-1)!.end).trim() };
      if (!arg) return { ...prop, value: true };
      // emoji('heart') is the uploaded one, and is shown as :heart
      if (prop.kind === 'emoji' && arg.type === 'CallExpression' && arg.callee.name === 'emoji' && arg.arguments[0]?.type === 'StringLiteral') return { ...prop, value: `:${arg.arguments[0].value}` };
      const read = literal(scan.source, arg);
      if (read.kind === 'enum' && prop.kind === 'choice' && read.name === prop.enum) return { ...prop, value: read.member };
      if (read.kind === 'value' && prop.kind !== 'choice') return { ...prop, value: read.value };
      return { ...prop, code: read.kind === 'code' ? read.code : scan.source.slice(arg.start, arg.end) };
    });
}

/** The changed source of the file, with `value` null to take the property away. */
export function writeField(world: World, unitId: string, prop: Prop, value: string | number | boolean | null): { file: string; source: string } {
  const unit = world.units.get(unitId);
  const scan = unit && world.scans[unit.file];
  const chain = unit && scan && chainOf(scan.ast, unit.node);
  if (!chain) throw new Refusal('이 부품은 코드에서 직접 고쳐야 해요.');
  const edits: Edit[] = [];
  let code: string | null = null;
  if (value !== null) {
    if (prop.kind === 'choice') {
      code = `${prop.enum}.${value}`;
      edits.push(...importNames(scan, [prop.enum!]));
    } else if (prop.kind === 'emoji' && String(value).startsWith(':')) {
      code = `emoji(${quote(scan.source, String(value).replace(/:/g, ''))})`;
      edits.push(...importNames(scan, ['emoji'], 'discord-storyboard'));
    } else if (prop.kind === 'color') code = `0x${Number(value).toString(16).padStart(6, '0')}`;
    else code = typeof value === 'string' ? quote(scan.source, value) : String(value);
  }
  // The button of a callback takes emoji only as an object. As a builder of its own it takes them as everywhere else.
  if (prop.kind === 'emoji' && code !== null && chain.param) {
    if (unit.node.body?.extra?.parenthesized || unit.call?.slot !== 'accessory') throw new Refusal('이 버튼의 이모지는 코드에서 직접 정해 주세요.');
    edits.push({ start: unit.start, end: chain.root.end, text: 'new ButtonBuilder()' }, ...importNames(scan, ['ButtonBuilder']));
  }
  edits.push(...setCall(scan.source, chain, prop.method, code));
  // A link button has an address where the others have an ID and a next screen.
  if (prop.enum === 'ButtonStyle') {
    const was = chain.calls.some((c) => c.method === 'setURL');
    if (value === 'Link' && !was) {
      const gone = chain.calls.filter((c) => ['setCustomId', 'to'].includes(c.method));
      edits.push(...gone.map((c) => ({ start: c.start, end: c.end, text: '' })), { start: chain.end, end: chain.end, text: `.setURL('https://example.com')` });
    } else if (value !== 'Link' && was) {
      const url = chain.calls.find((c) => c.method === 'setURL')!;
      edits.push({ start: url.start, end: url.end, text: `.setCustomId('button-${Object.keys(world.scans).length}-${unit.index + 1}')` });
    }
  }
  return { file: unit.file, source: applyEdits(scan.source, edits) };
}
