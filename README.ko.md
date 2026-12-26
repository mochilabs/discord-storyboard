# discord-storyboard

[English](README.md) | **한국어**

디스코드 봇의 화면을 `discord.js` 코드로 만들고, 무엇을 누르면 어디로 가는지를 그림으로 보면서 고쳐요. 봇을 켜거나 디스코드에 올리지 않아도 돼요.

![왼쪽에 명령별로 묶인 화면 목록, 가운데 코드, 오른쪽에 버튼에서 다음 화면으로 선이 이어진 흐름도가 있는 편집기](docs/editor.png)

- **코드가 원본이에요.** 코드를 쓰면 그림이 바뀌고, 그림에서 부품을 끌거나 속성을 고치면 코드가 바뀌어요.
- **디스코드 제한을 바로 알려 줘요.** 한 줄 버튼 5개, 라벨 80자, 부품 40개 같은 제한을 넘거나 선이 끊기면 그 자리에 보여 줘요.
- **눌러 볼 수 있어요.** 시뮬레이터에서 버튼을 누르고 입력창을 내면서 흐름을 따라가요.
- **봇으로 가져가요.** `discord.js`만 쓰는 코드로 내보내거나, 명령 하나를 연결 정보와 함께 zip으로 받아요.
- **어떤 AI 에이전트와도 같이 써요.** Claude Code, Codex, Gemini, Cursor, Copilot, OpenCode처럼 MCP를 쓰는 도구면 화면을 만들고, 검사하고, 그림으로 봐요. 에이전트마다 이름 달린 커서로 보여서 따라가며 볼 수 있어요. 디스코드 화면을 디자인하는 스킬도 들어 있어요.

아직 만드는 중이고 npm에는 없어요. 디스코드와 똑같이 그리는 것이 아니라 알아볼 수 있게 그려요.

## 편집기 켜기

Node.js 22.18 이상이 필요해요.

```bash
git clone https://github.com/mochilabs/discord-storyboard.git
```

```bash
cd discord-storyboard/app && npm install && npm run dev
```

`http://localhost:5190`을 열고 새 프로젝트를 만들면 예시 화면이 들어 있어요. 쓰는 방법과 단축키는 [app/README.md](app/README.md)에 있어요.

## AI 에이전트와 쓰기

편집기는 MCP 서버이기도 해요(Streamable HTTP). 편집기를 켜 둔 채로, 쓰는 도구에 추가하세요.

| 도구 | 추가하는 방법 |
|---|---|
| Claude Code | `claude mcp add --transport http storyboard http://localhost:5190/mcp` |
| Codex | `codex mcp add storyboard --url http://localhost:5190/mcp` |
| Gemini CLI | `gemini mcp add --transport http storyboard http://localhost:5190/mcp` |
| Antigravity | `agy mcp add --type http storyboard http://localhost:5190/mcp` |
| OpenCode | `opencode mcp add storyboard --url http://localhost:5190/mcp` |
| VS Code (Copilot) | `code --add-mcp '{"name":"storyboard","type":"http","url":"http://localhost:5190/mcp"}'` |
| Cursor | `.cursor/mcp.json`에 이 저장소의 [.mcp.json](.mcp.json)과 같은 내용 |
| 그 밖의 도구 | HTTP 서버로 `http://localhost:5190/mcp` 추가. 로그인은 없어요 |

Claude Code처럼 `.mcp.json`을 읽는 도구는 이 폴더에서 열면 저절로 찾아요.

그다음 "/프로필 명령 화면 만들어 줘"처럼 시키면 돼요. 일하는 방법 전체는 에이전트가 읽는 [docs/mcp-guide.md](docs/mcp-guide.md)에 있어요. `discord-design` 스킬은 도구들이 주로 찾는 `.claude/skills/`와 `.agents/skills/`에 있어요. 스킬을 못 쓰는 도구라면 `.claude/skills/discord-design/SKILL.md`를 읽으라고 하세요.

## 편집기 없이 쓰기

JSON이나 코드로 HTML 파일 하나를 만들 수도 있어요. 아래는 그 방법이에요.

## JSON으로 만들기

```bash
npm install
npm run build
node dist/cli.js examples/queue.json -o out/queue.html
```

`flows`가 없으면 화면 미리보기만 나오고, 있으면 흐름도가 나와요. 문제가 있으면 터미널과 HTML 위쪽에 보여 주고, 오류가 있으면 종료 코드가 1이에요.

```jsonc
{
  "title": "페이지 제목",
  "options": {
    "lang": "ko",                         // 기본은 "en"
    "timeZone": "Asia/Seoul",             // 기본은 "UTC"
    "names": { "users": { "123": "민지" }, "roles": {}, "channels": {} },
    "emoji": { "repeat": "./repeat.png" }, // 이름이나 ID. 없으면 디스코드 주소에서 불러와요
    "media": { "cover.jpg": "./cover.jpg" }, // attachment://cover.jpg
    "app": { "name": "내 봇", "avatar": "./avatar.png" }
  },
  "screens": {
    "queue": { "title": "대기열", "message": [ /* 컴포넌트 */ ], "ephemeral": true },
    "move":  { "title": "곡 옮기기", "modal": { "title": "곡 옮기기", "components": [] } }
  },
  "flows": [{
    "title": "대기열 정리하기",
    "start": "/대기열",
    "links": [
      { "from": "/대기열", "to": "queue", "main": true },
      { "from": "queue", "press": "queue:move", "option": "number", "to": "move" },
      { "from": "move", "submit": true, "to": "queue" },
      { "from": "queue", "when": "담긴 곡이 없음", "to": "empty" }
    ]
  }]
}
```

- `press`는 `custom_id`예요. 뒤에 번호가 붙는 ID는 `{ "pattern": "^queue:pick:" }`로 적어요.
- `from`이 `/`로 시작하거나 흐름의 `start`면 화면이 아니라 명령으로 봐요.
- `main: true`인 연결이 가장 흔한 길이에요. 파란 선과 번호가 붙어요.
- 여러 흐름에 나오는 화면은 한 흐름에만 그려요. 화면의 `home`으로 어느 흐름인지 정할 수 있어요.

## 코드에서 쓰기

```ts
import { storyboard } from 'discord-storyboard';

const board = storyboard({
  lang: 'ko',
  screens: { queue: { title: '대기열', message: queueView(sample) } }, // discord.js 빌더나 JSON
  flows: [{ links: [{ from: '/queue', to: 'queue' }] }],
});

board.check(); // [{ level: 'error', rule: 'unknown-id', screen: 'queue', message: '...' }]
board.html();  // 파일 하나로 열리는 HTML
```

`press`에는 정규식과 함수도 넣을 수 있어요.

## 검사하는 것

| 규칙 | 내용 | 수준 |
|---|---|---|
| `unknown-screen` | 없는 화면으로 가는 연결 | 오류 |
| `unknown-id`, `unknown-option`, `no-submit` | 화면에 없는 `custom_id`, 선택지, 제출 | 오류 |
| `duplicate-id` | 겹치는 `custom_id` | 오류 |
| `button` | 스타일이 빠졌거나 글자와 이모지가 모두 없는 버튼 | 오류 |
| `placement` | 둘 수 없는 자리의 부품(줄 밖의 버튼, 컨테이너 안의 컨테이너 등), 빠진 `accessory`와 `component` | 오류 |
| `components`, `row`, `count`, `text-length`, `length` | 부품 40개, 한 줄 버튼 5개, 선택지 25개, 글자 4,000자, 라벨과 ID 길이 | 오류 |
| `value` | 최소와 최대 개수, 링크와 그림 주소의 형식, 겹치는 선택지 값, 입력창 안의 비활성 부품 | 오류 |
| `invalid-screen`, `unknown-type` | 그릴 수 없는 화면이나 부품 | 오류 |
| `unlinked` | 연결이 없는 버튼과 메뉴 | 경고 |
| `unreachable` | 갈 수 없는 화면 | 경고 |
| `crowded` | 한 흐름에 화면이 20개를 넘음 | 경고 |

한 부품에 관한 문제에는 `component`와 `field`가 붙어서, 어느 부품의 무엇인지 알 수 있어요. `measure()`는 부품과 글자를 얼마나 썼는지 세어 줘요.

## 개발

```bash
npm test
```

`npm run examples`는 모든 부품 견본(`examples/preview.json`)을 `out/preview.html`로 만들어요.

## 안전

편집기는 켠 컴퓨터에서만 열려요. `STORYBOARD_OPEN=1`로 터널에 열면 **주소를 아는 사람은 누구나 프로젝트를 읽고 고칠 수 있어요.** 화면 코드는 파일과 네트워크에 닿을 수 없는 곳에서 돌아요. 여기에 구멍을 찾으면 [SECURITY.md](SECURITY.md)대로 알려 주세요.

discord-storyboard는 Discord가 만들거나 Discord와 제휴한 것이 아니에요.

## 라이선스

[MIT](LICENSE)
