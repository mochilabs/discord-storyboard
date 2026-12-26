# 디스코드 화면 편집기

`discord.js` 빌더 코드로 봇 화면을 만들고, 화면 사이의 흐름을 그림으로 보면서 고쳐요.

```bash
npm install
```

```bash
npm run dev
```

`http://localhost:5190`이 열려요. 프로젝트는 저장소의 `workspace/` 폴더에 저장돼요. 다른 폴더를 쓰려면 `STORYBOARD_DIR`을 정하세요. Vite 없이 쓰려면 `npm run build` 뒤에 `npm start`예요.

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

## Claude에서 쓰기 (MCP)

편집기 서버가 켜져 있으면 `http://localhost:5190/mcp`에서 MCP 도구를 써요. 이 저장소에는 `.mcp.json`이 있어서, 여기서 Claude Code를 새로 열고 허용하면 돼요. Claude가 고친 것은 편집기에 바로 보이고, 도구의 답에는 편집기가 코드를 돌려 찾은 문제가 들어 있어요. 문제를 보려면 편집기 창이 하나 열려 있어야 해요.

Claude가 무엇을 읽고 고치는지는 이름이 달린 커서로 보여요. 커서가 그 부품까지 간 다음에 바뀌고, 코드와 화면 목록에도 표시돼요. 그림 위의 이름을 누르면 화면과 코드가 따라가고, 다른 곳을 누르면 멈춰요. 에이전트 여럿이 같이 일할 때는 도구의 `agent`에 이름을 넣으라고 하면 커서가 따로 나와요.

## 테스트

```bash
npm test
```

```bash
npm run test:browser
```

두 번째는 설치된 Chrome으로 편집기를 직접 눌러 봐요. 서버와 프로젝트 폴더를 따로 써서 열어 둔 편집기에는 영향이 없어요.
