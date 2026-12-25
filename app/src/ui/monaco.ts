import * as monaco from 'monaco-editor';
import { Colors } from '../engine/discord-web.ts';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

self.MonacoEnvironment = { getWorker: (_id, label) => (label === 'typescript' || label === 'javascript' ? new TsWorker() : new EditorWorker()) };

const ts = monaco.typescript;
ts.typescriptDefaults.setCompilerOptions({
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.NodeJs,
  allowNonTsExtensions: true,
  strict: true,
  noEmit: true,
  // Screens may use anything the language has, but there is no page or Node behind them.
  lib: ['esnext'],
});
ts.typescriptDefaults.setEagerModelSync(true);

/** The real type files of the builders, so completion knows every method. Loaded after the page is up. */
export async function loadTypes(): Promise<void> {
  const files = import.meta.glob(
    [
      '/node_modules/@discordjs/{builders,formatters,util}/dist/index.d.ts',
      '/node_modules/discord-api-types/{v10,globals}.d.ts',
      '/node_modules/discord-api-types/{payloads,rest,gateway,rpc,utils}/**/*.d.ts',
      '!/node_modules/discord-api-types/**/{v6,v8,v9}/**',
      '!/node_modules/discord-api-types/**/{v6,v8,v9}.d.ts',
    ],
    { query: '?raw', import: 'default' },
  ) as Record<string, () => Promise<string>>;
  await Promise.all(
    Object.entries(files).map(async ([path, load]) => {
      const at = path.replace('/dist/index.d.ts', '/index.d.ts');
      ts.typescriptDefaults.addExtraLib(await load(), `file://${at}`);
    }),
  );
  ts.typescriptDefaults.addExtraLib(DISCORD, 'file:///node_modules/discord.js/index.d.ts');
  ts.typescriptDefaults.addExtraLib(STORYBOARD, 'file:///node_modules/discord-storyboard/index.d.ts');
}

let screens: monaco.IDisposable | undefined;
/** Keeps `.to('...')` completing the screens that exist now. */
export function setScreenIds(ids: string[]): void {
  screens?.dispose();
  const union = ids.length ? ids.map((id) => JSON.stringify(id)).join(' | ') : 'never';
  screens = ts.typescriptDefaults.addExtraLib(`type ScreenId = ${union};\n`, 'file:///screen-ids.d.ts');
}

const TO = `
    /** 누르면 갈 화면이에요. 흐름도에만 쓰이고 디스코드로 보내는 내용에는 들어가지 않아요. */
    to(screen: ScreenId, when?: string): this;`;
const builder = (name: string, body: string) => `  interface ${name} {${body}\n  }`;

const WIDE = ['ButtonBuilder', 'StringSelectMenuOptionBuilder', 'StringSelectMenuBuilder', 'ModalBuilder', 'TextInputBuilder', 'UserSelectMenuBuilder', 'RoleSelectMenuBuilder', 'ChannelSelectMenuBuilder', 'MentionableSelectMenuBuilder'];
// As discord.js widens them: emoji as text, and data in its own spelling.
const wide = (name: string) => `export class ${name} extends B.${name} {
  constructor(data?: object);${name === 'ButtonBuilder' || name === 'StringSelectMenuOptionBuilder' ? '\n  setEmoji(emoji: string | { id?: string; name?: string; animated?: boolean }): this;' : ''}
}`;

const DISCORD = `import * as B from '@discordjs/builders';
${WIDE.map(wide).join('\n')}
export declare const Colors: Record<'${Object.keys(Colors).join("' | '")}', number>;
export type ColorResolvable = keyof typeof Colors | `+'`#${string}`'+` | number | readonly [number, number, number];
export function resolveColor(color: ColorResolvable): number;
export function parseEmoji(text: string): { animated: boolean; name: string; id?: string };
export * from '@discordjs/builders';
export * from '@discordjs/formatters';
export * from 'discord-api-types/v10';
declare module '@discordjs/builders' {
${[
  builder('ButtonBuilder', TO),
  builder('StringSelectMenuOptionBuilder', TO),
  builder('MenuActionItemBuilder', TO),
  ...['ModalBuilder', 'StringSelectMenuBuilder', 'UserSelectMenuBuilder', 'RoleSelectMenuBuilder', 'ChannelSelectMenuBuilder', 'MentionableSelectMenuBuilder'].map((name) => builder(name, TO)),
].join('\n')}
}
`;

const STORYBOARD = `export interface Screen { readonly title: string }
/** 화면 하나예요. 두 번째 값이 ModalBuilder면 입력창이 돼요. */
export function screen(title: string, built: object | object[], options?: {
  /** 누른 사람에게만 보여요. */
  ephemeral?: boolean;
}): Screen;
/** 명령을 쓰면 처음 보이는 화면을 정해요. 상황마다 다른 화면이면 여러 번 적어요. */
export function command(name: string, screen: ScreenId, when?: string): void;
/** 올려 둔 커스텀 이모지예요. */
export function emoji(name: string): string;
`;

// The same colours as the rest of the editor.
monaco.editor.defineTheme('storyboard-light', { base: 'vs', inherit: true, rules: [], colors: { 'editor.background': '#ffffff', 'editorGutter.background': '#ffffff', 'editorLineNumber.foreground': '#9a9fab', focusBorder: '#0b6fbd', 'editor.selectionBackground': '#b9d9f3', 'editor.inactiveSelectionBackground': '#cfe5f7' } });
monaco.editor.defineTheme('storyboard-dark', { base: 'vs-dark', inherit: true, rules: [], colors: { 'editor.background': '#1c1e23', 'editorGutter.background': '#1c1e23', 'editorLineNumber.foreground': '#6c717d', focusBorder: '#5ab0f2', 'editor.selectionBackground': '#28537a', 'editor.inactiveSelectionBackground': '#24466a' } });

export { monaco };
