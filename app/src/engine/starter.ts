/** What a new project starts with: four screens that work, to change rather than to read about. */
import type { Project } from './project.ts';

const queue = `import { ButtonBuilder, ButtonStyle, ContainerBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, TextDisplayBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { songs } from '../shared';

export default screen('대기열', new ContainerBuilder()
  .setAccentColor(0xff7ab6)
  .addTextDisplayComponents(new TextDisplayBuilder().setContent(\`### 대기열\n\${songs.map((song, i) => \`\${i + 1}. \${song}\`).join('\n')}\`))
  .addActionRowComponents((row) => row.addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('queue:pick')
      .setPlaceholder('곡을 선택하세요')
      .to('picked')
      .addOptions(songs.map((song, i) => new StringSelectMenuOptionBuilder().setLabel(song).setValue(String(i)))),
  ))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('queue:add').setLabel('곡 추가').setStyle(ButtonStyle.Primary).to('add'),
    new ButtonBuilder().setCustomId('queue:clear').setLabel('비우기').setStyle(ButtonStyle.Danger).to('empty'),
  )));
`.replaceAll('### 대기열\n', '### 대기열\\n').replace("join('\n')", "join('\\n')");

const picked = `import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('고른 곡', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 밤편지'))
  .addTextDisplayComponents((text) => text.setContent('이 곡을 어떻게 할까요?'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('song:remove').setLabel('빼기').setStyle(ButtonStyle.Danger).to('queue'),
    new ButtonBuilder().setCustomId('song:back').setLabel('돌아가기').setStyle(ButtonStyle.Secondary).to('queue'),
  )));
`;

const add = `import { ModalBuilder, TextInputStyle } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('곡 추가', new ModalBuilder()
  .setCustomId('add')
  .setTitle('곡 추가')
  .to('queue')
  .addLabelComponents((label) => label
    .setLabel('곡 제목 또는 주소')
    .setTextInputComponent((input) => input.setCustomId('query').setStyle(TextInputStyle.Short))));
`;

const empty = `import { ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('빈 대기열', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('대기열이 비어 있어요.')));
`;

export const starter = (): Project => ({
  order: ['queue', 'picked', 'add', 'empty'],
  files: {
    'flow.ts': `import { command } from 'discord-storyboard';

// 명령을 쓰면 처음 보이는 화면이에요.
command('/대기열', 'queue');
`,
    'shared.ts': `// 여러 화면에서 같이 쓰는 값이에요.
export const songs: string[] = ['밤편지', 'Ditto', '사건의 지평선'];
`,
    'screens/queue.ts': queue,
    'screens/picked.ts': picked,
    'screens/add.ts': add,
    'screens/empty.ts': empty,
  },
  trash: [],
  emojis: {},
});

/** A project with nothing in it yet. */
export const blank = (): Project => ({ order: [], files: { 'flow.ts': "import { command } from 'discord-storyboard';\n", 'shared.ts': '// 여러 화면에서 같이 쓰는 값이에요.\n' }, trash: [], emojis: {} });

export const newMessage = (title: string): string => `import { ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('${title}', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('여기에 내용을 적어 주세요.')));
`;

export const newModal = (title: string, id: string): string => `import { ModalBuilder, TextInputStyle } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('${title}', new ModalBuilder()
  .setCustomId('${id}')
  .setTitle('${title}')
  .addLabelComponents((label) => label
    .setLabel('이름')
    .setTextInputComponent((input) => input.setCustomId('${id}:name').setStyle(TextInputStyle.Short))));
`;
