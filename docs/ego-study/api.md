# ego lite 공개 API 목록

- 조사한 날: 2026-12-08 · 앱 `ego-browser 0.6.4.31` (chromium 158.0.8127.89, node v26.13.0) · 안내문 `ego-browser skill` **v2.2.1 (macos)**, 22,645바이트
- 읽은 것: `ego-browser skill`, `ego-browser --help`, `help import|skill|upgrade|nodejs`, 스크립트 안 `help()`(15,681바이트)와 이름마다 `help("<이름>")` 74번(묶음 도움말과 글자까지 같았다), 안내문 폴더의 참고 글 `references/clearing-state.md`·`install*.md`.
- 하지 않은 것: 앱 꾸러미 열기, 전역 객체 안의 문서에 없는 이름을 부르거나 속 보기, `profiles()` 부르기, `import`·`upgrade`.
- 아래 설명은 우리 말로 새로 쓴 한 줄이다. 받는 값의 이름과 오류 코드 이름만 ego 의 것을 그대로 적는다.
- 상태 열: **확인** = `probes/` 에서 직접 불러 봄, **미시험** = 안내문·도움말에만 있음.

## 숫자

| 묶음 | 수 |
|---|---|
| 전역 함수 | 5 |
| TaskSpace(작업 공간) | 14 |
| Page(탭) | 34 |
| Page.mouse | 5 |
| Page.keyboard | 6 |
| Download(내려받기) | 8 |
| FileChooser(파일 고르기 창) | 2 |
| **합계** | **74** |

이 가운데 한 번이라도 직접 불러 본 것 67, 한 번도 안 부른 것 7(`profiles`, `handOff` — 둘 다 과제에서 금지, `mouse.down`, `mouse.up`, `Download.cancel`, `Download.delete`, `Page.targetId` — 영수증의 `targetId` 만 봄). 불러는 봤지만 한쪽 경우만 본 것이 넷 있다: `takeOverTaskSpace`(끝난 공간에서 멈춤만), `userPage`(있음만), `waitForControl`(곧바로 끝남만), `TaskSpace.cdp`(거절과 "없는 메서드"만). 아래 표의 상태 열이 근거다.

## 스크립트를 돌리는 길 (명령줄)

| 이름 | 받는 값 | 하는 일 | 상태 |
|---|---|---|---|
| `ego-browser nodejs` | `-e <코드>`, 표준 입력, `--session <id>`, `--timeout-ms <ms>`(1~600000, 기본 60000), `--sdk-path` | 내장 Node 에서 스크립트 한 번 돌리기. 꼭대기 `await` 가 되고 ego 전역이 미리 들어 있다. 한 번에 64MiB 까지 | 확인 |
| `--session <id>` | 영소문자·숫자·`-` 1~64자 | 같은 id 끼리 Node 런타임 하나를 이어 써 꼭대기 변수가 남는다. 마지막 식의 값을 줄이지 않고 찍는다. 시간 넘김·`process.exit()`·호출한 쪽이 죽으면 런타임을 새로 짓고 "rebuilt" 한 줄을 붙인다 | 확인 |
| `ego-browser skill` | `--sdk-path` | 이 판의 안내문 찍기 | 확인 |
| `ego-browser help <topic>` | import, skill, upgrade, nodejs | 명령줄 도움말 | 확인 |
| `ego-browser import`, `upgrade` | — | 다른 브라우저 자료 가져오기, 자체 업데이트 | 미시험(과제에서 금지) |
| `--ego-server-name=<이름>` | 64자 이내 | 이름 붙은 브라우저 서비스에 붙기 | 미시험 |

## 전역 함수 (5)

| 이름 | 받는 값 | 돌려주는 것 | 오류 | 우리 말 설명 | 상태 |
|---|---|---|---|---|---|
| `profiles()` | — | 프로필 목록 | — | 새 작업 공간에 쓸 브라우저 프로필 목록. 사람이 특정 프로필을 말할 때만 | 미시험(금지) |
| `listTaskSpaces()` | — | `[{ id, name, taskId, ownership, createdBy, pinned, profileId, profileName, recentTabTitles }]` | — | 에이전트·사람 소유 작업 공간 전부. **사람 것도 이름·최근 탭 제목까지 보인다** | 확인 |
| `taskSpace(nameOrId, { profileId? })` | 이름(새로 만들거나 같은 이름 재사용) 또는 숫자 id | TaskSpace | `EGO_TASK_SPACE_NAME_IN_USE`(그 이름을 사람이 가짐), 없는 id 면 "그런 공간 없음" 오류 | 작업 공간 열기. 새것은 탭 `p1` 하나로 시작 | 확인 |
| `claimTaskSpace(spaceId)` | id | TaskSpace(탭에 라벨 없음) | — | 사람 소유가 된 공간(결과 탭을 남기고 끝낸 것 포함)을 사람 허락 뒤 되찾기 | 확인 |
| `takeOverTaskSpace(spaceId)` | id | TaskSpace | 끝난 공간이면 "멈춤" 안내 | 사람에게 넘긴 공간을 사람 허락 뒤 되찾기 | 확인(끝난 공간에 부른 경우만) |

## TaskSpace (14)

| 이름 | 받는 값 | 돌려주는 것 | 오류 | 우리 말 설명 | 상태 |
|---|---|---|---|---|---|
| `spaceId` | — | 숫자 | — | 바뀌지 않는 id | 확인 |
| `name` | — | 글 | — | 사람이 읽는 이름 | 확인 |
| `ownership` | — | `agent` / `user` / `agentDelegatedToUser` | — | 이 핸들을 만들 때의 소유 상태 | 확인 |
| `page(label)` | `p1` 같은 라벨 | Page 핸들(늘 참) | 쓸 때 "그 라벨 없음 + 있는 라벨 목록" 오류 | 이미 있는 탭을 라벨로 가리키기. 만들지 않음 | 확인 |
| `userPage()` | — | Page | — | 되찾을 때 사람이 보던 탭 | 확인(있음만) |
| `pages()` | — | 라벨 붙은 Page 목록 | — | 관리하는 탭들 | 확인 |
| `tabs()` | — | `[{ label?, page, targetId, title, url, active, openedBy }]` | — | 관리 밖 탭까지 공간 안 모든 탭 | 확인 |
| `newPage()` | — | 빈 Page(다음 라벨) | 탭 수 한도 | 새 탭. 라벨은 닫아도 다시 쓰지 않는다(p2 닫고 새로 열면 p3) | 확인 |
| `adopt(page, { as? })` | `tabs()` 의 `page` | Page | — | 관리 밖 탭을 관리 안으로. `as` 로 라벨을 고를 수 있다 | 확인 |
| `release(label)` | 라벨 | — | 에이전트가 연 탭이면 거절 | 출처 모를 탭을 닫지 않고 사람에게 돌려주기 | 확인(거절만) |
| `waitForControl({ interval?, timeout? })` | ms | — | 시간 넘김 | 제어가 에이전트에게 올 때까지 기다리기(빼앗지 않음) | 확인(바로 끝나는 경우만) |
| `handOff()` | — | — | — | 공간의 제어를 사람에게 넘기기(로그인, 사람 확인, 2단계 인증) | 미시험(금지) |
| `finish({ keep })` | `"all"` 또는 라벨 배열(필수) | `{ spaceId, closedSpace, keptManagedLabels, closedManagedLabels, preservedUnmanagedCount }` | `keep` 없으면 TypeError | 일 끝내기. `[]` 면 공간을 닫고, 라벨을 주면 그 탭만 사람 소유로 남김. 사람 탭이 있으면 공간은 안 닫힘 | 확인 |
| `cdp(method, params?, { timeout? })` | `Target.*`, `Browser.*` 만 | CDP 답 | 다른 도메인이면 TypeError | 브라우저 수준 저수준 명령 | 확인(거절, 없는 메서드) |

## Page — 상태와 관찰

| 이름 | 받는 값 | 돌려주는 것 | 오류 | 우리 말 설명 | 상태 |
|---|---|---|---|---|---|
| `label`, `spaceId`, `openedBy`, `targetId` | — | 값 | — | 탭 라벨, 공간 id, 누가 열었나(`agent`/`unknown`/사람), 브라우저 대상 id(다음 호출에 들고 가지 말 것) | 확인(`targetId` 만 미시험) |
| `url()`, `title()` | — | 글 | — | 지금 주소·제목 | 확인 |
| `info()` | — | `{ url, title, w, h, sx, sy, pw, ph, dialog? }` | — | 화면 크기·스크롤·떠 있는 대화 상자 | 확인 |
| `snapshot({ scope?, root?, includeActionMarks?, includeStableLocator? })` | scope `only_within_viewport`(기본) / `full_page` / `subtree`(+`root: "@n"`) | 글 | subtree 에 root 없으면 TypeError | 뜻 구조 글. 줄마다 역할·이름·ref·다시 찾는 법(loc)·주소 | 확인 |
| `screenshot({ path?, fullPage?, clip?, scale?, raw? })` | 절대 경로 | 파일 경로 | 상대 경로 TypeError, 드물게 `EGO_PAGE_UNRESPONSIVE` | PNG 저장. 경로 없으면 시스템 임시 폴더 | 확인 |
| `events()` | — | CDP 사건 배열 | — | 쌓인 사건을 읽고 비우기 | 확인 |

## Page — 이동과 기다리기

| 이름 | 받는 값 | 돌려주는 것 | 오류 | 우리 말 설명 | 상태 |
|---|---|---|---|---|---|
| `goto(url, { referer?, timeout?, waitUntil? })` | waitUntil `commit`/`domcontentloaded`/`load`(기본)/`networkidle` | `{}` | `EGO_NAVIGATION_TIMEOUT` (`committed`, `stopped`, `url`, `readyState`, `waitUntil`, `timeoutMs`) | 이동. 시간 안에 시작도 못 한 이동은 멈춰서 탭이 앞 문서에 남는다 | 확인 |
| `reload({ timeout?, waitUntil? })` | 같음 | `{}` | 같음 | 새로 고침 | 확인 |
| `waitForURL(m, { timeout? })` | 정확한 글, glob, RegExp, URL 받는 함수 | — | 시간 넘김(마지막 주소 포함) | 주소 기다리기 | 확인 |
| `waitForSelector(sel, { timeout?, state? })` | state `attached`/`detached`/`visible`/`hidden` | `true` | 시간 넘김 | 요소 상태 기다리기 | 확인 |
| `waitForLoadState(state?, { timeout?, idleMs? })` | `load` 기본, `domcontentloaded`, `networkidle` | — | — | 적재 상태 기다리기 | 확인 |
| `waitForFunction(fn, arg?, { timeout?, polling? })` | 페이지 함수, polling 기본 100 | `true`(값이 아님) | 시간 넘김(마지막 주소·제목) | 페이지 조건 기다리기 | 확인 |
| `waitForTimeout(ms)` | ms | — | — | 정해진 시간 쉬기(탭을 앞으로 가져오지 않음) | 확인 |
| `waitForEvent("popup"|"download", { timeout? })` | 사건 이름 | Page 또는 Download | 시간 넘김 | 새 창·내려받기 기다리기. 동작 전에 걸어 둔다 | 확인 |

## Page — 요소 동작

선택자는 모두 같은 문법을 받는다(`behavior.md` B2). 누르기류는 기본 3000ms 안에 쓸 수 있게 되기를 기다리지만, 쪽이 조용한데 아무것도 안 걸리면 그 전에 끊는다.

| 이름 | 받는 값 | 돌려주는 것 | 오류 | 우리 말 설명 | 상태 |
|---|---|---|---|---|---|
| `click(sel, { button?, clickCount?, delay?, position?, force?, timeout?, label? })` | — | 영수증 `{ popups?, dialog? }` | `ElementResolutionError`(`kind` permanent/transient) | 진짜 입력으로 누르기. 필요하면 먼저 스크롤 | 확인 |
| `dblclick(sel, {…})` | — | 영수증 | 같음 | 두 번 누르기 | 확인 |
| `hover(sel, {…})` | — | 영수증 | 같음 | 마우스 올리기 | 확인 |
| `dragAndDrop(src, dst, { sourcePosition?, targetPosition?, … })` | — | 영수증 | 같음 | 끌어 놓기 | 확인 |
| `fill(sel, value, { clearFirst?, timeout? })` | — | 영수증 | 입력 칸 아니면 Error, `label` 주면 TypeError | 칸 채우기(감싼 요소면 안의 유일한 칸으로) | 확인 |
| `selectOption(sel, v, { timeout? })` | 값/보이는 글/`{ value?, label?, index? }`/배열/`null` | 고른 값 배열 | 없는 항목이면 시간 넘김까지 기다린 뒤 실패(항목 목록을 보여 줌) | 목록 고르기. `null` 로 비우기는 안내와 달리 한 줄 목록에서 비워지지 않음(B11.4) | 확인 |
| `focus(sel)` | — | — | — | 초점 | 확인 |
| `press(sel, chord, { delay?, timeout? })` | `Enter`, `ControlOrMeta+a` | — | 모르는 키 Error | 한 요소에 초점 두고 키 | 확인 |
| `setInputFiles(sel, paths)` | 절대 경로(배열) | 영수증 | 상대 경로 TypeError | 파일 칸에 파일 고르기 | 확인 |
| `waitForFileChooser({ timeout? })` | — | FileChooser | `EGO_FILE_CHOOSER_TIMEOUT` | 누르면 열리는 파일 고르기 창 가로채기. 누르기 전에 건다 | 확인 |
| `FileChooser.isMultiple()` | — | 참/거짓 | — | 여러 파일 되나 | 확인 |
| `FileChooser.setFiles(paths)` | — | `{ dialog? }` | — | 가로챈 창에 파일 넣기 | 확인 |
| `close()` | — | — | 닫힌 뒤 쓰면 "닫힌 탭" 오류 | 탭 닫기(사라졌는지 확인까지) | 확인 |

## Page — 대화 상자

| 이름 | 받는 값 | 돌려주는 것 | 오류 | 우리 말 설명 | 상태 |
|---|---|---|---|---|---|
| `acceptDialog(promptText?)` | prompt 에 넣을 글 | 떠 있었으면 `true`, 없으면 `false` | — | 확인 누르기 | 확인 |
| `dismissDialog()` | — | 같음 | — | 취소 누르기 | 확인 |
| (대화 상자가 뜬 채 다른 호출) | — | — | `EGO_PAGE_DIALOG_OPENED` (`PageDialogOpenedError`, 필드 `method`, `sessionId`, `dialog`) | 먼저 처리하라는 안내 | 확인 |

## Page — 페이지 코드와 요청

| 이름 | 받는 값 | 돌려주는 것 | 오류 | 우리 말 설명 | 상태 |
|---|---|---|---|---|---|
| `evaluate(fnOrString, arg?)` | 함수(바깥 변수 못 읽음), JSON 인자 하나 | JSON 값 | `EGO_PAGE_EVALUATION_TIMED_OUT`(`timeoutMs`, `executionStopped`, `mayHaveLateEffects`, `pageResponsive`, `stopped`, `currentUrl`) | 페이지 안에서 코드 돌리기. 안전 시간 15초 | 확인 |
| `fetch(url, opts?)` | `method`, `headers`, `body`, `timeout`, `saveAs`, `cache`, `credentials`, `integrity`, `keepalive`, `mode`, `redirect`, `referrer`, `referrerPolicy` | `{ ok, status, statusText, url, headers, body }` 또는 `saveAs` 면 body 대신 `savedPath` | CORS 실패, 시간 넘김 | 그 탭의 쿠키로 요청 | 확인 |
| `cdp(method, params?, { timeout? })` | Page·Runtime·DOM·Network·Input 등 | CDP 답 | params 에 `sessionId` 넣으면 TypeError | 탭 수준 저수준 명령. 쓰면 ref 가 무효 | 확인(Runtime.evaluate 하나) |

## Page.mouse (5), Page.keyboard (6)

| 이름 | 받는 값 | 우리 말 설명 | 상태 |
|---|---|---|---|
| `mouse.click(x, y, { button?, clickCount?, delay?, label? })` | CSS 픽셀 | 좌표 누르기 | 확인 |
| `mouse.move(x, y, { steps?, label? })` | — | 좌표로 옮기기 | 확인 |
| `mouse.down({ button?, clickCount? })`, `mouse.up(…)` | — | 누른 채/떼기 | 미시험 |
| `mouse.wheel(dx, dy, { label? })` | — | 지금 위치에서 짧은 휠 | 확인 |
| `keyboard.down(key)`, `keyboard.up(key)` | — | 키 누른 채/떼기 | 확인 |
| `keyboard.press(chord, { delay? })` | `ControlOrMeta+a` 같은 꼴 | 키 하나 또는 조합 | 확인 |
| `keyboard.type(text, { delay? })` | — | 실제 키로 치기(한글 됨) | 확인 |
| `keyboard.insertText(text)` | — | 키 사건 없이 글 넣기 | 확인 |
| `keyboard.paste(textOrContent)` | 글 또는 `{ text, html? }` | 운영체제 붙여넣기 후 클립보드 되돌림 | 확인(1회) |

## Download (8)

| 이름 | 우리 말 설명 | 상태 |
|---|---|---|
| `page()` | 내려받기를 시작한 탭 | 확인 |
| `url()`, `suggestedFilename()` | 주소, 브라우저가 권하는 파일 이름 | 확인 |
| `saveAs(absPath)` | 끝날 때까지 기다려 정한 경로로 복사(폴더 만듦) | 확인 |
| `path()` | 이 호출 동안만 있는 임시 파일 경로 | 확인 |
| `failure()` | 실패 까닭 또는 `null` | 확인 |
| `cancel()`, `delete()` | 취소, 임시 파일 지우기 | 미시험 |

## 오류 코드 모음

| 코드(또는 이름) | 언제 | 근거 |
|---|---|---|
| `EGO_NAVIGATION_TIMEOUT` / `PageNavigationTimeoutError` | `goto`·`reload` 시간 넘김 | 확인 |
| `EGO_PAGE_DIALOG_OPENED` / `PageDialogOpenedError` | 대화 상자가 뜬 탭에 다른 호출 | 확인 |
| `EGO_PAGE_EVALUATION_TIMED_OUT` / `PageEvaluationTimeoutError` | `evaluate` 안전 시간(15초) 넘김 | 확인 |
| `EGO_FILE_CHOOSER_TIMEOUT` | 파일 고르기 창이 안 열림 | 확인 |
| `EGO_DEADLINE` | `--session` 스크립트가 `--timeout-ms` 넘김(종료 코드 1, 런타임 새로 지음) | 확인 |
| `ElementResolutionError` (`kind: permanent`/`transient`) | 선택자가 0개·여러 개·낡은 ref·잘못된 문법, 동작 시간 넘김 | 확인 |
| `EGO_PAGE_UNRESPONSIVE` | 이동이 걸린 탭에 다른 호출이 한도까지 기다린 뒤, 또는 화면 사진 15초 | 안내문에만(httpbin 은 10초 안에 끝나 재현 안 됨) |
| `EGO_TASK_SPACE_NAME_IN_USE` | 사람 소유 공간의 이름으로 `taskSpace(name)` | 도움말에만 |
| (코드 없는 TypeError) | 잘못된 인자: 모르는 옵션, 상대 경로, `keep` 없음, `sessionId` 섞기 | 확인. 문구에 바른 서명을 같이 보여 준다 |

## 문서 밖에 있는 것 (이름만, 부르지 않음)

- 안내문 폴더에 `learnings/<사이트>/` 묶음(사이트별 설명 글 + 도구 목록 `manifest.json`)이 있다. 안내문 본문은 이것을 말하지 않는다. 사이트마다 쪽 구조·주소 꼴·자주 쓰는 선택자를 적은 글과 이름 붙은 추출 도구를 둔 모양이다(설명 글과 목록만 읽음, 도구 코드는 읽지 않음).
- 스크립트 전역에는 도움말에 없는 이름이 수십 개 더 있다(예전 판 함수로 보임). 문서에 없으므로 이 목록과 숫자에서 뺐다.
