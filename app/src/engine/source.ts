/** Reads builder code as text with positions, and works out the text edits that change it. */
import { parse, type ParserOptions } from '@babel/parser';

type Node = any;

export interface Range {
  start: number;
  end: number;
}

/** Where an argument puts its component. */
export type Slot = 'stack' | 'list' | 'accessory' | 'field' | 'array';

export interface Call {
  method: string;
  slot: Slot;
  args: Range[];
  /** `.method(...)`, from the end of what it is called on. */
  start: number;
  end: number;
  /** The whole statement, when the call is one: `view.addTextDisplayComponents(a);` */
  statement?: Range;
  /** The statement is the whole body of an `if` or a loop. */
  bare?: boolean;
}

/** One component written in the code: an argument of a builder call, or what a screen is made of. */
export interface Unit extends Range {
  id: string;
  file: string;
  node: Node;
  call?: Call;
  index: number;
}

export interface Edit extends Range {
  text: string;
}

export interface Scan {
  file: string;
  source: string;
  ast: Node;
  units: Unit[];
  /** The source with every unit wrapped in __at(id, ...), so the running code can say where a component came from. */
  marked: string;
}

/** Why a change was not made, in words for the person editing. */
export class Refusal extends Error {
  override name = 'Refusal';
}

const BLOCKS = ['Program', 'BlockStatement', 'SwitchCase', 'StaticBlock'];
const STACK = /^(add|set)(TextDisplay|ActionRow|Section|Separator|MediaGallery|File|Collapsible|Label)Components$/;
const FIELD = /^set(StringSelectMenu|UserSelectMenu|RoleSelectMenu|MentionableSelectMenu|ChannelSelectMenu|TextInput|FileUpload|Checkbox|CheckboxGroup|RadioGroup|ColorPicker)Component$/;

function slotOf(method: string): Slot | undefined {
  if (STACK.test(method)) return 'stack';
  if (method === 'addComponents' || method === 'setComponents') return 'list';
  if (/^set(Button|Thumbnail|OverflowMenu)Accessory$/.test(method)) return 'accessory';
  if (FIELD.test(method)) return 'field';
  return undefined;
}

const OPTIONS: ParserOptions = { sourceType: 'module', plugins: ['typescript'], createParenthesizedExpressions: false };
export const parseSource = (source: string): Node => parse(source, OPTIONS);

/** `(x as Y)!` and friends say nothing about what is built. */
function bare(node: Node): Node {
  while (node && ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression'].includes(node.type)) node = node.expression;
  return node;
}

export function walk(node: Node, parent: Node, visit: (node: Node, parent: Node) => void): void {
  if (!node || typeof node.type !== 'string') return;
  visit(node, parent);
  for (const key in node) {
    if (key === 'loc' || key === 'extra' || key.endsWith('Comments')) continue;
    const value = node[key];
    if (Array.isArray(value)) for (const child of value) walk(child, node, visit);
    else if (value && typeof value === 'object') walk(value, node, visit);
  }
}

/** Where `.method(...)` begins: after what it is called on, and after the parentheses around that. */
export function callStart(source: string, callee: Node): number {
  const { object, property } = callee;
  if (!object.extra?.parenthesized) return object.end;
  return object.end + source.slice(object.end, property.start).lastIndexOf(')') + 1;
}

export function scan(file: string, source: string): Scan {
  const ast = parseSource(source);
  const units: Unit[] = [];
  const add = (node: Node, index: number, call?: Call) =>
    units.push({ id: `${file}#${units.length}`, file, start: node.start, end: node.end, node, index, ...(call ? { call } : {}) });

  const holder = new Map<Node, Node>();
  walk(ast.program, null, (node, parent) => {
    if (node.type === 'ExpressionStatement') holder.set(node, parent);
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'screen') {
      const built = node.arguments[1];
      if (built?.type === 'ArrayExpression') {
        const items: Node[] = built.elements;
        if (items.some((e) => !e || e.type === 'SpreadElement')) return;
        const call: Call = { method: '', slot: 'array', args: items.map((e) => ({ start: e.start, end: e.end })), start: built.start, end: built.end };
        items.forEach((e, index) => add(e, index, call));
      } else if (built) add(built, 0);
      return;
    }
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || node.callee.computed) return;
    const method: string = node.callee.property.name;
    const slot = slotOf(method);
    if (!slot) return;
    const call: Call = {
      method,
      slot,
      args: node.arguments.map((a: Node) => ({ start: a.start, end: a.end })),
      start: callStart(source, node.callee),
      end: node.end,
      ...(parent?.type === 'ExpressionStatement' && bare(node.callee.object).type === 'Identifier'
        ? // `if (help) view.add(...)` has no braces, so taking the statement would make the next one conditional.
          { statement: { start: parent.start, end: parent.end }, ...(BLOCKS.includes(holder.get(parent)?.type) ? {} : { bare: true }) }
        : {}),
    };
    node.arguments.forEach((a: Node, index: number) => {
      if (a.type !== 'SpreadElement' && a.type !== 'ArrayExpression') add(a, index, call);
    });
  });

  // Inner wraps close before outer ones at the same position, and open after them.
  const marks = units.flatMap((u) => [
    { at: u.start, text: `__at(${JSON.stringify(u.id)}, (`, open: 1, size: u.end - u.start },
    { at: u.end, text: '))', open: 0, size: u.end - u.start },
  ]);
  marks.sort((a, b) => a.at - b.at || a.open - b.open || (a.open ? b.size - a.size : a.size - b.size));
  let marked = '';
  let at = 0;
  for (const m of marks) {
    marked += source.slice(at, m.at) + m.text;
    at = m.at;
  }
  return { file, source, ast, units, marked: marked + source.slice(at) };
}

export function applyEdits(source: string, edits: Edit[]): string {
  let out = '';
  let at = 0;
  for (const e of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (e.start < at) throw new Refusal('코드가 서로 겹쳐 있어서 여기서는 옮길 수 없어요.');
    out += source.slice(at, e.start) + e.text;
    at = e.end;
  }
  return out + source.slice(at);
}

// ---- moving -----------------------------------------------------------------

const spaceBefore = (source: string, at: number) => /\s*$/.exec(source.slice(0, at))![0];

/** The place just after the comma that follows `at`, or undefined when the list ends first. */
function afterComma(source: string, at: number, end: number): number | undefined {
  while (at < end) {
    if (source.startsWith('//', at)) at = source.indexOf('\n', at) < 0 ? end : source.indexOf('\n', at);
    else if (source.startsWith('/*', at)) at = source.indexOf('*/', at) + 2;
    else if (source[at] === ',') return at + 1;
    else at++;
  }
  return undefined;
}
/** Past a comment that ends the line: it is about what stands before it. */
const lineEnd = (source: string, at: number): number => at + (/^[ \t]*\/\/[^\n]*/.exec(source.slice(at))?.[0].length ?? 0);

/** Takes one argument out, with the comment above it or behind it. A call left with nothing goes too. */
export function removeArg(source: string, call: Call, index: number): Edit[] {
  const { args } = call;
  const arg = args[index]!;
  if (args.length > 1) {
    const next = args[index + 1];
    const before = args[index - 1];
    const start = before ? lineEnd(source, afterComma(source, before.end, arg.start) ?? before.end) : arg.start - leading(source, call, arg);
    if (next) return [{ start, end: lineEnd(source, afterComma(source, arg.end, next.start) ?? arg.end), text: '' }];
    // The last one: the comma before it has to go when none stood behind it.
    const comma = afterComma(source, before!.end, arg.start)! - 1;
    const own = afterComma(source, arg.end, call.end - 1);
    const end = lineEnd(source, own ?? arg.end);
    return own === undefined ? [{ start: comma, end: comma + 1, text: '' }, { start, end, text: '' }] : [{ start, end, text: '' }];
  }
  if (call.bare) return [{ ...call.statement!, text: '{}' }];
  if (call.statement) return [{ start: call.statement.start - spaceBefore(source, call.statement.start).length, end: call.statement.end, text: '' }];
  return [{ start: call.start, end: call.end, text: '' }];
}
/** Space and comments between the opening parenthesis and the first argument. */
function leading(source: string, call: Call, arg: Range): number {
  const head = source.slice(call.start, arg.start);
  return /(?:\s|\/\/[^\n]*(?:\n|$)|\/\*[^]*?\*\/)*$/.exec(head)![0].length;
}

/** Puts `text` into the chain as an argument of `method`, before or after the argument at `index`. */
export function insertBeside(source: string, call: Call, index: number, after: boolean, method: string, text: string): Edit[] {
  // discord.js types one call's rows by the first of them, so a row of another kind needs a call of its own.
  // And a chain with one call per line keeps to that, instead of growing one endless line.
  const lines = /^\s*/.exec(source.slice(call.start))![0].includes('\n');
  const apart = call.slot === 'stack' && (method === 'addActionRowComponents' || lines);
  const { args } = call;
  const beside = args[index]!;
  if (call.slot === 'array' || (call.method === method && !apart)) {
    const gap = args.length > 1 ? spaceBefore(source, args[1]!.start) || ' ' : ' ';
    return [after ? { start: beside.end, end: beside.end, text: `,${gap}${text}` } : { start: beside.start, end: beside.start, text: `${text},${gap}` }];
  }
  const gap = /^\s*/.exec(source.slice(call.start))![0];
  const piece = `${gap}.${method}(${text})`;
  const slot = index + (after ? 1 : 0);
  if (slot === 0) return [{ start: call.start, end: call.start, text: piece }];
  if (slot === args.length) return [{ start: call.end, end: call.end, text: piece }];
  return [{ start: args[slot - 1]!.end, end: args[slot]!.start, text: `)${piece}${gap}.${call.method}(` }];
}

/** Swaps one argument for one of another method, splitting the call when it holds more. */
export function replaceArg(source: string, call: Call, index: number, method: string, text: string): Edit[] {
  const { args } = call;
  if (call.slot === 'array') return [{ ...args[index]!, text }];
  const gap = /^\s*/.exec(source.slice(call.start))![0];
  const first = index === 0;
  const last = index === args.length - 1;
  const from = first ? call.start : args[index - 1]!.end;
  const to = last ? call.end : args[index + 1]!.start;
  return [{ start: from, end: to, text: `${first ? '' : ')'}${gap}.${method}(${text})${last ? '' : `${gap}.${call.method}(`}` }];
}

// ---- builder chains -----------------------------------------------------------

export interface ChainCall {
  method: string;
  args: Node[];
  start: number;
  end: number;
}

export interface Chain extends Range {
  /** In the order they are written. */
  calls: ChainCall[];
  root: Node;
  /** The parameter, when the chain is the body of `(button) => button.setLabel(...)`. */
  param?: string;
}

/** The `new X().a().b()` behind a node: written in place, in a callback, or in a const of the same file. */
export function chainOf(ast: Node, node: Node, depth = 0): Chain | undefined {
  node = bare(node);
  if (!node || depth > 5) return undefined;
  if (node.type === 'ArrowFunctionExpression' && node.body.type !== 'BlockStatement' && node.params[0]?.type === 'Identifier') {
    const chain = readChain(node.body);
    return chain?.root.type === 'Identifier' && chain.root.name === node.params[0].name ? { ...chain, param: node.params[0].name } : undefined;
  }
  if (node.type === 'Identifier') {
    const inits: Node[] = [];
    let assigned = 0;
    const use = node;
    walk(ast.program, null, (n) => {
      if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.id.name === node.name && n.init) inits.push(n.init);
      if (n.type === 'AssignmentExpression' && n.left.name === node.name) assigned++;
      // `button.setLabel(...)` on a line of its own: what it is in the end is spread over the file.
      if (n.type === 'ExpressionStatement' && readChain(n.expression)?.root.name === node.name) assigned++;
      // A parameter of the same name is another value.
      if (n.params && n.start <= use.start && n.end >= use.end && n.params.some((p: Node) => mentions(p, node.name))) assigned++;
    });
    return inits.length === 1 && !assigned ? chainOf(ast, inits[0], depth + 1) : undefined;
  }
  const chain = readChain(node);
  return chain?.root.type === 'NewExpression' ? chain : undefined;
}

function mentions(node: Node, name: string): boolean {
  let hit = false;
  walk(node, null, (n) => (hit ||= n.type === 'Identifier' && n.name === name));
  return hit;
}

function readChain(node: Node): Chain | undefined {
  node = bare(node);
  const calls: ChainCall[] = [];
  let at = node;
  while (at?.type === 'CallExpression' && at.callee.type === 'MemberExpression' && !at.callee.computed) {
    calls.unshift({ method: at.callee.property.name, args: at.arguments, start: at.callee.object.end + (at.callee.object.extra?.parenthesized ? at.callee.property.start - at.callee.object.end - 1 : 0), end: at.end });
    at = bare(at.callee.object);
  }
  return at && (at.type === 'NewExpression' || at.type === 'Identifier') ? { calls, root: at, start: node.start, end: node.end } : undefined;
}

export type Literal = { kind: 'value'; value: string | number | boolean } | { kind: 'enum'; name: string; member: string } | { kind: 'code'; code: string };

export function literal(source: string, node: Node): Literal {
  const n = bare(node);
  if (n.type === 'StringLiteral' || n.type === 'NumericLiteral' || n.type === 'BooleanLiteral') return { kind: 'value', value: n.value };
  if (n.type === 'TemplateLiteral' && !n.expressions.length) return { kind: 'value', value: n.quasis[0].value.cooked };
  if (n.type === 'MemberExpression' && n.object.type === 'Identifier' && !n.computed) return { kind: 'enum', name: n.object.name, member: n.property.name };
  return { kind: 'code', code: source.slice(node.start, node.end) };
}

/** Sets, adds or (with null) removes `.method(value)` on a chain. */
export function setCall(source: string, chain: Chain, method: string, code: string | null): Edit[] {
  const found = chain.calls.filter((c) => c.method === method);
  if (found.length > 1) throw new Refusal('같은 속성을 여러 번 정하고 있어서 코드에서 직접 고쳐야 해요.');
  const call = found[0];
  if (code === null) return call ? [{ start: call.start, end: call.end, text: '' }] : [];
  if (call) {
    const [first] = call.args;
    return first ? [{ start: first.start, end: first.end, text: code }] : [{ start: call.end - 1, end: call.end - 1, text: code }];
  }
  // A long chain has one call per line: follow it.
  const last = chain.calls.at(-1);
  const gap = last ? /^\s*/.exec(source.slice(last.start))![0] : '';
  return [{ start: chain.end, end: chain.end, text: `${gap}.${method}(${code})` }];
}

export function quote(source: string, value: string): string {
  if (value.includes('\n')) return `\`${value.replace(/[\\`]|\$\{/g, '\\$&')}\``;
  const mark = (source.match(/"/g)?.length ?? 0) > (source.match(/'/g)?.length ?? 0) ? '"' : "'";
  return mark + value.replace(/\\/g, '\\\\').replaceAll(mark, `\\${mark}`) + mark;
}

/** Makes sure names are imported. */
export function importNames(scan: Scan, names: Iterable<string>, from = 'discord.js'): Edit[] {
  const known = new Set<string>();
  let list: Node;
  for (const node of scan.ast.program.body) {
    if (node.type !== 'ImportDeclaration' || node.importKind === 'type') continue;
    for (const s of node.specifiers) known.add(s.local.name);
    if (node.source.value === from && node.specifiers.length && node.specifiers.every((s: Node) => s.type === 'ImportSpecifier')) list = node;
  }
  const missing = [...new Set(names)].filter((name) => !known.has(name));
  if (!missing.length) return [];
  if (!list) return [{ start: 0, end: 0, text: `import { ${missing.join(', ')} } from '${from}';\n` }];
  const last = list.specifiers.at(-1);
  const gap = list.specifiers.length > 1 ? spaceBefore(scan.source, last.start) || ' ' : ' ';
  return [{ start: last.end, end: last.end, text: missing.map((name) => `,${gap}${name}`).join('') }];
}

/** Names a piece of code takes from imports of discord.js in its own file. */
export function importedIn(scan: Scan, range: Range): { discord: string[]; other: string[] } {
  const discord = new Set<string>();
  const top = new Set<string>();
  for (const node of scan.ast.program.body) {
    if (node.type === 'ImportDeclaration') for (const s of node.specifiers) (node.source.value === 'discord.js' ? discord : top).add(s.local.name);
    if (node.type === 'VariableDeclaration') for (const d of node.declarations) if (d.id.type === 'Identifier') top.add(d.id.name);
    if (node.type === 'FunctionDeclaration') top.add(node.id.name);
  }
  const used = new Set<string>();
  walk(scan.ast.program, null, (node, parent) => {
    if (node.type !== 'Identifier' || node.start < range.start || node.end > range.end) return;
    if (parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) return;
    if (parent?.type === 'ObjectProperty' && parent.key === node && !parent.shorthand && !parent.computed) return;
    used.add(node.name);
  });
  return { discord: [...used].filter((n) => discord.has(n)), other: [...used].filter((n) => top.has(n)) };
}
