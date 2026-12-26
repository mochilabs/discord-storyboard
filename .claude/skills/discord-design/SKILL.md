---
name: discord-design
description: Design the screens and flow of a Discord bot (messages, buttons, select menus, modals, Components V2, discord.js builders). Use it to make new bot screens, improve existing ones, plan the flow of a command or review a design, and read it before changing screens through the storyboard MCP.
---

# Designing Discord screens

A Discord screen is **one card**, wedged into a chat and skimmed on a phone. One card answers one question and recommends one next step.

Build with the tools of the `storyboard` MCP. If they are missing, ask the user to start the editor (`npm run dev` in `app/`), add the server and open a new session, or edit the files in the project folder directly.

Write everything the bot says in the user's language, in one voice. The samples here are in English only because this document is.

The user watches the screens being made in the editor. Rather than handing over a finished set, **build and refine one screen at a time** in front of them.

## Steps

1. **Look at what is there.** Find the open project with `get_project` (for a new bot, `create_project`) and read the screens closest to yours. Follow their wording, color and naming. For safety, such as confirmations and ways out, follow this document. The screen the user is looking at (`user`) is what they mean by "this".
2. **Settle the flow first.** Before drawing, write down where every button, menu and modal leads. Hold each of them against the [states](#states) and make a screen only for those that really happen in this command. Tell the user the screens, one line each, in two groups: the **core**, which is what it takes to do the requested thing from start to finish (usually 3 to 5 screens), and the **rest**, such as empty screens, refusals and confirmations. Done when every control leads somewhere and every screen has a way out. Only notices that are read and over, such as a refusal, a result or a channel announcement, need none.
3. **Put in sample data.** Values used by several screens go in `shared.ts`. Make them believable, and one of them very long: short ones hide overflow. Where names overflow in lists and rankings, shorten them (`…`).
4. **Make one screen at a time.** Start with the one the command opens and follow the flow. Add the first screen and put its command in `flow.ts`, and the flow grows before the user's eyes. Finish these four for each screen before the next:
   1. Say in one line what this screen is.
   2. Add only that screen with `add_screen`. If [patterns.md](patterns.md) has one like it, start from its code: list, details, result with progress, ranking, modal, delete confirmation, empty, refusal, settings. The editor puts the components in place one by one.
   3. Look at it with `see_screen`. Use `phone` for the width of a phone when there is long text, and `menus` to open the select menus.
   4. Fix what fails the [review](#review), one thing at a time, with `edit_file`.

   The wording, color and motif of the first screen are the standard for the others. Draw emoji after the first screen has taken shape, so that the user is not left looking at an empty page. Problems about screens that are not made yet go away once they are.
5. **Stop at the core.** Say briefly what you made and which screens are left, and ask whether to go on like this. If the direction is wrong, this is the cheapest place to fix it. Go straight on when the user asked for everything, or when nobody can answer.
6. **Check the whole.** With the rest made, it is done when the tools report no problems and you have followed the flow from start to end with `see_screen` and no screen. Say so if you could not see the pictures.

## The card

- **Frame:** one `ContainerBuilder` per message. From the top: title, content, actions (buttons and menus), small print.
- **Title:** a list or settings screen is titled with its name (`### Queue`). On a result screen, **the result is the title**: `## 12 days in a row` rather than "Checked in". In a channel, people read little more than the title.
- **Content:** at most one bold thing per block (in a list, one per item). Put what matters less in small print with `-#`: page numbers, who asked, when it closes.
- **Separator:** once, between blocks of a different kind. Usually between content and actions.
- **Color (`setAccentColor`):** one color for the whole bot, or none. Red only before deleting and for failures. An everyday success keeps the bot's color.
- **Pictures:** square covers and profile pictures go in a `Section` as a `Thumbnail`. When the picture is the content, use a `MediaGallery`. Add a description (`setDescription`).
- **Times:** `<t:seconds:R>` (3 hours ago) or `<t:seconds:f>`, which follow the reader's time zone. Text lined up in columns falls apart on a phone: write one item per line.

## Controls

| To choose | Use |
|---|---|
| 1 to 4 actions | Buttons. Only the recommended one is `Primary`, the others `Secondary` |
| One of several items | `StringSelect`, with a `description` on each option that tells them apart |
| The same single action on 2 to 5 items | A `Section` with a button for each. An item takes three components, so with more, use a menu |
| A person, role or channel | Their own menus (`UserSelect`, `RoleSelect`, `ChannelSelect`): no limit of 25, and searchable |
| Text or numbers | A modal |
| On or off | One button whose label is the current state ("Reminders on") |

- **Labels:** what happens when it is pressed, as a short verb. "Delete" is better than "OK". The placeholder of a menu is an action too ("Pick a song to remove").
- **Order:** the recommended one first, the one that cannot be undone (`Danger`) last. `Danger` never acts at once: it goes through a confirmation.
- **Position:** keep a button that cannot be pressed now, with `setDisabled(true)`. If "Previous" disappears on the first page, "Next" moves and gets pressed by mistake.
- **Emoji:** on buttons, only where it is understood without words (play, previous, next).
- **Rows:** up to three text buttons in a row are comfortable on a phone. Only icon buttons fill all five.
- **`custom_id`:** `screen:action` (`queue:clear`).
- **Menu options:** `label` and `description` are plain text, up to 100 characters. Bold, `<t:…>` and `<@…>` do not work there, so write dates and names out.

## Making it a pleasure to look at

When the user asks for something pretty, or people will see the screen every day, do not add buttons and separators. Choose **one motif that belongs to this bot** and use it on every screen: a stamp card for attendance, fish for fishing, album covers for music.

- Show values with the motif. Five stamps and two empty places are taken in faster than "5/7". It carries meaning, so it is not decoration.
- You can draw the pictures yourself. Make a square PNG of 128 px, add it with `add_emoji`, and write `${emoji('stamp')}` in text or `.setEmoji(emoji('stamp'))` on a button. Check that it can be seen on a dark card. Two or three colors, in tune with the card.
- Give only special days (a reward, first place) another card color and title. If every day is festive, none is.

## Modals

- Ask only for what is needed. One or two fields are good.
- `Label` says what to write, `description` the conditions, `placeholder` an example. The placeholder disappears on the first key, so conditions do not belong there.
- Say who it is about at the top, with `addTextDisplayComponents` ("Warning for @minji").
- When editing, fill in the current value with `setValue`.
- For a value out of a fixed set, put a select menu in the `Label` instead of asking for text.
- **The answer to a modal cannot be another modal.** On bad input, answer with a message that has the reason and a "Try again" button. The editor does not catch this.

## States

| State | What the screen has |
|---|---|
| Empty | That it is empty, and a button to fill it |
| Not possible (permission, condition) | Why not, and what would make it possible. `ephemeral` |
| Bad input | What is wrong, and "Try again" |
| Before deleting | What disappears and how much, "Delete" and "Cancel". When the action itself is a cancellation, "Cancel the warning" and "Go back" |
| Done | The new state. Not needed when the updated screen shows it already |
| Slow | If it takes more than 3 seconds, a screen that says it is being done |

`ephemeral: true` is seen only by the person who pressed. Use it for what concerns only them, such as settings, confirmations and refusals, and not for results that should stay in the channel. A message stays what it was when it was sent, so screens that replace each other in one message must agree on it.

Anyone can press a button on a card in a channel. Keep only those that act for whoever presses ("Check in too"), and answer personal results ("My rank") with an `ephemeral` screen. For something unpleasant about a person, such as a warning or a report, think first whether the reason belongs in the channel, and ask the user if it is hard to say.

## Flow and code

- Chain `.to('screen', 'when')` when there are several outcomes: `.to('queue').to('queue-full', 'no room left')`. When both happen at once, say so (`'also posted in the channel'`). A screen that comes without a press is written on the button that started it (`.to('bite', 'by itself, a little later')`). When a button has the same outcomes as a command, link only the most common one, with `'same as the command'`.
- When a command opens different screens, write a `command` for each case in `flow.ts`.
- Write out components one by one if the user should be able to drag them. Those made in a loop cannot be moved. For lines of text and options, `map` is right.
- When several agents work together, each passes its own name as `agent`, and one screen is changed by one agent only.

## Review

Look at the picture of every screen and ask. Fix it if any answer is no.

1. Do the title and the bold text alone tell what the screen is?
2. Is there at most one `Primary` button? A screen that is only read may have none.
3. Would something be lost if you took away any text, emoji or separator?
4. Can it still be read with the longest sample value?
5. Is there a way back after pressing the wrong thing?

At the end, say briefly which screens and flow you made. If something was hard to decide, ask about one thing.
