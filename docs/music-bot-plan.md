# 뮤직봇 UI 계획서

2026-12-26. `storyboard` MCP로 뮤직봇의 화면과 흐름을 만드는 계획이에요. 만드는 규칙은 [mcp-guide.md](mcp-guide.md)를 따르고, 여기에는 **무엇을 만드는지**만 적어요. 결과물은 화면과 흐름이고, 실제로 노래를 트는 봇은 아니에요.

## 1. 정한 것

| 항목 | 값 |
|---|---|
| 프로젝트 | `music-bot` (새로 만들어요. `music-bot-test`는 건드리지 않아요) |
| 규모 | 화면 47장, 명령 7개, 저절로 시작되는 일 3개 |
| 넣는 것 | 재생, 신청과 검색, 대기열, 플레이리스트, 음색과 가사, 서버 설정 |
| 빼는 것 | 노래 퀴즈, 차트, 개인 기록 |
| 소재 | LP판. 진행 막대의 바늘, 투표 칸, 신청됨 화면에 써요 |
| 색 | 봇 색 `0x2ec4a6`. 빨강 `0xda373c`는 지우기 전과 실패에만. 거절 안내는 색 없음 |
| 말투 | 짧은 해요체. 가운뎃점은 쓰지 않아요 |

제가 고른 값이라 바꿔도 되는 것이에요.

| 값 | 정한 것 |
|---|---|
| 대기열 한도 | 100곡 |
| 플레이리스트 한도 | 한 사람에 25개, 하나에 100곡 |
| 넘기기 투표 | 듣는 사람의 절반이 넘으면 통과. 5명이면 3표 |
| 저절로 나가기 | 곡이 끝나고 5분, 아무도 없으면 3분 |
| 나간 뒤 대기열 | 30분 동안 남겨 둬요 |

**누가 할 수 있나요**

| 할 일 | 할 수 있는 사람 |
|---|---|
| 신청, 멈춤, 이어 틀기, 가사, 투표 | 같은 음성 채널에 있는 누구나 |
| 바로 넘기기, 대기열에서 빼기 | 그 곡을 신청한 사람, DJ |
| 정지, 섞기, 반복, 순서 바꾸기, 비우기, 소리 크기, 음색, 시간 이동 | DJ. DJ 역할을 정하지 않은 서버에서는 누구나 |
| 음악 설정 | 서버 관리 권한이 있는 사람 |

## 2. 에이전트와 순서

에이전트는 총괄 1명과 제작 6명, 모두 7명이에요. 한 화면은 한 명만 고쳐요.

| `agent` 이름 | 맡는 것 | 화면 | 모델 |
|---|---|---|---|
| `총괄` | 프로젝트, `shared.ts`, `flow.ts`, 이모지, 뼈대, 화면 순서, 마지막 확인 | 4장 | 이 세션 |
| `재생` | 멈춤, 투표, 넘김, 정지, 끝남. `player-paused`, `player-idle`, `skip-vote`, `skipped`, `stop-confirm`, `stopped`, `ended`, `left-alone`, `track-error` | 9장 | 이 세션과 같은 모델. 상태가 가장 많아요 |
| `더보기` | 소리 크기, 음색, 시간 이동, 가사. `player-more`, `seek-form`, `seek-wrong`, `filter`, `lyrics`, `lyrics-none` | 6장 | 이 세션과 같은 모델. 메뉴와 입력창이 섞여 있어요 |
| `신청` | 검색, 신청 결과, 대기열의 곡. `added-many`, `search`, `search-none`, `link-wrong`, `queue-full`, `queue-song`, `queue-empty`, `queue-clear` | 8장 | Sonnet |
| `보관함` | 플레이리스트 보기, 만들기, 지우기. `playlists`, `playlists-empty`, `playlist`, `playlist-empty`, `playlist-form`, `playlist-rename`, `playlist-exists`, `playlist-delete` | 8장 | Sonnet |
| `저장` | 나오는 곡을 플레이리스트에 담기, 한도 안내. `playlist-pick`, `playlist-picked`, `playlist-full`, `playlists-full` | 4장 | Sonnet |
| `설정` | 음악 설정, 공통 거절 안내. `settings`, `no-admin`, `channel-blocked`, `not-in-voice`, `other-voice`, `wrong-channel`, `no-dj`, `bot-permission` | 8장 | Sonnet |

1. **준비 (총괄).** 프로젝트, [`shared.ts`](#4-sharedts), [`flow.ts`](#5-flowts), [이모지](#3-이모지)를 넣어요.
   *끝나는 때:* 명령, 값, 이모지가 모두 `get_project`에 나와요.
2. **뼈대 (총괄).** `player`, `song-form`, `added`, `queue`를 차례로 만들어요. 나머지 화면의 견본이 돼요.
   *끝나는 때:* 네 장을 그림으로 보고 고쳤어요. **여기서 멈추고 사용자에게 보여 드려요.**
3. **나머지 (제작 6명이 동시에).** 각자 [6장](#6-화면)의 자기 화면을 적힌 순서대로 한 장씩 만들고, 매번 `see_screen`으로 봐요.
   *끝나는 때:* 자기 화면에 문제가 없고, 계획과 달라진 점을 총괄에게 알렸어요.
4. **마무리 (총괄).** `order_screens`로 6장의 순서대로 정렬하고, 47장을 모두 직접 보고, [7장](#7-마지막-확인)을 확인해요.

제작 에이전트에게 주는 말이에요. `< >`만 바꿔요.

```text
Build Discord bot screens with the storyboard MCP. Project: music-bot. Pass agent: "<이름>" in every call.
Read docs/mcp-guide.md and docs/music-bot-plan.md. Then read shared.ts and the screens player, added and queue with read_file: match their style.
Build the screens marked "담당: <이름>" in section 6, in order, one at a time, and look at each with see_screen (phone: true for long text, menus: true for select menus).
Use the text in the plan exactly as written. Change only your screens. shared.ts, flow.ts, emojis and other screens belong to others. If a shared value is missing, report it instead of adding it.
Links to screens that do not exist yet are fine. Fix every other problem in your files.
Report briefly: screens made, differences from the plan, problems left.
```

## 3. 이모지

12개는 `projects/music-bot-test/emojis/`의 PNG를 절대 경로로 `add_emoji`에 넣어요. `stop`만 새로 그려요.

| 이름 | 쓰는 곳 |
|---|---|
| `play`, `pause`, `next`, `shuffle`, `repeat` | 플레이어 버튼 |
| `stop` (새로) | 플레이어 버튼. 128×128, 투명 배경, 모서리가 둥근 흰 네모. `pause`와 굵기를 맞춰요 |
| `bar_on`, `bar_knob`, `bar_off` | 진행 막대 |
| `vote_on`, `vote_off` | 투표 칸 |
| `eq`, `lp` | 지금 나오는 곡, 신청됨 |

## 4. shared.ts

그대로 넣어요. 합계와 시간은 모두 여기서 계산해서 화면마다 숫자가 같아요. 곡과 가수는 지어낸 이름이에요.

```ts
import { emoji } from 'discord-storyboard';

export const botColor = 0x2ec4a6;
export const dangerColor = 0xda373c;

export const requesterId = '123456789012345678';
export const djRoleId = '678901234567890123';
export const musicChannelId = '234567890123456789';
export const voiceChannelId = '345678901234567890';

export const queueLimit = 100;
export const playlistLimit = 25;
export const playlistSongLimit = 100;
export const volume = 80;

const cover = (name: string) => `https://picsum.photos/seed/${name}/300`;

export const now = { title: '파란 새벽', artist: '유리창', seconds: 228, at: 92, cover: cover('dungdung-dawn') };

// 두 번째 제목은 일부러 길어요.
export const queue = [
  { title: '막차가 떠난 뒤', artist: '서울역 3번 출구', seconds: 245, by: '하린', cover: cover('dungdung-train') },
  { title: '비 오는 날엔 창문을 조금만 열어 두고 너에게 편지를 써 (어쿠스틱 버전)', artist: '우산 두 개', seconds: 312, by: 'moonlight', cover: cover('dungdung-rain') },
  { title: 'Slow Orbit', artist: 'Paper Moon', seconds: 201, by: '도윤', cover: cover('dungdung-orbit') },
  { title: '여름의 끝', artist: '파도상회', seconds: 237, by: '하린', cover: cover('dungdung-summer') },
  { title: '고양이 산책로', artist: '골목밴드', seconds: 250, by: '감자튀김', cover: cover('dungdung-cat') },
  { title: '유리 온실', artist: '파도상회', seconds: 214, by: '도윤', cover: cover('dungdung-glass') },
  { title: '늦은 답장', artist: '우산 두 개', seconds: 266, by: '하린', cover: cover('dungdung-reply') },
];
export const pageSize = 5;

export const searchWord = '새벽';
export const results = [
  { id: 'dawn', title: '파란 새벽', artist: '유리창', seconds: 228 },
  { id: 'dawn-live', title: '파란 새벽 (2025 겨울 콘서트 실황)', artist: '유리창', seconds: 326 },
  { id: 'four', title: '새벽 네 시', artist: '파도상회', seconds: 195 },
  { id: 'bus', title: '새벽 버스', artist: '골목밴드', seconds: 242 },
];

export const playlists = [
  { id: 'rain', name: '비 오는 날 작업용', count: 24, minutes: 92 },
  { id: 'raid', name: '레이드 가기 전에 꼭 듣는 신나는 노래 모음', count: 12, minutes: 41 },
  { id: 'sleep', name: '자기 전에', count: 8, minutes: 35 },
];
// 첫 번째 플레이리스트의 첫 쪽이에요.
export const playlistSongs = queue.slice(0, pageSize);

export const vote = { yes: 2, need: 3, listeners: 5 };

/** 228 → 3:48 */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** 92 → 1시간 32분 */
export const duration = (minutes: number) => minutes < 60 ? `${minutes}분` : `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`;

export const queueMinutes = Math.round(queue.reduce((sum, song) => sum + song.seconds, 0) / 60);

/** 대기열의 index번째 곡이 나올 때까지 몇 분 남았는지 */
export const waitMinutes = (index: number) =>
  Math.round((now.seconds - now.at + queue.slice(0, index).reduce((sum, song) => sum + song.seconds, 0)) / 60);

/** 노래가 어디까지 나왔는지 10칸으로 그려요. */
export const progress = () => {
  const at = Math.min(9, Math.floor((now.at / now.seconds) * 10));
  return emoji('bar_on').repeat(at) + emoji('bar_knob') + emoji('bar_off').repeat(9 - at);
};

export const voteBoxes = () => emoji('vote_on').repeat(vote.yes) + emoji('vote_off').repeat(vote.need - vote.yes);
```

## 5. flow.ts

하위 명령은 두지 않아요. 이름만 치면 화면이 열리고, 나머지는 버튼으로 해요.

```ts
import { command } from 'discord-storyboard';

command('/재생', 'added', '이미 나오는 곡이 있음');
command('/재생', 'player', '나오는 곡이 없어서 바로 재생');
command('/재생', 'search', '여러 곡이 나옴');
command('/재생', 'added-many', '여러 곡이 담긴 링크');
command('/재생', 'search-none', '찾은 곡이 없음');
command('/재생', 'link-wrong', '틀 수 없는 링크');
command('/재생', 'queue-full', '대기열이 가득 참');
command('/재생', 'not-in-voice', '음성 채널에 없음');
command('/재생', 'other-voice', '다른 채널에서 재생 중');
command('/재생', 'wrong-channel', '신청 채널이 아님');
command('/재생', 'bot-permission', '봇 권한이 모자람');
command('/음악', 'player');
command('/음악', 'player-paused', '멈춰 둠');
command('/음악', 'player-idle', '나오는 곡이 없음');
command('/건너뛰기', 'skipped', '신청한 사람이나 DJ');
command('/건너뛰기', 'skip-vote', '남이 신청한 곡');
command('/건너뛰기', 'ended', '마지막 곡');
command('/건너뛰기', 'player-idle', '나오는 곡이 없음');
command('/건너뛰기', 'not-in-voice', '음성 채널에 없음');
command('/정지', 'stop-confirm', '대기열에 곡이 남음');
command('/정지', 'stopped', '대기열이 비어 있음');
command('/정지', 'player-idle', '나오는 곡이 없음');
command('/정지', 'no-dj', 'DJ가 아님');
command('/정지', 'not-in-voice', '음성 채널에 없음');
command('/대기열', 'queue');
command('/대기열', 'queue-empty', '신청한 곡이 없음');
command('/플레이리스트', 'playlists');
command('/플레이리스트', 'playlists-empty', '만든 것이 없음');
command('/음악설정', 'settings');
command('/음악설정', 'no-admin', '서버 관리 권한이 없음');
// 저절로 일어나는 일도 시작점이에요.
command('신청한 곡이 모두 끝남', 'ended');
command('음성 채널에 아무도 없음', 'left-alone');
command('곡을 틀 수 없음', 'track-error');
```

## 6. 화면

읽는 법이에요.

- **공개**는 채널의 모두에게 보이고, **나만**은 `{ ephemeral: true }`예요.
- 글 상자 안은 화면에 나오는 글 그대로예요. `${ }`는 `shared.ts`의 값이에요.
- 버튼과 메뉴는 `할일` "글자" (모양) → 갈 곳 순서예요. `custom_id`는 `화면:할일`로 써요. 모양을 안 적으면 `Secondary`예요.
- 갈 곳이 여럿이면 적힌 순서대로 `.to()`를 붙이고, 괄호 안은 두 번째 인자예요.
- 버튼이나 메뉴가 있으면 그 위에 구분선을 한 번 넣어요. `-#`로 시작하는 마지막 줄은 버튼 아래에 둬요.
- "표지"는 `Section`의 `Thumbnail`이고, 설명은 `${곡 제목} 표지`예요.

### 6.1 재생

#### `player` 재생 중
담당: 총괄. 공개, 봇 색, `now` 표지.

```text
-# ${emoji('eq')} 지금 나오는 곡
## ${now.title}
${now.artist}

${progress()}
${clock(now.at)} / ${clock(now.seconds)}

-# <@${requesterId}>님이 신청했어요. 반복 꺼짐, 소리 ${volume}%
```

첫째 줄 (이모지만)
- `pause` `pause` 이모지 (Primary) → `player-paused`, `not-in-voice` (음성 채널에 없음)
- `next` `next` 이모지 → `player` (신청한 사람이나 DJ), `skip-vote` (남이 신청한 곡), `ended` (마지막 곡), `not-in-voice` (음성 채널에 없음)
- `shuffle` `shuffle` 이모지 → `player` (대기열을 섞음), `no-dj` (DJ가 아님)
- `repeat` `repeat` 이모지 → `player` (꺼짐, 한 곡, 전체 순서로 바뀜), `no-dj` (DJ가 아님)
- `stop` `stop` 이모지 → `stop-confirm` (대기열에 곡이 남음), `stopped` (대기열이 비어 있음), `no-dj` (DJ가 아님)

둘째 줄
- `request` "노래 신청" → `song-form`
- `queue` "대기열 ${queue.length}곡" → `queue`, `queue-empty` (신청한 곡이 없음)
- `more` "더 보기" → `player-more`

#### `player-paused` 멈춤
담당: 재생. 공개, 봇 색, `now` 표지. `player`와 자리와 글이 같고 아래만 달라요.

- 첫 줄 글: `-# 멈춰 뒀어요`
- 첫 버튼: `play` `play` 이모지 (Primary) → `player`, `not-in-voice` (음성 채널에 없음)
- `next` `next` 이모지 → `player` (신청한 사람이나 DJ), `skip-vote` (남이 신청한 곡), `ended` (마지막 곡), `not-in-voice` (음성 채널에 없음)
- `shuffle` `shuffle` 이모지 → `player-paused` (대기열을 섞음), `no-dj` (DJ가 아님)
- `repeat` `repeat` 이모지 → `player-paused` (꺼짐, 한 곡, 전체 순서로 바뀜), `no-dj` (DJ가 아님)
- `stop`, `request`, `queue`, `more`는 `player`와 같아요 → `stop-confirm` (대기열에 곡이 남음), `stopped` (대기열이 비어 있음), `no-dj` (DJ가 아님), `song-form`, `queue`, `queue-empty` (신청한 곡이 없음), `player-more`

#### `player-idle` 나오는 곡 없음
담당: 재생. 나만, 봇 색.

```text
### 지금 나오는 곡이 없어요
제목이나 링크로 신청하면 바로 틀어 드려요.
```

- `request` "노래 신청" (Primary) → `song-form`
- `playlists` "플레이리스트" → `playlists`, `playlists-empty` (만든 것이 없음)

#### `player-more` 더 보기
담당: 더보기. 나만, 봇 색.

```text
### 더 보기
**${now.title}**
${now.artist}

소리 크기
```

"소리 크기" 바로 아래에 메뉴를 둬요.
- `volume` 메뉴 "소리 크기 고르기", 선택지 20%, 40%, 60%, 80%(기본값), 100%. 20%에는 "이야기하면서 듣기", 100%에는 "가장 크게" 설명 → `player-more`, `no-dj` (DJ가 아님)
- `filter` "음색" → `filter`
- `seek` "시간 이동" → `seek-form`, `no-dj` (DJ가 아님)
- `lyrics` "가사" → `lyrics`, `lyrics-none` (가사가 없음)
- 다음 줄: `save` "이 곡 저장" → `playlist-pick`, `playlist-form` (만든 것이 없음)

#### `seek-form` 시간 이동
담당: 더보기. 입력창. 제목 "시간 이동".

- 칸 `time`: 이름 "옮길 시각", 설명 "0:00부터 ${clock(now.seconds)}까지 적을 수 있어요", 예시 "1:30", 한 줄, 최대 8자
- 제출 → `player` (그 시각부터 나옴), `seek-wrong` (시각을 읽을 수 없음)

#### `seek-wrong` 시각 다시 적기
담당: 더보기. 나만, 색 없음.

```text
### 그 시각으로는 옮길 수 없어요
적은 값은 9:99예요. 0:00부터 ${clock(now.seconds)}까지 1:30처럼 적어 주세요.
```

- `retry` "다시 적기" (Primary) → `seek-form`

#### `filter` 음색
담당: 더보기. 나만, 봇 색.

```text
### 음색
고르면 몇 초 안에 바뀌고, 듣는 사람 모두에게 똑같이 들려요.
```

- `pick` 메뉴 "음색 고르기" → `filter`, `no-dj` (DJ가 아님)

| 선택지 | 설명 |
|---|---|
| 원래대로 (기본값) | 곡 그대로 들어요 |
| 저음 크게 | 베이스와 드럼이 커져요 |
| 느리고 몽롱하게 | 조금 느려지고 울려요 |
| 빠르고 높게 | 속도와 음이 올라가요 |
| 소리가 도는 느낌 | 이어폰으로 들으면 좋아요 |
| 목소리 줄이기 | 따라 부를 때 좋아요 |

- `back` "뒤로" → `player-more`

#### `lyrics` 가사
담당: 더보기. 나만, 봇 색. 지금 부르는 셋째 줄만 굵게 써요.

```text
### ${now.title}
${now.artist}

불 꺼진 거리를 천천히 걸어
가로등 하나둘 눈을 감을 때
**아직 파란 하늘 끝에 서서**
너의 이름을 작게 불러 봐
아침이 오기 전에
```

- `now` "지금 부르는 곳" → `lyrics`
- `back` "뒤로" → `player-more`

#### `lyrics-none` 가사 없음
담당: 더보기. 나만, 색 없음.

```text
### 가사를 찾지 못했어요
연주곡이거나 아직 가사가 올라오지 않은 곡이에요.
```

- `back` "뒤로" → `player-more`

#### `skip-vote` 넘기기 투표
담당: 재생. 공개, 봇 색.

```text
### 이 곡을 넘길까요?
**${now.title}**
${now.artist}

${voteBoxes()}
${vote.need}표 가운데 ${vote.yes}표가 모였어요

-# 듣는 사람 ${vote.listeners}명의 절반이 넘으면 넘어가요. 다시 누르면 내 표를 빼요
```

- `vote` "넘기기" (Primary) → `skip-vote` (표를 더하거나 뺌), `skipped` (표가 모임), `ended` (표가 모였고 마지막 곡), `not-in-voice` (음성 채널에 없음)

#### `skipped` 넘김
담당: 재생. 공개, 봇 색, `queue[0]` 표지.

```text
### ${now.title}, 넘겼어요
이제 **${queue[0].title}** 차례예요
${queue[0].artist}, ${clock(queue[0].seconds)}
```

- `player` "플레이어 보기" → `player`

#### `stop-confirm` 정지 확인
담당: 재생. 나만, 빨강.

```text
### 노래를 멈추고 나갈까요?
대기열에 남은 ${queue.length}곡이 모두 사라져요. 되돌릴 수 없어요.
```

- `yes` "멈추고 나가기" (Danger) → `stopped` (채널에 올라감)
- `no` "취소" → `player` (이 안내만 닫힘)

#### `stopped` 정지함
담당: 재생. 공개, 봇 색.

```text
### 노래를 멈추고 나왔어요
<@${requesterId}>님이 멈췄어요.
```

- `request` "노래 신청" (Primary) → `song-form`

#### `ended` 다 들었어요
담당: 재생. 공개, 봇 색.

```text
### ${emoji('lp')} 신청한 곡을 다 들었어요
이어서 들을 만한 곡을 골라 봤어요.

-# 5분 동안 신청이 없으면 음성 채널에서 나가요
```

- `pick` 메뉴 "이어서 틀 곡 고르기", 선택지는 `results`, 설명은 "가수, 길이" → `player`, `not-in-voice` (음성 채널에 없음)
- `request` "노래 신청" (Primary) → `song-form`
- `playlists` "플레이리스트" → `playlists`, `playlists-empty` (만든 것이 없음)

#### `left-alone` 나감
담당: 재생. 공개, 봇 색.

```text
### 아무도 없어서 나왔어요
대기열 ${queue.length}곡은 30분 동안 남겨 둘게요.
```

- `resume` "이어 듣기" (Primary) → `player`, `not-in-voice` (음성 채널에 없음), `player-idle` (30분이 지남)

#### `track-error` 틀 수 없는 곡
담당: 재생. 공개, 빨강.

```text
### 틀 수 없는 곡이라 넘겼어요
**${queue[1].title}**
비공개로 바뀌었거나 이 지역에서 들을 수 없는 곡이에요.
```

- `request` "다른 곡 찾기" → `song-form`

### 6.2 신청과 대기열

#### `song-form` 노래 신청
담당: 총괄. 입력창. 제목 "노래 신청".

- 칸 `query`: 이름 "제목이나 링크", 설명 "가수 이름을 같이 적으면 더 잘 찾아요", 예시 "유리창 파란 새벽", 한 줄, 최대 200자
- 제출 → `added`, `player` (나오는 곡이 없음), `search` (여러 곡이 나옴), `added-many` (여러 곡이 담긴 링크), `search-none` (찾은 곡이 없음), `link-wrong` (틀 수 없는 링크), `queue-full` (대기열이 가득 참), `not-in-voice` (음성 채널에 없음), `other-voice` (다른 채널에서 재생 중), `bot-permission` (봇 권한이 모자람)

#### `added` 신청됨
담당: 총괄. 공개, 봇 색. 곡은 `queue`의 마지막 곡이고 그 표지를 써요.

```text
### ${song.title}
${song.artist}, ${clock(song.seconds)}
${emoji('lp')} **${queue.length}번째**로 나와요. 약 ${waitMinutes(queue.length - 1)}분 뒤예요

-# <@${requesterId}>님이 신청했어요
```

- `request` "나도 신청하기" → `song-form`
- `queue` "대기열 보기" → `queue`

#### `added-many` 여러 곡 신청됨
담당: 신청. 공개, 봇 색. 곡은 `playlists[0]`이에요.

```text
### ${list.name}, ${list.count}곡
${emoji('lp')} **${queue.length + 1}번째**부터 차례로 나와요. 모두 들으면 ${duration(list.minutes)}이에요

-# <@${requesterId}>님이 신청했어요
```

- `request` "나도 신청하기" → `song-form`
- `queue` "대기열 보기" → `queue`

#### `search` 검색 결과
담당: 신청. 나만, 봇 색. 목록은 `results`예요.

```text
### 어떤 곡을 틀까요?
"${searchWord}"으로 찾은 곡이에요

**${song.title}**
${song.artist}, ${clock(song.seconds)}
```

- `pick` 메뉴 "신청할 곡 고르기", 선택지는 `results`, 설명은 "가수, 길이" → `added` (채널에 올라감), `player` (나오는 곡이 없음), `queue-full` (대기열이 가득 참), `not-in-voice` (음성 채널에 없음)
- `again` "다시 찾기" → `song-form`

#### `search-none` 찾은 곡 없음
담당: 신청. 나만, 색 없음.

```text
### 곡을 찾지 못했어요
가수 이름을 같이 적거나 링크를 붙여 보세요.
```

- `retry` "다시 찾기" (Primary) → `song-form`

#### `link-wrong` 틀 수 없는 링크
담당: 신청. 나만, 색 없음.

```text
### 이 링크는 틀 수 없어요
비공개이거나 지원하지 않는 곳의 링크예요. 제목으로 찾으면 나올 수도 있어요.
```

- `retry` "제목으로 찾기" (Primary) → `song-form`

#### `queue-full` 대기열 가득 참
담당: 신청. 나만, 색 없음.

```text
### 대기열이 가득 찼어요
${queueLimit}곡까지 담을 수 있어요. 몇 곡이 나온 뒤에 다시 신청해 주세요.
```

- `queue` "대기열 보기" → `queue`

#### `queue` 대기열
담당: 총괄. 나만, 봇 색. 한 쪽에 `pageSize`곡이고 첫 쪽을 보여요.

```text
### 대기열
${emoji('eq')} ${now.title}, ${now.artist}

**${i + 1}. ${song.title}**
${song.artist}, ${clock(song.seconds)}, ${song.by}님

-# 1/2쪽, 모두 ${queue.length}곡 ${queueMinutes}분
```

- `pick` 메뉴 "순서를 바꾸거나 뺄 곡 고르기", 선택지는 이 쪽의 곡, 설명은 "가수, 신청한 사람" → `queue-song`
- 둘째 줄: `prev` "이전" (못 누름), `next` "다음" → `queue` (다음 쪽)
- 셋째 줄: `request` "노래 신청" (Primary) → `song-form`
- `save` "플레이리스트로 저장" → `playlist-form`, `playlists-full` (더 만들 수 없음)
- `clear` "비우기" (Danger) → `queue-clear`, `no-dj` (DJ가 아님)

#### `queue-song` 대기열의 곡
담당: 신청. 나만, 봇 색. 곡은 `queue[1]`이고 그 표지를 써요.

```text
### ${song.title}
${song.artist}, ${clock(song.seconds)}
**2번째**로 나와요. 약 ${waitMinutes(1)}분 뒤예요

-# ${song.by}님이 신청했어요
```

- `first` "바로 다음에 틀기" → `queue` (첫 번째로 옮김), `no-dj` (DJ가 아님)
- `remove` "빼기" → `queue`, `queue-empty` (마지막 곡이었음), `no-dj` (신청한 사람도 DJ도 아님)
- `back` "뒤로" → `queue`

#### `queue-empty` 빈 대기열
담당: 신청. 나만, 봇 색.

```text
### 대기열이 비었어요
듣고 싶은 곡을 신청하면 차례로 틀어 드려요.
```

- `request` "노래 신청" (Primary) → `song-form`
- `playlists` "플레이리스트" → `playlists`, `playlists-empty` (만든 것이 없음)

#### `queue-clear` 비우기 확인
담당: 신청. 나만, 빨강.

```text
### 대기열을 비울까요?
기다리는 ${queue.length}곡이 모두 사라져요. 지금 나오는 곡은 계속 나와요.
```

- `yes` "비우기" (Danger) → `queue-empty`
- `no` "취소" → `queue`

### 6.3 공통 거절 안내

모두 담당은 설정이고, 나만 보이고, 색과 버튼이 없어요. 읽고 끝나는 안내예요.

#### `not-in-voice` 음성 채널 밖
담당: 설정.

```text
### 음성 채널에 먼저 들어와 주세요
노래가 나오는 채널에 들어온 뒤 다시 해 주세요.
```

#### `other-voice` 다른 채널에서 재생 중
담당: 설정.

```text
### 지금 <#${voiceChannelId}>에서 틀고 있어요
한 번에 한 채널에서만 틀 수 있어요. 그 채널로 오면 같이 들을 수 있어요.
```

#### `wrong-channel` 신청 채널이 아님
담당: 설정.

```text
### 노래는 <#${musicChannelId}>에서 신청해 주세요
이 서버는 신청하는 채널이 정해져 있어요.
```

#### `no-dj` DJ가 아님
담당: 설정.

```text
### DJ만 할 수 있어요
<@&${djRoleId}> 역할이 필요해요. 내가 신청한 곡은 DJ가 아니어도 넘기거나 뺄 수 있어요.
```

#### `bot-permission` 봇 권한 부족
담당: 설정.

```text
### 봇의 권한이 모자라요
서버 관리자에게 봇 역할의 **채널 보기**, **연결**, **말하기** 권한을 켜 달라고 해 주세요.
```

### 6.4 플레이리스트

#### `playlists` 플레이리스트
담당: 보관함. 나만, 봇 색. 목록은 `playlists`예요.

```text
### 내 플레이리스트
**${list.name}**
${list.count}곡, ${duration(list.minutes)}

-# ${playlistLimit}개 가운데 ${playlists.length}개를 만들었어요
```

- `pick` 메뉴 "열어 볼 플레이리스트 고르기", 설명은 "곡 수, 길이" → `playlist`, `playlist-empty` (담긴 곡이 없음)
- `new` "새로 만들기" → `playlist-form`, `playlists-full` (더 만들 수 없음)

#### `playlists-empty` 플레이리스트 없음
담당: 보관함. 나만, 봇 색.

```text
### 아직 플레이리스트가 없어요
자주 듣는 곡을 모아 두면 한 번에 틀 수 있어요.
```

- `new` "새로 만들기" (Primary) → `playlist-form`

#### `playlist` 플레이리스트 하나
담당: 보관함. 나만, 봇 색. `playlists[0]`의 첫 쪽이고 곡은 `playlistSongs`예요.

```text
### ${list.name}
**${i + 1}. ${song.title}**
${song.artist}, ${clock(song.seconds)}

-# 1/5쪽, 모두 ${list.count}곡 ${duration(list.minutes)}
```

- `remove` 메뉴 "뺄 곡 고르기", 선택지는 이 쪽의 곡, 설명은 가수 → `playlist` (고른 곡을 뺌), `playlist-empty` (마지막 곡이었음)
- 둘째 줄: `prev` "이전" (못 누름), `next` "다음" → `playlist` (다음 쪽)
- 셋째 줄: `play` "모두 틀기" (Primary) → `added-many` (채널에 올라감), `player` (나오는 곡이 없음), `queue-full` (대기열이 가득 참), `not-in-voice` (음성 채널에 없음)
- `rename` "이름 바꾸기" → `playlist-rename`
- 넷째 줄: `back` "뒤로" → `playlists`
- `delete` "지우기" (Danger) → `playlist-delete`

#### `playlist-empty` 곡이 없는 플레이리스트
담당: 보관함. 나만, 봇 색. 이름은 "새 플레이리스트"예요.

```text
### 새 플레이리스트
아직 담긴 곡이 없어요. 노래가 나올 때 플레이어의 **더 보기**에서 **이 곡 저장**을 누르면 담겨요.
```

- `rename` "이름 바꾸기" → `playlist-rename`
- `back` "뒤로" → `playlists`
- `delete` "지우기" (Danger) → `playlist-delete`

#### `playlist-form` 새 플레이리스트
담당: 보관함. 입력창. 제목 "새 플레이리스트".

- 칸 `name`: 이름 "이름", 설명 "40자까지 쓸 수 있어요", 예시 "비 오는 날 작업용", 한 줄, 최대 40자
- 제출 → `playlist` (대기열이나 나오는 곡을 담음), `playlist-empty` (빈 채로 만듦), `playlist-exists` (같은 이름이 있음)

#### `playlist-rename` 이름 바꾸기
담당: 보관함. 입력창. 제목 "이름 바꾸기".

- 칸 `name`: 이름 "새 이름", 설명 "40자까지 쓸 수 있어요", 지금 이름 `playlists[0].name`을 채워 둠, 한 줄, 최대 40자
- 제출 → `playlist`, `playlist-empty` (담긴 곡이 없음), `playlist-exists` (같은 이름이 있음)

#### `playlist-exists` 같은 이름
담당: 보관함. 나만, 색 없음.

```text
### 같은 이름이 이미 있어요
**${playlists[2].name}** 말고 다른 이름을 적어 주세요.
```

- `retry` "다시 적기" (Primary) → `playlist-form`, `playlist-rename` (이름을 바꾸던 중)

#### `playlist-pick` 저장할 곳
담당: 저장. 나만, 봇 색, `now` 표지.

```text
### 어디에 저장할까요?
**${now.title}**
${now.artist}, ${clock(now.seconds)}
```

- `pick` 메뉴 "플레이리스트 고르기", 선택지는 `playlists`, 설명은 곡 수 → `playlist-picked`, `playlist-full` (100곡이 다 참)
- `new` "새로 만들기" → `playlist-form`, `playlists-full` (더 만들 수 없음)
- `back` "뒤로" → `player-more`

#### `playlist-picked` 저장함
담당: 저장. 나만, 봇 색.

```text
### ${playlists[0].name}에 저장했어요
**${now.title}**까지 모두 ${playlists[0].count + 1}곡이에요.
```

- `open` "플레이리스트 열기" → `playlist`

#### `playlist-full` 곡이 가득 참
담당: 저장. 나만, 색 없음.

```text
### 이 플레이리스트는 가득 찼어요
하나에 ${playlistSongLimit}곡까지 담을 수 있어요. 다른 곳에 저장하거나 안 듣는 곡을 빼 주세요.
```

- `other` "다른 곳에 저장" (Primary) → `playlist-pick`

#### `playlists-full` 더 만들 수 없음
담당: 저장. 나만, 색 없음.

```text
### 플레이리스트를 더 만들 수 없어요
한 사람이 ${playlistLimit}개까지 만들 수 있어요. 안 쓰는 것을 지우면 새로 만들 수 있어요.
```

- `list` "플레이리스트 보기" → `playlists`

#### `playlist-delete` 지우기 확인
담당: 보관함. 나만, 빨강.

```text
### 이 플레이리스트를 지울까요?
**${playlists[0].name}**
담아 둔 ${playlists[0].count}곡이 모두 사라져요. 되돌릴 수 없어요.
```

- `yes` "지우기" (Danger) → `playlists`, `playlists-empty` (마지막 하나였음)
- `no` "취소" → `playlist`, `playlist-empty` (담긴 곡이 없음)

### 6.5 설정

#### `settings` 음악 설정
담당: 설정. 나만, 봇 색. 고르면 바로 저장돼요.

```text
### 음악 설정

**DJ 역할**
정지, 순서 바꾸기, 비우기를 할 수 있어요. 비워 두면 누구나 해요.

**신청 채널**
비워 두면 어디서나 신청할 수 있어요.

**넘기기 투표**
끄면 누구나 바로 넘겨요.

**비슷한 곡 이어 틀기**
신청한 곡이 끝나면 비슷한 곡이 나와요.

-# 바꾸면 바로 저장돼요
```

- `dj` 역할 메뉴 "DJ 역할 고르기", 기본값 `djRoleId`, 최소 0개 → `settings`
- `channel` 채널 메뉴(글 채널만) "신청 채널 고르기", 기본값 `musicChannelId`, 최소 0개 → `settings`, `channel-blocked` (봇이 쓸 수 없는 채널)
- `vote` "켜짐", "넘기기 투표" 글 옆의 버튼 → `settings`
- `similar` "꺼짐", "비슷한 곡 이어 틀기" 글 옆의 버튼 → `settings`

각 메뉴는 자기 설명 바로 아래에 둬요. 구분선은 메뉴 묶음과 켜고 끄는 묶음 사이에 한 번이에요.

#### `no-admin` 관리 권한 없음
담당: 설정. 나만, 색 없음, 버튼 없음.

```text
### 음악 설정은 서버 관리자만 바꿀 수 있어요
**서버 관리하기** 권한이 있는 사람에게 부탁해 주세요.
```

#### `channel-blocked` 쓸 수 없는 채널
담당: 설정. 나만, 색 없음.

```text
### 그 채널에는 글을 쓸 수 없어요
채널 설정에서 봇에게 **채널 보기**와 **메시지 보내기** 권한을 켠 뒤 다시 골라 주세요. 신청 채널은 바뀌지 않았어요.
```

- `back` "설정으로" → `settings`

## 7. 마지막 확인

[mcp-guide.md 10장](mcp-guide.md#10-definition-of-done)에 더해서 이것을 봐요.

- [ ] `player`와 `player-paused`의 버튼 자리가 똑같아요. 눌러도 버튼이 움직이지 않아요.
- [ ] 긴 제목(`queue[1]`)이 나오는 `queue`, `queue-song`, `track-error`, `playlist`를 휴대폰 너비로 봤어요.
- [ ] 메뉴가 있는 화면을 모두 펼쳐 봤어요: `player-more`, `filter`, `ended`, `search`, `queue`, `playlists`, `playlist`, `playlist-pick`, `settings`.
- [ ] 대기열 곡 수와 시간이 `player`, `queue`, `added`, `stop-confirm`, `queue-clear`, `left-alone`에서 서로 맞아요.
- [ ] `stop` 이모지가 어두운 카드에서 다른 버튼과 크기와 굵기가 비슷해요.
- [ ] 전체 흐름 그림은 편집기에서 프로젝트를 열어야 볼 수 있어요. 열려 있지 않으면 `get_project`의 `links`로 따라가고, 그렇게 했다고 말해요.
