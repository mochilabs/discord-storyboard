# 디스코드 화면 편집기

`discord.js` 빌더 코드로 봇 화면을 만들고, 화면 사이의 흐름을 그림으로 보면서 고쳐요.

```bash
npm install
```

```bash
npm run dev
```

`http://localhost:5190`에 프로젝트 목록이 나와요. Vite 없이 쓰려면 `npm run build` 뒤에 `npm start`예요.

## 프로젝트

- **열고 닫기:** 목록에서 고르면 열려요. 편집기 왼쪽 위의 프로젝트 이름을 누르면 다른 프로젝트로 바로 가거나 닫을 수 있어요. 프로젝트마다 주소가 달라서(`/?project=이름`) 창 여러 개에 따로 열어 둘 수 있어요.
- **폴더:** 프로젝트 하나가 저장소의 `projects/` 안에 있는 폴더 하나예요. 예전에 쓰던 `workspace/`도 목록에 나와요. 지운 프로젝트는 `projects/.deleted/`로 옮겨져요.
- **`.dstory` 파일:** 프로젝트를 이모지까지 파일 하나로 저장해서 보내거나 보관해요. 목록이나 편집기에 끌어다 놓으면 새 프로젝트로 열려요. 지금 프로젝트를 덮어쓰지 않아요.
- **다른 폴더 쓰기:** `STORYBOARD_DIR`에 프로젝트들이 든 폴더를 정하세요. 봇 저장소 안에 둔 프로젝트 하나의 폴더를 정하면 그것만 열려요.

## 화면 목록

명령이 두 개 이상이면 화면이 명령별로 묶여요. 가장 빨리 닿는 명령 아래에 놓이고, 거절 안내처럼 여러 명령이 바로 여는 화면은 따로 모여요. 흐름이 바뀌면 묶음도 저절로 바뀌어요. 명령 이름을 누르면 접히고, 오른쪽 클릭하면 그 명령의 흐름만 볼 수 있어요. "화면" 옆의 점 세 개에서 모두 접거나, 묶지 않고 볼 수 있어요.

## 터널로 열기

편집기는 이 컴퓨터에서만 열려요. 터널로 열려면 `STORYBOARD_OPEN=1`을 주세요. `npm run dev`는 `app/.env.local`에 적어 둬도 돼요. **그러면 주소를 아는 사람은 누구나 프로젝트를 읽고 고칠 수 있어요.**

## 코드

```ts
// screens/queue.ts: 파일 이름이 화면 ID예요
import { ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { emoji, screen } from 'discord-storyboard';

export default screen('대기열', new ContainerBuilder()
  .addTextDisplayComponents((text) => text.setContent('### 대기열'))
  .addActionRowComponents((row) => row.addComponents(
    new ButtonBuilder().setCustomId('queue:add').setLabel('곡 추가').setStyle(ButtonStyle.Primary).to('add'),
  )));
```

| 편집기에만 있는 것 | 하는 일 |
|---|---|
| `screen(제목, 빌더, { ephemeral })` | 화면 하나예요. `ModalBuilder`를 넣으면 입력창이에요 |
| `.to('화면', '상황')` | 버튼, 메뉴, 선택지, 입력창에서 갈 화면이에요 |
| `command('/이름', '화면', '상황')` | `flow.ts`에 적는 시작점이에요 |
| `emoji('이름')` | 올려 둔 커스텀 이모지예요 |

화면 파일은 `discord.js`, `discord-storyboard`, `../shared`만 불러올 수 있어요. "봇 코드 내보내기"는 이 표의 코드를 지우고 `discord.js`만 남겨요. 명령을 zip으로 받으면 화면 코드, 연결 정보(`flow.json`), 봇에 넣는 방법(`README.md`)이 들어 있어요.

## 단축키

| 키 | 하는 일 |
|---|---|
| Ctrl+P | 화면, 제목, 버튼 글자로 찾아가기 |
| Alt+N | 화면 만들기 |
| Alt+W, Alt+Shift+T | 탭 닫기, 다시 열기 |
| Alt+[, Alt+] | 이전 탭, 다음 탭 |
| Alt+V, Ctrl+B | 이 화면과 전체 흐름 바꾸기, 목록 여닫기 |
| F2, Delete | 목록에서 이름 바꾸기, 지우기. 코드의 `.to()` 안에서도 F2가 돼요 |
| 스페이스나 휠 버튼을 누르고 끌기, Ctrl+휠 | 그림 움직이기, 크기 바꾸기 |

## AI 에이전트와 쓰기 (MCP)

편집기 서버가 켜져 있으면 `http://localhost:5190/mcp`에서 MCP 도구를 써요. Claude Code, Codex, Gemini CLI, Antigravity, OpenCode, VS Code, Cursor 등에 추가하는 방법은 [README](../README.ko.md#ai-에이전트와-쓰기)에 있어요. 프로젝트가 여러 개면 에이전트는 편집기에 열려 있는 것을 쓰고, 여러 개가 열려 있으면 어느 것인지 물어요. 에이전트가 고친 것은 편집기에 바로 보이고, 도구의 답에는 코드를 돌려 찾은 문제가 들어 있어요. 서버가 직접 돌려 보니까 **편집기 창을 안 열어도 돼요.** 켜 둔 창이 있으면 만드는 과정이 보여요.

에이전트가 무엇을 읽고 고치는지는 이름이 달린 커서로 보여요. 따로 이름을 안 정하면 도구 이름(Claude, Codex, Gemini 등)이 나와요. 커서가 그 부품까지 간 다음에 바뀌고, 코드와 화면 목록에도 표시돼요. 화면은 부품 하나씩 차례로 놓여요. 가만히 보고 있으면 화면이 에이전트를 따라가고, 어디든 누르면 멈춰요.

위쪽의 **에이전트** 버튼을 누르면 오른쪽 패널에 에이전트마다 지금 무엇을 하는지, 몇 번째 부품인지, 그동안 무엇을 했는지 나와요. "따라가기"로 한 명을 따라가고, 한 일을 누르면 그 화면으로 가요. 에이전트 여럿이 같이 일할 때는 도구의 `agent`에 이름을 넣으라고 하면 커서가 따로 나와요.

`discord-design` 스킬(`.claude/skills/`, `.agents/skills/`)도 들어 있어요. 화면을 어떤 순서로 정하고 무엇을 확인하는지, 가져다 쓸 견본 화면이 적혀 있어서 에이전트가 화면을 만들 때 읽어요.

에이전트는 `see_screen`으로 화면을 그림으로 받아 봐요. 서버가 [takumi](https://takumi.kane.tw)로 그려서 브라우저가 필요 없고, 휴대폰 너비와 펼친 메뉴도 볼 수 있어요. 명령의 전체 흐름만은 선의 위치를 브라우저가 정해서 편집기 창이 열려 있어야 해요. 서버를 켠 컴퓨터에 한글 글꼴(Noto Sans CJK KR 등)이 있어야 글자가 제대로 나와요. 찍을 때 그 화면이 번쩍하고, 찍어 간 그림은 에이전트 패널에 남아서 누르면 크게 보여요(최근 40장).

## 화면 코드의 격리

받은 프로젝트의 코드는 남이 쓴 것일 수 있어요. 브라우저에서는 네트워크를 막은 Worker에서, 서버에서는 WebAssembly로 된 별도의 JS 엔진(QuickJS)에서 돌아요. 파일, 네트워크, Node에 닿을 수 없고, 2초가 넘거나 메모리를 너무 쓰면 멈춰요. 화면에 적힌 웹 그림은 서버가 https의 공개 주소에서만 받아요.

## 테스트

```bash
npm test
```

```bash
npm run test:browser
```

두 번째는 설치된 Chrome으로 편집기를 직접 눌러 봐요. 서버와 프로젝트 폴더를 따로 써서 열어 둔 편집기에는 영향이 없어요.
