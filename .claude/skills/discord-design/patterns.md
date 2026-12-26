# Sample screens

One events bot, made of connected screens. Take the shapes, and change the words and values to fit your bot and the user's language. `app/test/skill.test.ts` checks that this code draws without a problem.

## Sample data and commands

```ts
// shared.ts
// The second name is long on purpose.
export const events = [
  { name: 'Friday scrim', at: 1798801200, going: 8 },
  { name: 'Welcome party for new guild members and a walkthrough of the boss raid (Discord Stage)', at: 1798974000, going: 23 },
  { name: 'Weekly meeting', at: 1799406000, going: 5 },
];
```

```ts
// flow.ts
import { command } from 'discord-storyboard';

command('/events', 'events');
command('/events', 'events-empty', 'nothing is planned');
command('/events-settings', 'settings');
command('/events-settings', 'no-permission', 'may not manage the server');
```

## List: picking one, and pages

Text shows the items and a menu picks one. "Previous" keeps its place on the first page.

```ts
// screens/events.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { events } from '../shared';

export default screen('Event list', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### Upcoming events'))
  .addTextDisplayComponents((text) => text.setContent(events.map((e) => `**${e.name}**\n<t:${e.at}:f>, ${e.going} going`).join('\n\n')))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('events:pick')
      .setPlaceholder('Pick an event to see more')
      .to('event')
      .addOptions(events.map((e, i) => new StringSelectMenuOptionBuilder().setLabel(e.name).setValue(String(i)).setDescription(`${e.going} going`))),
  ))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('events:new').setLabel('Plan an event').setStyle(ButtonStyle.Primary).to('event-form'),
    new ButtonBuilder().setCustomId('events:prev').setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(true).to('events'),
    new ButtonBuilder().setCustomId('events:next').setLabel('Next').setStyle(ButtonStyle.Secondary).to('events'),
  ))
  .addTextDisplayComponents((text) => text.setContent('-# Page 1 of 3')));
```

## Empty

```ts
// screens/events-empty.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('No events', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### Upcoming events'))
  .addTextDisplayComponents((text) => text.setContent('Nothing is planned yet. New events are announced in this channel.'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('events-empty:new').setLabel('Plan an event').setStyle(ButtonStyle.Primary).to('event-form'),
  )));
```

## Details

The recommended action comes first and deleting last. Deleting goes to a confirmation.

```ts
// screens/event.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { events } from '../shared';

const event = events[1]!;

export default screen('Event', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent(`### ${event.name}`))
  .addTextDisplayComponents((text) => text.setContent(`<t:${event.at}:F> (<t:${event.at}:R>)\n**${event.going}** going`))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('event:join').setLabel('Join').setStyle(ButtonStyle.Primary).to('joined'),
    new ButtonBuilder().setCustomId('event:back').setLabel('All events').setStyle(ButtonStyle.Secondary).to('events'),
    new ButtonBuilder().setCustomId('event:delete').setLabel('Delete').setStyle(ButtonStyle.Danger).to('event-delete').to('no-permission', 'someone else planned it'),
  ))
  .addTextDisplayComponents((text) => text.setContent('-# Planned by <@123456789012345678>')));
```

## Result with progress

The result is the title. Progress is shown as a picture, and one line says what comes next. It gets better when you draw the bot's motif in place of the squares and use it with `emoji()`. The card is in a channel, so its first button is one that readers press for themselves.

```ts
// screens/joined.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Joined', new ContainerBuilder()
  .setAccentColor(0x4f9d69)
  .addSectionComponents((section) => section
    .addTextDisplayComponents((text) => text.setContent('## 5th event this month\n<@123456789012345678> is coming to **Friday scrim**'))
    .setThumbnailAccessory((image) => image.setURL('https://cdn.discordapp.com/embed/avatars/2.png').setDescription('Profile picture of the person who joined')))
  .addTextDisplayComponents((text) => text.setContent('🟩🟩🟩🟩🟩⬜⬜\n2 more for the Regular role'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('joined:me').setLabel('Join too').setStyle(ButtonStyle.Primary).to('joined'),
    new ButtonBuilder().setCustomId('joined:ranking').setLabel('Ranking').setStyle(ButtonStyle.Secondary).to('ranking'),
  )));
```

## Ranking

Only the top three stand out, the others take a line each. Your own rank is always there, even far down. Write ranks as text ("4th"), which reads well next to names of any length.

```ts
// screens/ranking.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

const top = [['harin', 21], ['moonlight', 18], ['still awake at three in the m…', 17]] as const;
const rest = [['doyun', 12], ['Jun', 11], ['potato chips', 9]] as const;

export default screen('Ranking', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### Most events this month'))
  .addTextDisplayComponents((text) => text.setContent(top.map(([name, n], i) => `${['🥇', '🥈', '🥉'][i]} **${name}** ${n} events`).join('\n')))
  .addTextDisplayComponents((text) => text.setContent(rest.map(([name, n], i) => `${i + 4}th ${name}, ${n} events`).join('\n')))
  .addSeparatorComponents((line) => line)
  .addTextDisplayComponents((text) => text.setContent('You are **23rd**, with 5 events'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('ranking:events').setLabel('Upcoming events').setStyle(ButtonStyle.Secondary).to('events'),
  )), { ephemeral: true });
```

## Modal, and bad input

A modal cannot lead straight to another modal, so bad input goes by way of a message with a button.

```ts
// screens/event-form.ts
import { ModalBuilder, TextInputStyle } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Plan an event', new ModalBuilder()
  .setCustomId('event-form')
  .setTitle('Plan an event')
  .to('event')
  .to('event-form-wrong', 'the date cannot be read')
  .addLabelComponents((label) => label
    .setLabel('Name')
    .setTextInputComponent((input) => input.setCustomId('name').setStyle(TextInputStyle.Short).setMaxLength(80).setPlaceholder('Friday scrim')))
  .addLabelComponents((label) => label
    .setLabel('Date and time')
    .setDescription('In the time zone of the server. It has to be in the future.')
    .setTextInputComponent((input) => input.setCustomId('at').setStyle(TextInputStyle.Short).setPlaceholder('January 2, 8 pm'))));
```

```ts
// screens/event-form-wrong.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Date not read', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### That date cannot be read'))
  .addTextDisplayComponents((text) => text.setContent('You wrote: friday-ish\nWrite it like `January 2, 8 pm`. The name is still there.'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('event-form-wrong:again').setLabel('Try again').setStyle(ButtonStyle.Primary).to('event-form'),
  )), { ephemeral: true });
```

## Before deleting, and after

It says what disappears, by name and number. It is a new message that only the person who pressed can see, so the event in the channel stays as it is meanwhile. Deleting is what they came for, so here it comes first.

```ts
// screens/event-delete.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { events } from '../shared';

const event = events[1]!;

export default screen('Delete event', new ContainerBuilder()
  .setAccentColor(0xda373c)
  .addTextDisplayComponents((text) => text.setContent('### Delete this event?'))
  .addTextDisplayComponents((text) => text.setContent(`**${event.name}**\n${event.going} people are told that it is canceled. This cannot be undone.`))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('event-delete:yes').setLabel('Delete').setStyle(ButtonStyle.Danger).to('event-deleted'),
    new ButtonBuilder().setCustomId('event-delete:no').setLabel('Cancel').setStyle(ButtonStyle.Secondary).to('event', 'only this notice closes'),
  )), { ephemeral: true });
```

```ts
// screens/event-deleted.ts
import { ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Event deleted', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('The event is deleted, and 23 people were told.')), { ephemeral: true });
```

## Refusal

It ends here, so there is no button. Instead it says what would make it possible.

```ts
// screens/no-permission.ts
import { ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('No permission', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### You cannot change this'))
  .addTextDisplayComponents((text) => text.setContent('Only the person who planned the event, or someone with **Manage Server**, can.')), { ephemeral: true });
```

## Settings

The current values are what you see, and a choice is saved at once. A channel is picked with its own menu.

```ts
// screens/settings.ts
import { ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('Event settings', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### Event settings'))
  .addSectionComponents((section) => section
    .addTextDisplayComponents((text) => text.setContent('**Reminder**\nCalls everyone who joined, 30 minutes before the start.'))
    .setButtonAccessory((button) => button.setCustomId('settings:remind').setLabel('On').setStyle(ButtonStyle.Secondary).to('settings')))
  .addTextDisplayComponents((text) => text.setContent('**Channel for announcements**'))
  .addActionRowComponents((row) => row.addComponents(
    new ChannelSelectMenuBuilder().setCustomId('settings:channel').setPlaceholder('Pick a channel').setChannelTypes(ChannelType.GuildText).setDefaultChannels('234567890123456789').to('settings'),
  ))
  .addTextDisplayComponents((text) => text.setContent('-# Saved as soon as you choose')), { ephemeral: true });
```
