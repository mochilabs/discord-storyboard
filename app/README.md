# The editor

Make the screens of a Discord bot from `discord.js` builder code, and see and change the flow between them as a picture. The interface is in Korean for now; the names in it are given here in both languages.

```bash
npm install
```

```bash
npm run dev
```

`http://localhost:5190` shows the list of projects. To run it without Vite, `npm run build` and then `npm start`.

## Projects

- **Opening and closing:** pick one from the list. The project's name at the top left of the editor leads to other projects and closes this one. Every project has its own address (`/?project=name`), so several can be open in several windows.
- **Folders:** a project is a folder in `projects/`. An older `workspace/` is listed too. Deleted projects are moved to `projects/.deleted/`.
- **`.dstory` files:** a whole project as one file, emoji included, to keep or to send. Drop one on the list or the editor and it opens as a new project. It never replaces the one that is open.
- **Another folder:** set `STORYBOARD_DIR` to a folder of projects. Set it to the folder of a single project, such as one inside your bot's repository, and only that one opens.

## The list of screens

With two or more commands, screens are grouped by command. Each is under the command that gets to it soonest, and those that several commands open themselves, such as a refusal, have a group of their own. The groups follow when the flow changes. Click a command to fold it, right-click it to see only its flow. The three dots next to 화면 (Screens) fold everything or show the plain list.

## Opening it to a tunnel

The editor answers only the computer it runs on. `STORYBOARD_OPEN=1` opens it to every address. For `npm run dev` it can also be in `app/.env.local`. **Then anyone who knows the address can read and change the projects.**

## Code

```ts
// screens/queue.ts: the file name is the ID of the screen
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { emoji, screen } from 'discord-storyboard';

export default screen('Queue', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### Queue'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('queue:add').setLabel('Add a song').setStyle(ButtonStyle.Primary).to('add'),
  )));
```

| Only in the editor | What it does |
|---|---|
| `screen(title, builder, { ephemeral })` | One screen. With a `ModalBuilder` it is a modal |
| `.to('screen', 'when')` | The screen that a button, menu, option or modal leads to |
| `command('/name', 'screen', 'when')` | An entry point, in `flow.ts` |
| `emoji('name')` | A custom emoji you have added |

A screen may import only `discord.js`, `discord-storyboard` and `../shared`. 내보내기 (Export) takes out everything in this table and leaves plain `discord.js`. The zip of a command has the code of its screens, how they connect (`flow.json`) and how to put them into a bot (`README.md`).

모든 흐름을 PDF로 저장 (Save all flows as PDF), in the same menu, opens the print window of the browser with one page for each command. Choose saving as PDF there. The pages are as large as the flows, so do not pick a paper size.

## Keys

| Key | What it does |
|---|---|
| Ctrl+P | Go to a screen by its name, title or the text on its buttons |
| Alt+N | New screen |
| Alt+W, Alt+Shift+T | Close a tab, open it again |
| Alt+[, Alt+] | Previous tab, next tab |
| Alt+V, Ctrl+B | Switch between this screen and the whole flow, show or hide the list |
| F2, Delete | Rename or delete in the list. F2 also works inside `.to()` in the code |
| Drag with the space bar or the wheel button, Ctrl+wheel | Move the picture, change its size |

## With an AI agent (MCP)

While the editor runs, its MCP tools are at `http://localhost:5190/mcp`. The [README](../README.md#use-it-with-an-ai-agent) has how to add it to Claude Code, Codex, Gemini CLI, Antigravity, OpenCode, VS Code, Cursor and others.

- **Which project:** an agent works on the one that is open in the editor. If several are open, it has to say which.
- **Problems:** the server runs the code itself and answers every change with what is wrong. **No editor window has to be open.** If one is, you see the screens being made.
- **Cursors:** a cursor with the agent's name goes to what it reads and changes. Without a name of its own it carries the name of the tool (Claude, Codex, Gemini and so on). Components appear one after another. If you only watch, the picture goes along with the agent; press anything and it stops.
- **The panel:** 에이전트 (Agents) at the top opens a panel with what every agent does, how far it is and what it did before. 따라가기 (Follow) goes along with one of them. To tell several agents apart, have each pass a name of its own as `agent`.
- **Pictures:** `see_screen` gives the agent a picture of a screen, also as wide as a phone or with its menus open. The server draws it with [takumi](https://takumi.kane.tw), without a browser. Only the picture of a whole flow needs an open editor window, because a browser lays out its lines. The screen lights up when its picture is taken, and the last 40 pictures can be opened from the panel. For Korean text the computer needs a Korean font, such as Noto Sans CJK KR.
- **The skill:** `discord-design`, in `.claude/skills/` and `.agents/skills/`, tells an agent in which order to design screens and what to check, with samples to start from.

## Where the code of the screens runs

The code of a project someone sent you is theirs. In the browser it runs in a worker without network access, and on the server in a separate JavaScript engine compiled to WebAssembly (QuickJS). It cannot reach files, the network or Node, and it is stopped after 2 seconds or when it takes too much memory. Pictures from the web are fetched by the server only over https and only from public addresses.

## Tests

```bash
npm test
```

```bash
npm run test:browser
```

The second one uses the editor by hand, in an installed Chrome. It has a server and projects of its own, so an open editor is left alone.
