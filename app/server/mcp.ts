/** The project as MCP tools, so that any agent can read and change what is open in the editor. */
import { readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { fileOf } from '../src/engine/names.ts';
import { difference, merge, type Op } from '../src/engine/project.ts';
import type { AgentMove } from '../src/engine/protocol.ts';
import { Refusal } from '../src/engine/source.ts';
import { stages } from '../src/engine/stages.ts';
import { newMessage, newModal } from '../src/engine/starter.ts';
import { introduce, toolOf } from './clients.ts';
import type { Hub } from './hub.ts';
import type { Projects } from './projects.ts';
import { EMOJI_BYTES } from './store.ts';

const GUIDE = `Discord bot screens written as discord.js builder code, drawn live in the user's editor.
There can be several projects. get_project says which one the user has open; pass its name as project in every other call.
Files: screens/<id>.ts (one screen each, the file name is the ID), shared.ts (values several screens use), flow.ts (commands).
A screen: export default screen('Title', builder or [builders], { ephemeral?: true }). A ModalBuilder makes it a modal.
.to('screenId', 'when?') on a button, menu, option or modal says where it leads. command('/name', 'screenId', 'when?') in flow.ts is an entry point.
emoji('name') from 'discord-storyboard' writes an uploaded custom emoji.
Screens may import only 'discord.js', 'discord-storyboard' and '../shared'.
Every change shows up in the user's editor as you make it and is saved to disk. New components appear there one after another, with your cursor on each. Changes answer with the problems found after running the code. All of this works whether or not the user has the editor open.
The user sees a cursor with your name move to what you read and change. When several agents work at once, each passes its own agent name.`;

const EMPTY = 'The code is empty, so nothing was changed. If it came from a file, check that the file was written.';
const text = (value: unknown) => ({ content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

/** What the change did to the project. `file` is the one it was about: others may be in the middle of theirs. */
async function outcome(hub: Hub, said: string, file?: string) {
  const found = await hub.mind.look();
  // While screens are being made, most of what is wrong is that others are not there yet. One line says so.
  const missing = [...new Set(found.problems.flatMap((p) => p.missing ?? []))];
  const all = found.problems.filter((p) => !p.missing);
  // A change to what every screen uses can break any of them.
  const mine = (p: { file: string }) => !file?.startsWith('screens/') || p.file === file;
  const problems = all.filter(mine);
  const others = [...new Set(all.filter((p) => !mine(p)).map((p) => p.file))];
  if (others.length) said += `\nOther files have problems of their own: ${others.join(', ')}. get_project lists them.`;
  if (missing.length) said += `\nLinked to, but not made yet: ${missing.join(', ')}`;
  return text(problems.length ? `${said}\nProblems now:\n${problems.map((p) => `- ${p.level} ${p.file}${p.line ? `:${p.line}` : ''} ${p.message}`).join('\n')}` : `${said}\nNo ${missing.length ? 'other ' : ''}problems${others.length ? ` in ${file}` : ''}.`);
}

function build(projects: Projects, tool: string): McpServer {
  const server = new McpServer({ name: 'discord-storyboard', version: '0.1.0' }, { instructions: GUIDE });
  const project = z.string().describe('The name of the project, as get_project gives it');
  const id = z.string().describe('Screen ID, such as queue');
  const refused = (error: unknown) => {
    if (error instanceof Refusal) return { ...text(error.message), isError: true };
    throw error;
  };
  const agent = z.string().optional().describe('Your name, shown on your cursor in the editor, such as Designer. Leave it out when you work alone.');
  /** One line, and short enough to sit on a cursor. */
  const one = (name: string) => name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 24).trim();
  const named = (name: string | undefined) => one(name ?? '') || one(tool);
  const fail = (said: string) => ({ ...text(said), isError: true });
  /** Runs a tool on the project it names. */
  const within = <A extends { project: string }, R>(run: (hub: Hub, args: A) => R) => (args: A): R | ReturnType<typeof fail> => {
    const hub = projects.hub(args.project);
    return hub ? run(hub, args) : fail(`No project ${args.project}. Projects: ${projects.names.join(', ') || 'none'}`);
  };
  /**
   * Puts the rest of a file's new components in place one by one, with the cursor on each, so that people see a
   * screen being made rather than there all at once. What they type meanwhile is kept.
   */
  const grow = async (hub: Hub, name: string, act: AgentMove['act'], file: string, steps: string[]): Promise<void> => {
    const { store } = hub;
    const last = steps.at(-1)!;
    // Just long enough to be seen. The agent waits for this, so a screen takes about a second, however large.
    const pace = Math.max(50, Math.min(150, 1200 / steps.length));
    for (let i = 1; i < steps.length; i++) {
      if (hub.editors) await new Promise((r) => setTimeout(r, pace));
      const now = Object.hasOwn(store.project.files, file) ? store.project.files[file]! : undefined;
      if (now === undefined) throw new Refusal(`${file} was deleted while it was being written.`);
      const mine = now === steps[i - 1];
      const next = mine ? steps[i]! : merge(steps[i - 1]!, now, last);
      if (next === undefined) throw new Refusal(`The user changed the same lines of ${file} while it was being written, so it is only partly done. Read it again and add what is missing.`);
      const { start, text: put } = difference(now, next);
      store.change({ type: 'write', file, text: next }, `mcp:${name}`);
      void hub.agent({ name, act, file, start, end: start + put.length, done: true, step: [mine ? i : steps.length - 1, steps.length - 1] });
      if (!mine) return;
    }
  };
  const change = async (hub: Hub, who: string | undefined, op: Op, at: Omit<AgentMove, 'name' | 'done'>, after: string | undefined, said: (r: { links?: number; unsure?: number }) => string) => {
    const name = named(who);
    try {
      await hub.agent({ name, ...at }, true);
      const steps = op.type === 'add' ? stages('', op.text) : [];
      const done = hub.store.change(op.type === 'add' ? { ...op, text: steps[0]! } : op, `mcp:${name}`);
      void hub.agent({ name, act: at.act, ...(after ? { file: after } : {}), done: true });
      if (after) await grow(hub, name, at.act, after, steps);
      return await outcome(hub, said(done), after);
    } catch (error) {
      return refused(error);
    }
  };
  /**
   * Changes the text of a file. `next` works out the new text, or why not, and is asked again once the cursor
   * is there: the user may have typed in the meantime.
   */
  const rewrite = async (hub: Hub, who: string | undefined, file: string, next: (now: string) => { text: string } | { why: string }, said: string) => {
    const name = named(who);
    const { store } = hub;
    const now = () => (Object.hasOwn(store.project.files, file) ? store.project.files[file]! : undefined);
    const plan = (): { old: string; text: string } | { why: string } => {
      const old = now();
      if (old === undefined) return { why: `No file ${file}.` };
      const wanted = next(old);
      return 'why' in wanted ? wanted : { old, text: wanted.text };
    };
    const first = plan();
    if ('why' in first) return fail(first.why);
    if (file.startsWith('screens/') && !first.text.trim()) return fail(EMPTY);
    const { start, end } = difference(first.old, first.text);
    await hub.agent({ name, act: 'write', file, start, end }, true);
    const then = plan();
    if ('why' in then) return fail(then.why);
    try {
      const steps = file.startsWith('screens/') ? stages(then.old, then.text) : [then.text];
      const put = difference(then.old, steps[0]!);
      store.change({ type: 'write', file, text: steps[0]! }, `mcp:${name}`);
      void hub.agent({ name, act: 'write', file, start: put.start, end: put.start + put.text.length, done: true });
      await grow(hub, name, 'write', file, steps);
      return await outcome(hub, said, file);
    } catch (error) {
      return refused(error);
    }
  };

  server.registerTool(
    'get_project',
    {
      description: 'Lists screens, commands, emoji and problems of a project, and what the user is looking at now. Start here. Without a name it is the one the user has open.',
      inputSchema: z.object({ project: z.string().optional(), agent }),
      annotations: { readOnlyHint: true },
    },
    async ({ project: wanted, agent: who }) => {
      const { names, shown } = projects;
      const name = wanted ?? (shown.length === 1 ? shown[0] : names.length === 1 ? names[0] : undefined);
      if (name === undefined) return fail(names.length ? `${shown.length ? `Several projects are open: ${shown.join(', ')}.` : `No project is open. Projects: ${names.join(', ')}.`} Ask the user which one, and pass its name.` : 'There is no project yet. Make one with create_project.');
      const hub = projects.hub(name);
      if (!hub) return fail(`No project ${name}. Projects: ${names.join(', ') || 'none'}`);
      const { store } = hub;
      void hub.agent({ name: named(who), act: 'look' });
      const { screens, problems } = await hub.mind.look();
      const { current, selected } = hub.view;
      const { project: now } = store;
      return text({
        project: name,
        otherProjects: names.filter((n) => n !== name),
        folder: store.dir,
        editorOpen: hub.editors > 0,
        screens: now.order.map((s) => {
          const found = screens[s];
          return { id: s, file: fileOf(s), ...(found ? { title: found.title, kind: found.modal ? 'modal' : 'message', links: found.links, ...(found.stopped ? { stopped: true } : {}) } : {}) };
        }),
        emojis: Object.keys(now.emojis),
        deleted: now.trash.map((d) => d.id),
        problems,
        user: { screen: current, selected },
        flow: now.files['flow.ts'],
      });
    },
  );
  server.registerTool(
    'create_project',
    { description: 'Makes a new project. The user opens it from the list in the editor.', inputSchema: z.object({ name: z.string(), example: z.boolean().default(false).describe('Start with four example screens instead of none') }) },
    async ({ name, example }) => {
      try {
        return text(`Made ${projects.create(name.normalize('NFC').trim(), example ? 'example' : 'blank')}. The user can open it at /?project=${encodeURIComponent(name.normalize('NFC').trim())} to watch.`);
      } catch (error) {
        return refused(error);
      }
    },
  );
  server.registerTool(
    'read_file',
    { description: 'Reads one file of the project. The last line of the answer gives its version, which write_file needs.', inputSchema: z.object({ project, file: z.string().describe('flow.ts, shared.ts or screens/<id>.ts'), agent }), annotations: { readOnlyHint: true } },
    within(async (hub, { file, agent: who }) => {
      const { store } = hub;
      const found = Object.hasOwn(store.project.files, file) ? store.project.files[file] : undefined;
      if (found !== undefined) void hub.agent({ name: named(who), act: 'read', file });
      return found === undefined ? { ...text(`No file ${file}. Files: ${Object.keys(store.project.files).join(', ')}`), isError: true } : { content: [{ type: 'text' as const, text: found }, { type: 'text' as const, text: `version: ${store.versions[file]}` }] };
    }),
  );
  server.registerTool(
    'see_screen',
    {
      description: "Shows you a picture of one screen. Look at every screen you make or change. Without id it is the whole flow, to follow the lines; its text is small, and it needs the project open in the editor.",
      inputSchema: z.object({
        project,
        id: z.string().optional().describe('Screen ID, such as queue. Leave it out for the flow'),
        command: z.string().optional().describe('Only the flow of this command, such as /queue'),
        phone: z.boolean().optional().describe('As narrow as on a phone, where long text wraps'),
        menus: z.boolean().optional().describe('With select menus open, to see their options'),
        agent,
      }),
      annotations: { readOnlyHint: true },
    },
    within(async (hub, { id: screen, command, phone, menus, agent: who }) => {
      const { order } = hub.store.project;
      if (screen !== undefined && !order.includes(screen)) return fail(`No screen ${screen}. Screens: ${order.join(', ') || 'none'}`);
      void hub.agent({ name: named(who), act: 'see', ...(screen ? { file: fileOf(screen) } : {}) });
      const how = { ...(command ? { command } : {}), ...(phone ? { phone } : {}), ...(menus ? { menus } : {}) };
      let shot: { png: Buffer; width: number; height: number; missed: number } | undefined;
      if (screen) {
        shot = await hub.picture(screen, how);
        if (!shot) return fail(`${screen} has never been drawn: ${hub.mind.errors[fileOf(screen)]?.message ?? 'its code did not run'}`);
      } else {
        const drawn = await hub.shootFlow(command);
        if (!drawn.shot) return fail(drawn.why ?? 'The picture could not be made.');
        shot = { ...drawn.shot, png: Buffer.from(drawn.shot.png, 'base64') };
      }
      void hub.agent({ name: named(who), act: 'see', ...(screen ? { file: fileOf(screen) } : {}), done: true, shot: { id: hub.keep(shot.png), width: shot.width, height: shot.height, ...how } });
      const said = [
        screen ? `${screen}${phone ? ', as on a phone' : ''}` : `The flow${command ? ` of ${command}` : ''}`,
        ...(screen && hub.mind.errors[fileOf(screen)] ? ['The code of this screen stops with an error. This is how it looked before that.'] : []),
        ...(screen && !hub.workshop.korean ? ['This computer has no Korean font that could be found, so Korean text may show as empty boxes here. People see it properly. Noto Sans CJK KR would fix it.'] : []),
        ...(shot.missed ? [`${shot.missed} pictures from the web could not be read and are gray here. People may still see them.`] : []),
      ];
      return { content: [{ type: 'image' as const, data: shot.png.toString('base64'), mimeType: 'image/png' }, { type: 'text' as const, text: said.join('\n') }] };
    }),
  );
  server.registerTool(
    'edit_file',
    {
      description: 'Replaces one piece of text in a file. old_text must be there exactly once. Safer than write_file while the user is typing.',
      inputSchema: z.object({ project, file: z.string(), old_text: z.string().min(1), new_text: z.string(), agent }),
    },
    within((hub, { file, old_text, new_text, agent: who }) =>
      rewrite(
        hub,
        who,
        file,
        (now) => {
          const parts = now.split(old_text);
          return parts.length === 2 ? { text: parts.join(new_text) } : { why: `old_text is in ${file} ${parts.length - 1} times. It must be there exactly once.` };
        },
        `Changed ${file}.`,
      ),
    ),
  );
  server.registerTool(
    'write_file',
    {
      description: 'Replaces the whole text of an existing file. Needs the version read_file gave, and is refused when the file has changed since. Use add_screen for a new one.',
      inputSchema: z.object({ project, file: z.string(), text: z.string(), version: z.number().int(), agent }),
    },
    within((hub, { file, text: body, version, agent: who }) =>
      rewrite(
        hub,
        who,
        file,
        (now) => (hub.store.versions[file] === version ? { text: body } : { why: `${file} has changed since version ${version}. It is now version ${hub.store.versions[file]}:\n${now}` }),
        `Wrote ${file}.`,
      ),
    ),
  );
  server.registerTool(
    'add_screen',
    {
      description: 'Adds one screen. Its components appear one after another in front of the user. Make one, look at it and put it right before you add the next. Without code it starts from a template that works.',
      inputSchema: z.object({ project, id, title: z.string().optional(), kind: z.enum(['message', 'modal']).default('message'), code: z.string().optional(), after: z.string().optional().describe('Put it below this screen'), agent }),
    },
    within(async (hub, { id: name, title = name, kind, code, after, agent: who }) => {
      if (code !== undefined && !code.trim()) return fail(EMPTY);
      const quoted = title.replace(/[\\']/g, '\\$&').replace(/\s*\n\s*/g, ' ');
      const body = code ?? (kind === 'modal' ? newModal(quoted, name) : newMessage(quoted));
      return change(hub, who, { type: 'add', id: name, text: body, ...(after ? { after } : {}) }, { act: 'add', ...(after ? { file: fileOf(after) } : {}) }, fileOf(name), () => `Added ${fileOf(name)}.`);
    }),
  );
  server.registerTool('rename_screen', { description: 'Renames a screen ID and every .to() and command() that names it.', inputSchema: z.object({ project, from: id, to: id, agent }) }, within((hub, { from, to, agent: who }) =>
    change(hub, who, { type: 'rename', from, to }, { act: 'rename', file: fileOf(from) }, fileOf(to), ({ links, unsure }) => `Renamed ${from} to ${to}. ${links} links followed.${unsure ? ` ${unsure} links are worked out in code and were left alone.` : ''}`),
  ));
  server.registerTool('delete_screen', { description: 'Moves a screen to the deleted list. restore_screen brings it back.', inputSchema: z.object({ project, id, agent }) }, within((hub, { id: name, agent: who }) =>
    change(hub, who, { type: 'delete', id: name }, { act: 'delete', file: fileOf(name) }, undefined, ({ links }) => `Deleted ${name}. ${links} links still point at it.`),
  ));
  server.registerTool('restore_screen', { description: 'Brings a deleted screen back.', inputSchema: z.object({ project, id, agent }) }, within((hub, { id: name, agent: who }) => change(hub, who, { type: 'restore', id: name }, { act: 'restore' }, fileOf(name), () => `Restored ${name}.`)));
  server.registerTool('order_screens', { description: 'Sets the order of the screen list.', inputSchema: z.object({ project, order: z.array(z.string()), agent }) }, within((hub, { order, agent: who }) => change(hub, who, { type: 'order', order }, { act: 'order' }, undefined, () => 'Reordered.')));
  server.registerTool('export_bot_code', { description: 'Writes the screens as plain discord.js code (no .to(), screen() or emoji()) into the bot/ folder of the project.', inputSchema: z.object({ project, agent }) }, within(async (hub, { agent: who }) => {
    void hub.agent({ name: named(who), act: 'export' });
    try {
      return text(`Written to ${hub.store.exportBot()}`);
    } catch (error) {
      return refused(error);
    }
  }));
  server.registerTool('show_screen', { description: "Opens a screen in the user's editor.", inputSchema: z.object({ project, id, agent }) }, within(async (hub, { id: name, agent: who }) => {
    if (!hub.store.project.order.includes(name)) return { ...text(`No screen ${name}.`), isError: true };
    if (!hub.editors) return { ...text('No editor is open.'), isError: true };
    void hub.agent({ name: named(who), act: 'show', file: fileOf(name) });
    hub.tell({ type: 'show', screen: name });
    return text(`Showing ${name}.`);
  }));
  server.registerTool(
    'add_emoji',
    {
      description: `Adds a custom emoji from an image file on this computer (PNG, JPG, GIF or WEBP, up to ${EMOJI_BYTES / 1024}KB). Use it in code as emoji('name').`,
      inputSchema: z.object({ project, name: z.string().describe('Letters, digits and _, 2 to 32'), path: z.string().describe('Absolute path of the image'), agent }),
    },
    within(async (hub, { name, path: at, agent: who }) => {
      void hub.agent({ name: named(who), act: 'emoji' });
      try {
        const info = statSync(at, { throwIfNoEntry: false });
        if (!info?.isFile()) throw new Refusal(`No file at ${at}.`);
        if (info.size > EMOJI_BYTES) throw new Refusal('The image is over 256KB.');
        hub.store.addEmoji(name, readFileSync(at), `mcp:${named(who)}`);
        return text(`Added. Write it as emoji('${name}').`);
      } catch (error) {
        return refused(error);
      }
    }),
  );
  return server;
}

export async function answerMcp(projects: Projects, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const server = build(projects, toolOf(req));
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res);
  // Every request stands alone, so what a tool says of itself at the start is remembered.
  introduce(req, server.server.getClientVersion());
}
