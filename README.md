# discord-storyboard

**English** | [한국어](README.ko.md)

Design the screens of a Discord bot from `discord.js` code, and see how every button leads to the next one. No bot has to run and nothing is sent to Discord.

![The editor: screens grouped by command on the left, code in the middle, and on the right a flow with lines from each button to the screen it opens](docs/editor.png)

- **The code is the source.** Write builders and the picture follows. Drag a component or change it in the panel, and the code changes.
- **Discord's limits, as you type.** Five buttons in a row, 80 characters on a label, 40 components in a message: what goes over, and every line that leads nowhere, is marked where it is.
- **Try it.** Press buttons and send forms in the simulator, and walk through the flow.
- **Take it to your bot.** Export plain `discord.js` code, or a zip of one command with how its screens connect.
- **Work with any AI agent.** Claude Code, Codex, Gemini, Cursor, Copilot, OpenCode: whatever speaks MCP can build screens, check them and look at pictures of them. Each agent has a cursor of its own that you can follow. A design skill comes with it.

It is still being made and is not on npm. The editor's interface is in Korean for now. Pictures are meant to be recognized as Discord, not to match it to the pixel.

## Start the editor

Needs Node.js 22.18 or later.

```bash
git clone https://github.com/mochilabs/discord-storyboard.git
```

```bash
cd discord-storyboard/app && npm install && npm run dev
```

Open `http://localhost:5190` and make a project. It can start with four example screens. Projects are plain folders under `projects/`, so any editor and git work with them too.

A screen is one file:

```ts
// screens/queue.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Queue', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### Queue'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('queue:add').setLabel('Add a song').setStyle(ButtonStyle.Primary).to('add'),
  )));
```

`.to('add')` says which screen the button opens. It exists only in the editor and is removed on export.

## Use it with an AI agent

The editor is also an MCP server, over Streamable HTTP. While it runs, add it to the tool you use:

| Tool | How |
|---|---|
| Claude Code | `claude mcp add --transport http storyboard http://localhost:5190/mcp` |
| Codex | `codex mcp add storyboard --url http://localhost:5190/mcp` |
| Gemini CLI | `gemini mcp add --transport http storyboard http://localhost:5190/mcp` |
| Antigravity | `agy mcp add --type http storyboard http://localhost:5190/mcp` |
| OpenCode | `opencode mcp add storyboard --url http://localhost:5190/mcp` |
| VS Code (Copilot) | `code --add-mcp '{"name":"storyboard","type":"http","url":"http://localhost:5190/mcp"}'` |
| Cursor | In `.cursor/mcp.json`, the same content as [.mcp.json](.mcp.json) |
| Anything else | An HTTP server at `http://localhost:5190/mcp`, no sign-in |

Tools that read `.mcp.json`, such as Claude Code, find it by themselves in this folder.

Then ask for what you want, such as "Make the screens for a /profile command". The tools explain themselves; [docs/mcp-guide.md](docs/mcp-guide.md) has the whole way of working, for an agent to read. The `discord-design` skill is in `.claude/skills/` and `.agents/skills/`, where most tools look. If yours has no skills, tell it to read `.claude/skills/discord-design/SKILL.md`.

## From JSON or code, without the editor

The library turns Components V2 JSON and the links between screens into one HTML file, and lists what is broken. It has no runtime dependencies.

```bash
npm install && npm run build
```

```bash
node dist/cli.js examples/queue.json -o out/queue.html
```

```ts
import { storyboard } from 'discord-storyboard';

const board = storyboard({
  screens: { queue: { title: 'Queue', message: queueView(sample) } }, // discord.js builders or JSON
  flows: [{ links: [{ from: '/queue', to: 'queue' }] }],
});
board.check(); // [{ level: 'error', rule: 'unknown-id', screen: 'queue', message: '...' }]
board.html();
```

The JSON format and every rule are described in the [Korean README](README.ko.md).

## Safety

The editor answers only the computer it runs on. `STORYBOARD_OPEN=1` opens it to every address, for a tunnel: then **anyone with the address can read and change your projects.**

Code of the screens, which may come from someone else's project file, runs in a worker without network access in the browser, and inside a separate WebAssembly engine without files or network on the server. To report a hole in this, see [SECURITY.md](SECURITY.md).

## Development

```bash
npm test
```

```bash
cd app && npm test && npm run test:browser
```

The browser tests drive an installed Chrome.

discord-storyboard is not made by or affiliated with Discord.

## License

[MIT](LICENSE)
