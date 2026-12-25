/** The project as MCP tools, so Claude can read and change what is open in the editor. */
import { readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { fileOf } from '../src/engine/names.ts';
import type { Op } from '../src/engine/project.ts';
import { Refusal } from '../src/engine/source.ts';
import { newMessage, newModal } from '../src/engine/starter.ts';
import type { Hub } from './hub.ts';
import { EMOJI_BYTES } from './store.ts';

const BY = 'claude';
const GUIDE = `Discord bot screens written as discord.js builder code, drawn live in the user's editor.
Files: screens/<id>.ts (one screen each, the file name is the ID), shared.ts (values several screens use), flow.ts (commands).
A screen: export default screen('Title', builder or [builders], { ephemeral?: true }). A ModalBuilder makes it a modal.
.to('screenId', 'when?') on a button, menu, option or modal says where it leads. command('/name', 'screenId', 'when?') in flow.ts is an entry point.
emoji('name') from 'discord-storyboard' writes an uploaded custom emoji.
Screens may import only 'discord.js', 'discord-storyboard' and '../shared'.
Every change shows up in the user's editor at once and is saved to disk. Changes answer with the problems the editor found after running the code.`;

const text = (value: unknown) => ({ content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

async function outcome(hub: Hub, said: string) {
  const seen = await hub.report();
  if (!seen) return text(`${said}\nNo editor is open, so the code has not been run. Ask the user to open the editor to see problems.`);
  if (!seen.current) return text(`${said}\nThe editor has not finished running this version yet. Call get_project to check again.`);
  const { problems } = seen.report;
  return text(problems.length ? `${said}\nProblems now:\n${problems.map((p) => `- ${p.level} ${p.file}${p.line ? `:${p.line}` : ''} ${p.message}`).join('\n')}` : `${said}\nNo problems.`);
}

function build(hub: Hub): McpServer {
  const server = new McpServer({ name: 'discord-storyboard', version: '0.1.0' }, { instructions: GUIDE });
  const { store } = hub;
  const id = z.string().describe('Screen ID, such as queue');
  const refused = (error: unknown) => {
    if (error instanceof Refusal) return { ...text(error.message), isError: true };
    throw error;
  };
  const change = async (op: Op, said: (r: { links?: number; unsure?: number }) => string) => {
    try {
      return await outcome(hub, said(store.change(op, BY)));
    } catch (error) {
      return refused(error);
    }
  };

  server.registerTool(
    'get_project',
    { description: 'Lists screens, commands, emoji and problems, and what the user is looking at now. Start here.', inputSchema: z.object({}), annotations: { readOnlyHint: true } },
    async () => {
      const seen = await hub.report();
      const { project } = store;
      return text({
        folder: store.dir,
        editorOpen: hub.editors > 0,
        upToDate: seen?.current ?? false,
        screens: project.order.map((s) => {
          const found = seen?.report.screens[s];
          return { id: s, file: fileOf(s), ...(found ? { title: found.title, kind: found.modal ? 'modal' : 'message', links: found.links, ...(found.stopped ? { stopped: true } : {}) } : {}) };
        }),
        emojis: Object.keys(project.emojis),
        deleted: project.trash.map((d) => d.id),
        problems: seen?.report.problems ?? [],
        user: { screen: seen?.report.current, selected: seen?.report.selected },
        flow: project.files['flow.ts'],
      });
    },
  );
  server.registerTool(
    'read_file',
    { description: 'Reads one file of the project. The last line of the answer gives its version, which write_file needs.', inputSchema: z.object({ file: z.string().describe('flow.ts, shared.ts or screens/<id>.ts') }), annotations: { readOnlyHint: true } },
    async ({ file }) => {
      const found = Object.hasOwn(store.project.files, file) ? store.project.files[file] : undefined;
      return found === undefined ? { ...text(`No file ${file}. Files: ${Object.keys(store.project.files).join(', ')}`), isError: true } : { content: [{ type: 'text' as const, text: found }, { type: 'text' as const, text: `version: ${store.versions[file]}` }] };
    },
  );
  server.registerTool(
    'edit_file',
    {
      description: 'Replaces one piece of text in a file. old_text must be there exactly once. Safer than write_file while the user is typing.',
      inputSchema: z.object({ file: z.string(), old_text: z.string().min(1), new_text: z.string() }),
    },
    async ({ file, old_text, new_text }) => {
      const now = Object.hasOwn(store.project.files, file) ? store.project.files[file]! : undefined;
      if (now === undefined) return { ...text(`No file ${file}.`), isError: true };
      const parts = now.split(old_text);
      if (parts.length !== 2) return { ...text(`old_text is in ${file} ${parts.length - 1} times. It must be there exactly once.`), isError: true };
      return change({ type: 'write', file, text: parts.join(new_text) }, () => `Changed ${file}.`);
    },
  );
  server.registerTool(
    'write_file',
    {
      description: 'Replaces the whole text of an existing file. Needs the version read_file gave, and is refused when the file has changed since. Use add_screen for a new one.',
      inputSchema: z.object({ file: z.string(), text: z.string(), version: z.number().int() }),
    },
    async ({ file, text: body, version }) =>
      Object.hasOwn(store.project.files, file) && store.versions[file] !== version
        ? { ...text(`${file} has changed since version ${version}. It is now version ${store.versions[file]}:\n${store.project.files[file]}`), isError: true }
        : (Object.hasOwn(store.project.files, file) ? change({ type: 'write', file, text: body }, () => `Wrote ${file}.`) : { ...text(`No file ${file}.`), isError: true }),
  );
  server.registerTool(
    'add_screen',
    {
      description: 'Adds a screen. Without code it starts from a template that works.',
      inputSchema: z.object({ id, title: z.string().optional(), kind: z.enum(['message', 'modal']).default('message'), code: z.string().optional(), after: z.string().optional().describe('Put it below this screen') }),
    },
    async ({ id: name, title = name, kind, code, after }) => {
      const quoted = title.replace(/[\\']/g, '\\$&').replace(/\s*\n\s*/g, ' ');
      const body = code ?? (kind === 'modal' ? newModal(quoted, name) : newMessage(quoted));
      return change({ type: 'add', id: name, text: body, ...(after ? { after } : {}) }, () => `Added ${fileOf(name)}.`);
    },
  );
  server.registerTool('rename_screen', { description: 'Renames a screen ID and every .to() and command() that names it.', inputSchema: z.object({ from: id, to: id }) }, ({ from, to }) =>
    change({ type: 'rename', from, to }, ({ links, unsure }) => `Renamed ${from} to ${to}. ${links} links followed.${unsure ? ` ${unsure} links are worked out in code and were left alone.` : ''}`),
  );
  server.registerTool('delete_screen', { description: 'Moves a screen to the deleted list. restore_screen brings it back.', inputSchema: z.object({ id }) }, ({ id: name }) =>
    change({ type: 'delete', id: name }, ({ links }) => `Deleted ${name}. ${links} links still point at it.`),
  );
  server.registerTool('restore_screen', { description: 'Brings a deleted screen back.', inputSchema: z.object({ id }) }, ({ id: name }) => change({ type: 'restore', id: name }, () => `Restored ${name}.`));
  server.registerTool('order_screens', { description: 'Sets the order of the screen list.', inputSchema: z.object({ order: z.array(z.string()) }) }, ({ order }) => change({ type: 'order', order }, () => 'Reordered.'));
  server.registerTool('export_bot_code', { description: 'Writes the screens as plain discord.js code (no .to(), screen() or emoji()) into the bot/ folder of the project.', inputSchema: z.object({}) }, async () => {
    try {
      return text(`Written to ${store.exportBot()}`);
    } catch (error) {
      return refused(error);
    }
  });
  server.registerTool('show_screen', { description: "Opens a screen in the user's editor.", inputSchema: z.object({ id }) }, async ({ id: name }) => {
    if (!store.project.order.includes(name)) return { ...text(`No screen ${name}.`), isError: true };
    if (!hub.editors) return { ...text('No editor is open.'), isError: true };
    hub.tell({ type: 'show', screen: name });
    return text(`Showing ${name}.`);
  });
  server.registerTool(
    'add_emoji',
    {
      description: `Adds a custom emoji from an image file on this computer (PNG, JPG, GIF or WEBP, up to ${EMOJI_BYTES / 1024}KB). Use it in code as emoji('name').`,
      inputSchema: z.object({ name: z.string().describe('Letters, digits and _, 2 to 32'), path: z.string().describe('Absolute path of the image') }),
    },
    async ({ name, path: at }) => {
      try {
        const info = statSync(at, { throwIfNoEntry: false });
        if (!info?.isFile()) throw new Refusal(`No file at ${at}.`);
        if (info.size > EMOJI_BYTES) throw new Refusal('The image is over 256KB.');
        store.addEmoji(name, readFileSync(at), BY);
        return text(`Added. Write it as emoji('${name}').`);
      } catch (error) {
        return refused(error);
      }
    },
  );
  return server;
}

export async function answerMcp(hub: Hub, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const server = build(hub);
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res);
}
