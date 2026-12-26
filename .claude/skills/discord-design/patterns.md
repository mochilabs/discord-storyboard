# 화면 견본

일정 봇 하나를 이어지는 화면으로 만든 거예요. 모양은 가져다 쓰고, 말과 값은 봇에 맞게 바꾸세요. 이 코드는 `app/test/skill.test.ts`가 문제없이 그려지는지 검사해요.

## 견본 값과 명령

```ts
// shared.ts
// 두 번째 이름은 일부러 길어요.
export const events = [
  { name: '금요일 내전', at: 1798801200, going: 8 },
  { name: '신규 길드원 환영회 겸 보스 레이드 공략 설명회 (디스코드 스테이지)', at: 1798974000, going: 23 },
  { name: '정기 회의', at: 1799406000, going: 5 },
];
```

```ts
// flow.ts
import { command } from 'discord-storyboard';

command('/일정', 'events');
command('/일정', 'events-empty', '잡힌 일정이 없음');
command('/일정설정', 'settings');
command('/일정설정', 'no-permission', '서버 관리 권한이 없음');
```

## 목록: 고르기와 쪽 넘기기

항목은 글로 보여 주고 고르는 일은 메뉴가 해요. 첫 쪽에서도 "이전"이 자리를 지켜요.

```ts
// screens/events.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { events } from '../shared';

export default screen('일정 목록', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 다가오는 일정'))
  .addTextDisplayComponents((text) => text.setContent(events.map((e) => `**${e.name}**\n<t:${e.at}:f>, ${e.going}명 참가`).join('\n\n')))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('events:pick')
      .setPlaceholder('자세히 볼 일정 고르기')
      .to('event')
      .addOptions(events.map((e, i) => new StringSelectMenuOptionBuilder().setLabel(e.name).setValue(String(i)).setDescription(`${e.going}명 참가`))),
  ))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('events:new').setLabel('일정 만들기').setStyle(ButtonStyle.Primary).to('event-form'),
    new ButtonBuilder().setCustomId('events:prev').setLabel('이전').setStyle(ButtonStyle.Secondary).setDisabled(true).to('events'),
    new ButtonBuilder().setCustomId('events:next').setLabel('다음').setStyle(ButtonStyle.Secondary).to('events'),
  ))
  .addTextDisplayComponents((text) => text.setContent('-# 1쪽, 전체 3쪽')));
```

## 빈 화면

```ts
// screens/events-empty.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('일정 없음', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 다가오는 일정'))
  .addTextDisplayComponents((text) => text.setContent('아직 잡힌 일정이 없어요. 만들면 이 채널에 알려 드려요.'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('events-empty:new').setLabel('일정 만들기').setStyle(ButtonStyle.Primary).to('event-form'),
  )));
```

## 상세

권하는 일이 맨 앞, 지우기가 맨 뒤예요. 지우기는 확인 화면으로 가요.

```ts
// screens/event.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { events } from '../shared';

const event = events[1]!;

export default screen('일정', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent(`### ${event.name}`))
  .addTextDisplayComponents((text) => text.setContent(`<t:${event.at}:F> (<t:${event.at}:R>)\n**${event.going}명** 참가`))
  .addSeparatorComponents((line) => line)
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('event:join').setLabel('참가하기').setStyle(ButtonStyle.Primary).to('joined'),
    new ButtonBuilder().setCustomId('event:back').setLabel('목록으로').setStyle(ButtonStyle.Secondary).to('events'),
    new ButtonBuilder().setCustomId('event:delete').setLabel('지우기').setStyle(ButtonStyle.Danger).to('event-delete').to('no-permission', '만든 사람이 아님'),
  ))
  .addTextDisplayComponents((text) => text.setContent('-# <@123456789012345678>님이 만들었어요')));
```

## 결과와 진행

결과가 제목이에요. 진행은 그림으로 보여 주고, 다음에 무엇이 있는지 한 줄로 말해요. 네모 대신 봇의 소재를 그려 `emoji()`로 바꾸면 더 좋아요. 채널에 보이는 카드라서 첫 버튼은 읽는 사람이 자기 일로 누르는 버튼이에요.

```ts
// screens/joined.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('참가 완료', new ContainerBuilder()
  .setAccentColor(0x4f9d69)
  .addSectionComponents((section) => section
    .addTextDisplayComponents((text) => text.setContent('## 이번 달 5번째 참가\n<@123456789012345678>님이 **금요일 내전**에 와요'))
    .setThumbnailAccessory((image) => image.setURL('https://cdn.discordapp.com/embed/avatars/2.png').setDescription('참가한 사람의 프로필 사진')))
  .addTextDisplayComponents((text) => text.setContent('🟩🟩🟩🟩🟩⬜⬜\n2번 더 오면 개근 역할을 받아요'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('joined:me').setLabel('나도 참가하기').setStyle(ButtonStyle.Primary).to('joined'),
    new ButtonBuilder().setCustomId('joined:ranking').setLabel('랭킹 보기').setStyle(ButtonStyle.Secondary).to('ranking'),
  )));
```

## 랭킹

세 명만 크게, 나머지는 한 줄씩. 내 순위는 순위 밖이어도 늘 보여요. 숫자를 "4위"로 쓰면 이름의 길이가 달라도 읽기 쉬워요.

```ts
// screens/ranking.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

const top = [['하린', 21], ['moonlight', 18], ['새벽 세시에도 깨어 있는…', 17]] as const;
const rest = [['도윤', 12], ['Jun', 11], ['감자튀김', 9]] as const;

export default screen('참가 랭킹', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 이번 달 참가 랭킹'))
  .addTextDisplayComponents((text) => text.setContent(top.map(([name, n], i) => `${['🥇', '🥈', '🥉'][i]} **${name}** ${n}번`).join('\n')))
  .addTextDisplayComponents((text) => text.setContent(rest.map(([name, n], i) => `${i + 4}위 ${name} ${n}번`).join('\n')))
  .addSeparatorComponents((line) => line)
  .addTextDisplayComponents((text) => text.setContent('나는 **23위**, 5번 참가했어요'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('ranking:events').setLabel('다가오는 일정 보기').setStyle(ButtonStyle.Secondary).to('events'),
  )), { ephemeral: true });
```

## 입력창과 잘못 적었을 때

입력창에서 바로 다른 입력창으로 갈 수 없어서, 틀리면 버튼이 있는 메시지를 거쳐요.

```ts
// screens/event-form.ts
import { ModalBuilder, TextInputStyle } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('일정 만들기', new ModalBuilder()
  .setCustomId('event-form')
  .setTitle('일정 만들기')
  .to('event')
  .to('event-form-wrong', '날짜를 읽을 수 없음')
  .addLabelComponents((label) => label
    .setLabel('이름')
    .setTextInputComponent((input) => input.setCustomId('name').setStyle(TextInputStyle.Short).setMaxLength(80).setPlaceholder('금요일 내전')))
  .addLabelComponents((label) => label
    .setLabel('날짜와 시각')
    .setDescription('한국 시간이에요. 지난 시각은 쓸 수 없어요.')
    .setTextInputComponent((input) => input.setCustomId('at').setStyle(TextInputStyle.Short).setPlaceholder('1월 2일 오후 8시'))));
```

```ts
// screens/event-form-wrong.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('날짜 다시 적기', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 날짜를 알아볼 수 없어요'))
  .addTextDisplayComponents((text) => text.setContent('적은 값: 담주 금욜쯤\n`1월 2일 오후 8시`처럼 적어 주세요. 이름은 그대로 남아 있어요.'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('event-form-wrong:again').setLabel('다시 적기').setStyle(ButtonStyle.Primary).to('event-form'),
  )), { ephemeral: true });
```

## 지우기 전 확인, 지운 뒤

무엇이 사라지는지 이름과 수로 말해요. 누른 사람에게만 보이는 새 메시지라서, 채널의 일정은 그대로 두고 물어요. 여기서는 지우기가 하려던 일이라서 앞에 와요.

```ts
// screens/event-delete.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';
import { events } from '../shared';

const event = events[1]!;

export default screen('일정 지우기', new ContainerBuilder()
  .setAccentColor(0xda373c)
  .addTextDisplayComponents((text) => text.setContent('### 이 일정을 지울까요?'))
  .addTextDisplayComponents((text) => text.setContent(`**${event.name}**\n참가한 ${event.going}명에게 취소됐다고 알려요. 되돌릴 수 없어요.`))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('event-delete:yes').setLabel('지우기').setStyle(ButtonStyle.Danger).to('event-deleted'),
    new ButtonBuilder().setCustomId('event-delete:no').setLabel('취소').setStyle(ButtonStyle.Secondary).to('event', '이 안내만 닫힘'),
  )), { ephemeral: true });
```

```ts
// screens/event-deleted.ts
import { ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('일정 지움', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('일정을 지우고 23명에게 알렸어요.')), { ephemeral: true });
```

## 거절 안내

막다른 화면이라서 버튼이 없어요. 대신 어떻게 하면 되는지 말해요.

```ts
// screens/no-permission.ts
import { ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('권한 없음', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 바꿀 권한이 없어요'))
  .addTextDisplayComponents((text) => text.setContent('일정을 만든 사람이나 **서버 관리** 권한이 있는 사람만 할 수 있어요.')), { ephemeral: true });
```

## 설정

지금 값이 그대로 보이고, 고르면 바로 저장돼요. 채널은 전용 메뉴로 골라요.

```ts
// screens/settings.ts
import { ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ContainerBuilder } from 'discord.js';
import { screen } from 'discord-storyboard';

export default screen('일정 설정', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 일정 설정'))
  .addSectionComponents((section) => section
    .addTextDisplayComponents((text) => text.setContent('**시작 전 알림**\n시작 30분 전에 참가자를 불러요.'))
    .setButtonAccessory((button) => button.setCustomId('settings:remind').setLabel('켜짐').setStyle(ButtonStyle.Secondary).to('settings')))
  .addTextDisplayComponents((text) => text.setContent('**알림을 보낼 채널**'))
  .addActionRowComponents((row) => row.addComponents(
    new ChannelSelectMenuBuilder().setCustomId('settings:channel').setPlaceholder('채널 고르기').setChannelTypes(ChannelType.GuildText).setDefaultChannels('234567890123456789').to('settings'),
  ))
  .addTextDisplayComponents((text) => text.setContent('-# 고르면 바로 저장돼요')), { ephemeral: true });
```
