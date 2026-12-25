/** The same code for a real bot: only discord.js, without what only this editor knows. */
import { SHARED, idOf } from './names.ts';
import type { Project } from './project.ts';
import { applyEdits, callStart, parseSource, quote, Refusal, walk, type Edit } from './source.ts';

/** Stands where the ID goes of an emoji that is not on Discord yet. */
export const NO_ID = 'EMOJI_ID';

export function botCode(file: string, source: string, emojis: Project['emojis'], { mark = false } = {}): string {
  let ast: any;
  try {
    ast = parseSource(source);
  } catch {
    throw new Refusal(`${idOf(file) ?? file}: 코드 오류를 먼저 고쳐 주세요.`);
  }
  const edits: Edit[] = [];
  const cut = (start: number, end: number, text = '') => edits.push({ start, end, text });
  let note = '';

  for (const node of ast.program.body) {
    if (node.type !== 'ImportDeclaration' || node.source.value !== 'discord-storyboard') continue;
    const rest = /^[ \t]*\r?\n?/.exec(source.slice(node.end))![0].length;
    cut(node.start, node.end + rest);
  }
  walk(ast.program, null, (node: any) => {
    if (node.type !== 'CallExpression') return;
    const { callee } = node;
    if (callee.type === 'MemberExpression' && !callee.computed && callee.property.name === 'to') cut(callStart(source, callee), node.end);
    if (callee.type !== 'Identifier') return;
    if (callee.name === 'screen' && node.arguments[1]) {
      const [, built, options] = node.arguments;
      cut(node.start, built.start);
      cut(built.end, node.end);
      const hidden = options?.properties?.some((p: any) => p.key?.name === 'ephemeral' && p.value?.value === true);
      if (hidden) note = '// 나만 보이는 메시지예요. 보낼 때 flags에 MessageFlags.Ephemeral을 넣으세요.\n';
    }
    if (callee.name === 'emoji') {
      const name = node.arguments[0]?.type === 'StringLiteral' ? node.arguments[0].value : undefined;
      if (name === undefined) throw new Refusal(`${idOf(file) ?? file}: emoji() 안의 이름을 글자로 바로 적어야 내보낼 수 있어요.`);
      const found = Object.hasOwn(emojis, name) ? emojis[name] : undefined;
      if (!found?.id && !(found && mark)) throw new Refusal(`${name} 이모지의 디스코드 ID가 없어요. 이모지를 눌러 ID를 먼저 정해 주세요.`);
      cut(node.start, node.end, quote(source, `<${found.animated ? 'a' : ''}:${name}:${found.id ?? NO_ID}>`));
    }
  });
  // A .to() inside a .to() is gone with the outer one.
  const outer = edits.filter((e) => !edits.some((o) => o !== e && o.start <= e.start && o.end >= e.end && o.end - o.start > e.end - e.start));
  const code = note + applyEdits(source, outer).trimStart();
  try {
    parseSource(code);
  } catch {
    // Better nothing than code that does not run.
    throw new Refusal(`${idOf(file) ?? file}: 이 코드는 자동으로 정리할 수 없어요. .to()를 부르는 모양을 단순하게 바꿔 주세요.`);
  }
  return code;
}

/** Every screen, and shared.ts when one of them uses it. */
export function allBotCode({ order, files, emojis }: Project): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of order) out[`screens/${id}.ts`] = botCode(`screens/${id}.ts`, files[`screens/${id}.ts`]!, emojis);
  if (Object.values(out).some((code) => /['"]\.\.\/shared(\.[jt]s)?['"]/.test(code))) out[SHARED] = botCode(SHARED, files[SHARED]!, emojis);
  return out;
}
