/** Everything about one command in one zip, for an agent or a person to build into the real bot. */
import { botCode, NO_ID } from './botcode.ts';
import type { Part } from './change.ts';
import { NAMES, typeOf } from './inspect.ts';
import { SHARED, fileOf } from './names.ts';
import { findRefs, type Project } from './project.ts';
import type { Command, ScreenResult } from './run.ts';
import { Refusal } from './source.ts';

/** The screens a command leads to, nearest first. */
export function reachable(name: string, commands: Command[], screens: Record<string, ScreenResult>): string[] {
  const found = [...new Set(commands.filter((c) => c.name === name).map((c) => c.to))];
  for (const id of found) for (const { to } of screens[id]?.links ?? []) if (!found.includes(to)) found.push(to);
  return found;
}

interface Way {
  from: string;
  to: string;
  how: 'command' | 'press' | 'submit';
  customId?: string;
  option?: string;
  label?: string;
  type?: string;
  when?: string;
}

function partWith(tree: Part, customId: string): Part | undefined {
  for (const value of Object.values(tree))
    for (const child of Array.isArray(value) ? value : [value]) {
      if (!child || typeof child !== 'object') continue;
      const hit = child.custom_id === customId ? child : partWith(child, customId);
      if (hit) return hit;
    }
  return undefined;
}

export interface Bundle {
  files: Record<string, string>;
  /** Uploaded emoji the code uses, to be added from the server. */
  emojis: string[];
}

export function bundle(name: string, project: Project, commands: Command[], screens: Record<string, ScreenResult>): Bundle {
  const calls = commands.filter((c) => c.name === name);
  if (!calls.length) throw new Refusal(`${name} 명령이 없어요.`);
  const ids = reachable(name, commands, screens);
  const missing = ids.filter((id) => !project.order.includes(id));
  if (missing.length) throw new Refusal(`${missing.join(', ')} 화면이 없어서 내보낼 수 없어요. 화면을 만들거나 연결을 고쳐 주세요.`);

  const files: Record<string, string> = {};
  for (const id of ids) files[fileOf(id)] = botCode(fileOf(id), project.files[fileOf(id)]!, project.emojis, { mark: true });
  const shared = Object.values(files).some((code) => /['"]\.\.\/shared(\.[jt]s)?['"]/.test(code));
  if (shared) files[SHARED] = botCode(SHARED, project.files[SHARED]!, project.emojis, { mark: true });
  const emojis = [...new Set(Object.keys(files).flatMap((file) => findRefs(project.files[file]!, 'emoji').refs.map((r) => r.id)))].filter((e) => Object.hasOwn(project.emojis, e));

  const ways: Way[] = calls.map((c) => ({ from: name, to: c.to, how: 'command', ...(c.when ? { when: c.when } : {}) }));
  for (const id of ids)
    for (const link of screens[id]?.links ?? []) {
      const part = link.press ? partWith(screens[id]!.tree, link.press) : undefined;
      const option = link.option === undefined ? undefined : part?.options?.find((o: any) => o.value === link.option)?.label;
      const label = [part?.label ?? part?.placeholder ?? part?.emoji?.name, option].filter(Boolean).join(' > ');
      ways.push({
        from: id,
        to: link.to,
        how: link.submit ? 'submit' : 'press',
        ...(link.press ? { customId: link.press } : link.submit && screens[id]!.tree.custom_id ? { customId: screens[id]!.tree.custom_id } : {}),
        ...(link.option === undefined ? {} : { option: link.option }),
        ...(label ? { label } : {}),
        ...(part?.type ? { type: typeOf(part.type) } : link.submit ? { type: 'Modal' } : {}),
        ...(link.when ? { when: link.when } : {}),
      });
    }
  /** Buttons that lead nowhere here still need the bot to do something. */
  const idle = ids.flatMap((id) => {
    const out: Array<{ screen: string; customId: string; label: string; type: string }> = [];
    const look = (p: any) => {
      if (!p || typeof p !== 'object') return;
      if ([2, 3, 5, 6, 7, 8, 26].includes(p.type) && p.custom_id && !p.disabled && !ways.some((w) => w.from === id && w.customId === p.custom_id))
        out.push({ screen: id, customId: p.custom_id, label: p.label ?? p.placeholder ?? p.emoji?.name ?? '', type: NAMES[p.type] ?? '' });
      for (const v of Object.values(p)) for (const c of Array.isArray(v) ? v : [v]) look(c);
    };
    if (screens[id] && !screens[id].modal) look(screens[id].tree);
    return out;
  });

  files['flow.json'] = `${JSON.stringify(
    { command: name, screens: Object.fromEntries(ids.map((id) => [id, { title: screens[id]?.title ?? id, file: fileOf(id), kind: screens[id]?.modal ? 'modal' : 'message', ephemeral: screens[id]?.ephemeral ?? false }])), links: ways, unlinked: idle },
    null,
    2,
  )}\n`;
  files['README.md'] = guide(name, ids, ways, idle, screens, { shared, unregistered: emojis.filter((e) => !project.emojis[e]!.id) });
  return { files, emojis };
}

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const code = (text: string) => `\`${cell(text)}\``;

function guide(name: string, ids: string[], ways: Way[], idle: Array<{ screen: string; customId: string; label: string; type: string }>, screens: Record<string, ScreenResult>, { shared, unregistered }: { shared: boolean; unregistered: string[] }): string {
  const table = (head: string[], rows: string[][]) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
  const kind = (id: string) => (screens[id]?.modal ? '입력창(modal)' : screens[id]?.ephemeral ? '메시지, 나만 보임(ephemeral)' : '메시지');
  const how = (w: Way) =>
    w.how === 'command' ? '명령 실행' : w.how === 'submit' ? `입력창 제출${w.customId ? ` ${code(w.customId)}` : ''}` : `${w.type ?? '부품'} ${code(w.customId ?? '')}${w.option === undefined ? '' : `, 값 ${code(w.option)}`}`;
  return `# ${name}

discord.js 봇에 \`${name}\` 명령을 넣기 위한 화면 코드와 연결 정보예요. 화면은 discord-storyboard에서 만들었고, 같은 연결 정보가 \`flow.json\`에도 있어요.

## 화면

${table(['ID', '제목', '종류', '파일'], ids.map((id) => [code(id), cell(screens[id]?.title ?? ''), kind(id), code(fileOf(id))]))}

각 파일은 화면을 \`export default\`로 내보내요. discord.js의 Components V2 빌더이거나, 빌더 여러 개를 담은 배열이에요.

## 연결

${table(['어디서', '무엇을 하면', '보이는 글자', '상황', '어디로'], ways.map((w) => [code(w.from), how(w), cell(w.label ?? ''), cell(w.when ?? ''), code(w.to)]))}
${idle.length ? `\n## 갈 화면이 정해지지 않은 부품\n\n누르면 무엇을 할지 봇에서 정해야 해요.\n\n${table(['화면', '부품', '보이는 글자'], idle.map((i) => [code(i.screen), `${i.type} ${code(i.customId)}`, cell(i.label)]))}\n` : ''}
## 봇에 넣는 방법

1. \`screens/\`${shared ? '와 `shared.ts`' : ''}를 봇 프로젝트에 넣으세요. 화면에 바뀌는 값이 있으면, 상수를 함수로 바꿔 값을 받게 하세요.
2. 메시지는 \`flags: MessageFlags.IsComponentsV2\`와 \`components: [화면]\`으로 보내세요. 배열을 내보내는 화면은 \`components: 화면\`이에요. "나만 보임"이면 \`MessageFlags.Ephemeral\`도 더하세요.
3. 버튼과 메뉴는 위 표의 \`custom_id\`로 구분해 처리하세요. 다음 화면이 메시지면 \`interaction.update()\`로 바꾸고, 보이는 범위가 다르면 \`interaction.reply()\`로 새로 답하세요. 입력창이면 \`interaction.showModal()\`을 쓰세요.
4. 입력창 제출은 \`isModalSubmit()\`에서 입력창의 \`custom_id\`로 받으세요.
5. "상황"이 적힌 연결은 봇이 조건을 확인해 갈 화면을 골라야 해요.
${shared ? '\n`shared.ts`의 값은 화면을 그려 보려고 넣은 예시예요. 실제 데이터로 바꾸세요.\n' : ''}${unregistered.length ? `\n## 이모지\n\n아직 디스코드에 없는 이모지예요. \`emojis/\`의 그림을 봇의 앱 이모지로 올리고, 코드의 \`${NO_ID}\`를 받은 ID로 바꾸세요.\n\n${unregistered.map((e) => `- ${code(e)}`).join('\n')}\n` : ''}`;
}

// ---- zip ------------------------------------------------------------------------

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip without compression: a few text files do not need any, and nothing else has to be shipped for it. */
export function zip(files: Record<string, string | Uint8Array>, date = new Date()): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const parts: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const path = text.encode(name);
    const data = typeof content === 'string' ? text.encode(content) : content;
    // What the local and the central header share: version, UTF-8 names, stored, time, sum and sizes.
    const same = new DataView(new ArrayBuffer(26));
    [20, 0x0800, 0, time, day].forEach((v, i) => same.setUint16(i * 2, v, true));
    [crc32(data), data.length, data.length].forEach((v, i) => same.setUint32(10 + i * 4, v, true));
    same.setUint16(22, path.length, true);
    const local = new Uint8Array(30 + path.length);
    local.set([0x50, 0x4b, 3, 4]);
    local.set(new Uint8Array(same.buffer), 4);
    local.set(path, 30);
    const central = new Uint8Array(46 + path.length);
    central.set([0x50, 0x4b, 1, 2, 20, 0]);
    central.set(new Uint8Array(same.buffer), 6);
    new DataView(central.buffer).setUint32(42, at, true);
    central.set(path, 46);
    parts.push(local, data);
    list.push(central);
    at += local.length + data.length;
  }
  const size = list.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, list.length, true);
  end.setUint16(10, list.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let to = 0;
  for (const part of [...parts, ...list, new Uint8Array(end.buffer)]) {
    out.set(part, to);
    to += part.length;
  }
  return out;
}
