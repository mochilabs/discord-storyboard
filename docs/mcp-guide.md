# Building Discord bot UI with the storyboard MCP

For agents that design a Discord bot's screens and flow through the `storyboard` MCP server.

**This document and the tools' answers are all you need.** Read and change the project through the MCP tools only. The editor's own source (`app/`, `src/`) and its tests are out of scope: when something is unclear, call `get_project` or `see_screen`.

"Must" rules break the result when ignored. "Should" rules are defaults: the user's request or the project's existing style overrides them.

## 1. Setup

- The tools come from the MCP server `storyboard` at `http://localhost:5190/mcp`. Your client may put a prefix before their names. If they are missing, ask the user to run `npm run dev` in `app/`, to add the server to the tool you run in (the README has how, for each), and to start a new session.
- The server runs the code, finds problems and draws each screen by itself, so no editor window has to be open. The user can watch at `http://localhost:5190/?project=<name>`. Only the picture of a whole flow needs that window.
- Pass `project` in every call. Get the exact name from `get_project`.
- When several agents work at once, each passes its own `agent` name (up to 24 characters). The user sees a cursor with that name. Without one it carries the name of your tool.

## 2. Files

| File | Holds | Imports allowed |
|---|---|---|
| `screens/<id>.ts` | One screen. The file name is the screen ID | `discord.js`, `discord-storyboard`, `../shared` |
| `shared.ts` | Values used by several screens: colors, sample data, small helpers | `discord.js`, `discord-storyboard` |
| `flow.ts` | Entry points: `command(...)` calls | `discord-storyboard` |

Screen IDs start with a letter, use letters, digits, `-` and `_`, and are at most 40 characters. Two IDs may not differ only in case. Name them by family so related screens sort together: `queue`, `queue-empty`, `queue-clear`.

## 3. Workflow

1. **Look.** Call `get_project`. For a new bot, call `create_project`. If screens exist, `read_file` the ones closest to your task and follow their wording, colors and naming.
   *Done when* you know the existing screens, commands, emojis and problems.
2. **Plan the flow in writing.** For each screen: ID, title, public or ephemeral, accent color, exact text, and every control with its style and destination. Walk each control through the states in section 6.
   *Done when* every button, menu and modal has a destination and every screen has a way out or is a final notice.
3. **Fill the shared parts.** `shared.ts`, then `flow.ts`, then emojis. Both files already exist in a new project, so `read_file` them for the `version` and use `write_file`.
   *Done when* every value, command and emoji in the plan exists.
4. **Build one screen at a time,** in the order a user meets them: `add_screen` with complete `code`, fix the problems in the answer, `see_screen`, fix what looks wrong with `edit_file`. Then start the next one.
   *Done when* that screen has no problems of its own and you have looked at it.
5. **Finish.** Call `order_screens` once, then go through [section 10](#10-definition-of-done).

## 4. Tools

| Task | Tool | Rules |
|---|---|---|
| See the state | `get_project` | Lists `screens`, `emojis`, `deleted`, `problems`, `flow`. `user.screen` is what the user is looking at, so it is what they mean by "this". It is there only while they have the project open (`editorOpen`) |
| Make a project | `create_project` | `example: true` adds four example screens. Leave it out for a real bot |
| Read a file | `read_file` | The last line is the `version` that `write_file` needs |
| Add a screen | `add_screen` | Pass complete `code`. The title is inside the code; the `title` and `kind` arguments only matter when `code` is left out. `after` places it below another screen |
| Change part of a file | `edit_file` | Default for changes. `old_text` must occur exactly once, so include enough around it |
| Replace a whole file | `write_file` | Needs the current `version`. If refused, the file has changed: merge with the text in the answer and retry |
| See a picture | `see_screen` | `id` for one screen; add `phone: true` for phone width, `menus: true` to open select menus. `command: "/name"` for one command's flow, only `project` for the whole flow: these two need the project open in the editor |
| Rename a screen | `rename_screen` | Links written as literals follow. Links computed in code do not |
| Delete, bring back | `delete_screen`, `restore_screen` | Links to a deleted screen remain and become problems: fix them too |
| Sort the list | `order_screens` | Screens you leave out keep their order after the listed ones |
| Add an emoji | `add_emoji` | Absolute path to a PNG, JPG, GIF or WEBP, up to 256 KB. An existing name is refused: use a new name, or ask the user to delete the old emoji |
| Point the user at a screen | `show_screen` | Changes what the user's editor shows. Use it only when they should look |
| Export | `export_bot_code` | Writes into the project's `bot/` folder. Only when the user asks. Needs zero code errors and a Discord ID on every emoji used, which the user sets in the editor |

### Reading the answers

| Answer | What to do |
|---|---|
| `No problems.` | Go on |
| `Problems now:` | Fix them before the next screen |
| `Linked to, but not made yet: …` | Expected while building. Must be gone at the end |
| `Other files have problems of their own: …` | Leave files that belong to another agent alone |
| `The code of this screen stops with an error` | The picture is from before the error. Fix the code, then look again |
| `… pictures from the web … are gray here` | The address could not be read. Check that it is a public `https` link to an image |
| `This computer has no Korean font` | Boxes in place of Korean text are only in your picture. Tell the user once and go on |
| `The picture of the whole flow needs the project open`, or `The editor did not answer in time` | Ask the user to open the project or bring its window to the front. Or follow the flow by the `links` in `get_project` |

Problem messages are in Korean. The common ones:

| Message contains | Meaning |
|---|---|
| `어떤 명령에서도 이 화면에 갈 수 없어요` | No path from any command reaches this screen |
| `연결이 없어요` | A control or a modal's submit has no `.to()` |
| `화면이 없어요` | A link points at a screen that does not exist |
| `두 번 쓰였어요` | A `custom_id` is used twice in one screen |
| `까지예요`, `까지 쓸 수 있어요` | A Discord limit in section 7 is exceeded |

## 5. Code rules

### Screens

- **Must** default-export `screen('Title', builder, options)`. Title is a short name for the editor's list, not text users see.
- A `ContainerBuilder` makes a message. A `ModalBuilder` makes a modal.
- `{ ephemeral: true }` means only the person who acted sees it. Leave the third argument out for messages everyone in the channel sees, and for modals.

### Links

- `.to('screen-id', 'when')` goes on a button, select menu, select option or modal. The second argument is optional: use it to name the condition.
- **Must** give every enabled button and menu, and every modal, at least one `.to()`. Disabled controls and link buttons (`ButtonStyle.Link` with `setURL`) need none.
- When one action has several outcomes, chain them, most common first: `.to('queue').to('queue-full', 'the queue is full')`.
- A control that only refreshes its own screen links to that same screen.
- If something also appears elsewhere, say so in the condition: `.to('review-request', 'posted in the staff channel')`.
- **Must** write screen IDs as literals, so renaming follows them.

### Entry points

- `command('/name', 'screen-id', 'when')` in `flow.ts`. Write one line per outcome, normal case first.
- Events that start a flow by themselves are entry points too: `command('Member joins', 'gate')`.
- Include the refusals a command can give: no permission, empty, already running.

### Components

- `custom_id` is `screen-id:action`, such as `queue:clear`. **Must** be unique within the screen.
- Write each button out by itself. Components made in a loop cannot be moved or edited by the user in the editor. `map` is right for lines of text and for select options.
- Put values that appear on several screens in `shared.ts`. Compute totals from the data (`${queue.length}`) so numbers agree across screens.
- Use realistic sample data and make one item very long. Short samples hide overflow.
- Times: `<t:unixSeconds:R>` or `<t:unixSeconds:f>` in text. Select options and button labels are plain text: no Markdown, mentions or timestamps there.

### Emojis

- **Must** pass a literal: `emoji('medal_1')`. A computed name such as `` emoji(`medal_${n}`) `` looks fine in the editor but is refused on export.
- In text: `${emoji('lp')}`. On a button or option: `.setEmoji(emoji('play'))`. Import it from `discord-storyboard`.
- Names use letters, digits and `_`, 2 to 32 characters. Draw at 128×128 with a transparent background, and check that it reads at text size on a dark card: dark shapes need a light edge.

## 6. Design rules

### Layout

- One message is one `ContainerBuilder`: heading, content, separator, controls, small print (`-# `), in that order.
- The heading says the result, not the category: "5 songs removed" rather than "Done". Use `###` for lists and settings, `##` for moments worth celebrating.
- At most one separator between content and controls. Use bold for one thing per block.
- One accent color for the whole bot. Red only before destructive actions and for failures. A second color may mark one distinct feature. Plain refusals can go without a color.
- Pick one motif that fits the bot (records for music, crops for farming) and use it to show values, such as progress and votes.

### Controls

- **Must** have at most one `Primary` per screen: the recommended next step. The rest are `Secondary`.
- `Danger` comes last in its row and **must** open a confirmation screen. The confirmation says what will be lost and how much, and offers the action and a cancel.
- 1 to 4 actions: buttons. Picking from a list: `StringSelect` with a `description` on each option. People, roles, channels: their own select types.
- Labels are short verbs for what happens: "Clear", not "OK". Up to three text buttons in a row. Icon-only buttons only where the meaning is universal (play, next).
- Keep an unavailable button in place with `.setDisabled(true)`, so the others do not move.
- On/off settings are one button whose label is the current state. Settings save at once and the screen says so.

### Public or ephemeral

- Ephemeral: settings, confirmations, refusals, personal results. Public: results the channel should see.
- **Must** match when a button edits its own message: a message cannot switch between public and ephemeral. A public card's button may answer with a new ephemeral message.
- Anyone can press a button on a public card. Give restricted buttons a refusal: `.to('no-permission', 'not a moderator')`.

### Modals

- **Must not** lead from one modal to another: Discord does not allow it and **the editor does not catch it**. On bad input, show a message with the reason and a "Try again" button that opens the modal.
- Ask for one or two fields. `Label` says what to write, `description` gives the conditions, `placeholder` gives an example.

### States

Check each one, and build a screen for those that can really happen:

| State | The screen has |
|---|---|
| Empty | That it is empty, and a button to fill it |
| Refused | Why, and what to do about it. Ephemeral |
| Bad input | What was wrong, and "Try again" |
| Before deleting | What and how much disappears, confirm and cancel |
| Done | The new state. Skip it if the updated screen already shows that |
| Bot lacks permission | Which permissions to turn on |

### Text

- Write UI text in the user's language and in one voice throughout.
- For Korean: short 해요체 sentences. Never use the middle dot (U+00B7); separate with commas or line breaks.

For more on design, read the `discord-design` skill (`.claude/skills/discord-design/SKILL.md`).

## 7. Discord limits

The editor reports these as errors.

| What | Limit |
|---|---|
| Components in a message, nested ones included | 40 |
| Text in all text displays of a screen | 4,000 characters |
| Action row | 5 buttons, or 1 select menu alone |
| Button label | 80 characters. Needs a label or an emoji |
| `custom_id` | 100 characters |
| Select options | 1 to 25, each `value` unique |
| Option label, value, description | 100 characters each |
| Select placeholder | 150 characters |
| Section | 1 to 3 texts, and exactly one accessory: a button or a thumbnail |
| Media gallery | 1 to 10 images |
| Modal title | 45 characters |
| Modal fields | 1 to 5 |
| Modal label, its description | 45, 100 characters |
| Text input placeholder, value | 100, 4,000 characters |
| Link button URL | 512 characters |

Controls inside a modal cannot be disabled.

## 8. Several agents

One agent is the **lead** and finishes steps 1 to 3 before anyone else starts.

- **Lead:** owns the plan, `shared.ts`, `flow.ts`, emojis, screen order and the final check. Only the lead changes these.
- **Builders:** each owns a list of screens and changes only those. One screen has one owner. If a shared value is missing, the builder reports it rather than adding it.
- Give builders related screens, about 10 to 20 each. Put screens with many controls and states on a stronger model, and short notices on a lighter one.
- The plan carries exact text, so screens from different agents read as one bot. Builders keep that text as it is and report any difference.
- The lead looks at every screen after the builders finish. A builder's report is not proof.

Prompt for a builder:

```text
Build Discord bot screens with the storyboard MCP. Project: <project>. Pass agent: "<name>" in every call.
Read docs/mcp-guide.md and <plan path>, and shared.ts with read_file.
Build these screens in order, one at a time, and look at each with see_screen: <screen IDs>.
Change only these screens. shared.ts, flow.ts, emojis and other screens belong to others.
Links to screens that do not exist yet are fine. Fix every other problem in your files.
Report briefly: screens made, differences from the plan, problems left.
```

## 9. Example

Five connected screens that pass every check. Take the shapes; change the words and values to fit your bot.

```ts
// shared.ts
export const botColor = 0x2ec4a6;
export const dangerColor = 0xda373c;

// The second title is long on purpose.
export const queue = [
  { title: 'After the Last Train', artist: 'Exit Three' },
  { title: 'On Rainy Days I Leave the Window Open a Little and Write You a Letter (Acoustic Version)', artist: 'Two Umbrellas' },
];
```

```ts
// flow.ts
import { command } from 'discord-storyboard';

command('/queue', 'queue');
command('/queue', 'queue-empty', 'nothing was requested');
```

```ts
// screens/queue.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { botColor, queue } from '../shared';

export default screen('Queue', new ContainerBuilder()
  .setAccentColor(botColor)
  .addTextDisplayComponents((text) => text.setContent('### Queue'))
  .addTextDisplayComponents((text) => text.setContent(queue.map((song, i) => `**${i + 1}. ${song.title}**\n${song.artist}`).join('\n\n')))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('queue:request').setLabel('Request a song').setStyle(ButtonStyle.Primary).to('song-form'),
    new ButtonBuilder().setCustomId('queue:clear').setLabel('Clear').setStyle(ButtonStyle.Danger).to('queue-clear'),
  ))
  .addTextDisplayComponents((text) => text.setContent(`-# ${queue.length} songs`)), { ephemeral: true });
```

```ts
// screens/queue-empty.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Empty queue', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### The queue is empty'))
  .addTextDisplayComponents((text) => text.setContent('Request a song and it plays right away.'))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('queue-empty:request').setLabel('Request a song').setStyle(ButtonStyle.Primary).to('song-form'),
  )), { ephemeral: true });
```

```ts
// screens/song-form.ts
import { ModalBuilder, TextInputStyle } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Request a song', new ModalBuilder()
  .setCustomId('song-form')
  .setTitle('Request a song')
  .to('queue')
  .to('search-none', 'no song was found')
  .addLabelComponents((label) => label
    .setLabel('Title or link')
    .setDescription('With the name of the artist it is found more easily')
    .setTextInputComponent((input) => input.setCustomId('query').setStyle(TextInputStyle.Short).setMaxLength(200).setPlaceholder('Blue Dawn, Glass Window'))));
```

```ts
// screens/search-none.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Nothing found', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### No song was found'))
  .addTextDisplayComponents((text) => text.setContent('Try it with the name of the artist, or paste a link.'))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('search-none:retry').setLabel('Search again').setStyle(ButtonStyle.Primary).to('song-form'),
  )), { ephemeral: true });
```

```ts
// screens/queue-clear.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { dangerColor, queue } from '../shared';

export default screen('Clear the queue', new ContainerBuilder()
  .setAccentColor(dangerColor)
  .addTextDisplayComponents((text) => text.setContent('### Clear the queue?'))
  .addTextDisplayComponents((text) => text.setContent(`All ${queue.length} requested songs disappear.`))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('queue-clear:yes').setLabel('Clear').setStyle(ButtonStyle.Danger).to('queue-empty'),
    new ButtonBuilder().setCustomId('queue-clear:no').setLabel('Cancel').setStyle(ButtonStyle.Secondary).to('queue'),
  )), { ephemeral: true });
```

## 10. Definition of done

- [ ] `get_project` shows an empty `problems` list.
- [ ] Every planned screen is in `screens`.
- [ ] You have seen **every** screen with `see_screen`: with `phone` if it has long text, with `menus` if it has a select menu.
- [ ] You have followed the whole flow from each entry point to its ends, with `see_screen` and only `project`, or by the `links` in `get_project` when no editor window is open.
- [ ] No modal leads to a modal, and screens that edit the same message agree on `ephemeral`.
- [ ] Each screen has at most one `Primary`, and each `Danger` goes through a confirmation.
- [ ] Emoji names are literals, and numbers agree across screens.

Then tell the user, briefly: the screens and commands made, values you chose yourself (limits, times, thresholds), and anything you did not check. Say that these are screens and flow, not a working bot.
