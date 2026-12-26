# discord-storyboard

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

Open `http://localhost:5190` and make a project. It can start with four example screens. Projects are plain folders under `projects/`, so any editor and git work with them too. [app/README.md](app/README.md) has the rest: keys, project files, tunnels.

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

Without `flows` you get the screens only, and with them a flow. Problems are listed in the terminal and at the top of the page, and errors make the exit code 1.

```jsonc
{
  "title": "Title of the page",
  "options": {
    "lang": "en",                          // or "ko"
    "timeZone": "Asia/Seoul",              // "UTC" when left out
    "names": { "users": { "123": "minji" }, "roles": {}, "channels": {} },
    "emoji": { "repeat": "./repeat.png" }, // by name or ID. Otherwise loaded from Discord
    "media": { "cover.jpg": "./cover.jpg" }, // attachment://cover.jpg
    "app": { "name": "My bot", "avatar": "./avatar.png" }
  },
  "screens": {
    "queue": { "title": "Queue", "message": [ /* components */ ], "ephemeral": true },
    "move":  { "title": "Move a song", "modal": { "title": "Move a song", "components": [] } }
  },
  "flows": [{
    "title": "Tidying the queue",
    "start": "/queue",
    "links": [
      { "from": "/queue", "to": "queue", "main": true },
      { "from": "queue", "press": "queue:move", "option": "number", "to": "move" },
      { "from": "move", "submit": true, "to": "queue" },
      { "from": "queue", "when": "nothing in it", "to": "empty" }
    ]
  }]
}
```

- `press` is a `custom_id`. For IDs with a number at the end, write `{ "pattern": "^queue:pick:" }`.
- A `from` that starts with `/`, or is the `start` of the flow, is a command and not a screen.
- Links with `main: true` are the usual way. They get a blue line and a number.
- A screen that is in several flows is drawn in one of them. Its `home` says in which.

In code, builders and JSON both work, and `press` also takes a regular expression or a function:

```ts
import { storyboard } from 'discord-storyboard';

const board = storyboard({
  screens: { queue: { title: 'Queue', message: queueView(sample) } },
  flows: [{ links: [{ from: '/queue', to: 'queue' }] }],
});
board.check(); // [{ level: 'error', rule: 'unknown-id', screen: 'queue', message: '...' }]
board.html();  // one HTML file
```

### What is checked

| Rule | What it finds | Level |
|---|---|---|
| `unknown-screen` | A link to a screen that does not exist | error |
| `unknown-id`, `unknown-option`, `no-submit` | A `custom_id`, option or submit that is not on the screen | error |
| `duplicate-id` | The same `custom_id` twice | error |
| `button` | A button without a style, or with neither a label nor an emoji | error |
| `placement` | A component where it cannot go, such as a button outside a row, or a missing `accessory` or `component` | error |
| `components`, `row`, `count`, `text-length`, `length` | More than 40 components, 5 buttons in a row, 25 options or 4,000 characters, and labels and IDs that are too long | error |
| `value` | Minimum and maximum that do not fit, bad addresses, equal option values, disabled components in a modal | error |
| `invalid-screen`, `unknown-type` | A screen or component that cannot be drawn | error |
| `unlinked` | A button or menu that leads nowhere | warning |
| `unreachable` | A screen nothing leads to | warning |
| `crowded` | More than 20 screens in one flow | warning |

A problem with one component has `component` and `field`, which say where it is. `measure()` counts how much of the limits is used.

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

The browser tests drive an installed Chrome. `npm run examples` draws every component there is (`examples/preview.json`) into `out/preview.html`.

discord-storyboard is not made by or affiliated with Discord.

## License

[MIT](LICENSE)
