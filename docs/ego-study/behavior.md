# ego lite 겉 동작 관찰

- 2026-12-08, ego lite 0.6.4.31 · 안내문 v2.2.1. 시험 스크립트는 `probes/` 에 있다(`_h.mjs` 공용 도구, `01`~`10`, 정리 `99`). 원본 출력은 저장소에 두지 않았다(프로필 이름 같은 개인 정보가 섞여 있어서). 아래 견본은 공개 연습 사이트 내용만, 필요한 줄만 옮겼다.
- 연습 사이트만 썼다: quotes.toscrape.com, books.toscrape.com, httpbin.org, the-internet.herokuapp.com. 제출·로그인은 하지 않았고(로그인 칸은 채우기만), 사람에게 넘기기(`handOff`)는 하지 않았다.
- 만든 작업 공간: 63(본 시험), 64·65(생애 시험), 임시 하나. 모두 `finish({ keep: [] })` 로 닫았고 새 프로세스의 `listTaskSpaces()` 에서 사라진 것을 확인했다.
- 근거 열: **확인** = 이번에 직접 해서 본 것, **안내문** = 안내문·도움말에만 있고 해 보지 못한 것.
- 각 줄의 꼴: 무엇을 하면 → 무엇이 나온다 → 우리(mab) 쪽 계약 초안.

## 셈

| 묶음 | 관찰 기능 수 | 그중 확인 |
|---|---|---|
| B1 스냅숏 | 6 | 6 |
| B2 요소 찾기 | 6 | 6 |
| B3 누르기 전 스크롤·영수증 | 2 | 2 |
| B4 쪽 이동 멈춤 | 3 | 2 |
| B5 기다리기 | 5 | 5 |
| B6 새 창 | 2 | 2 |
| B7 대화 상자 | 4 | 4 |
| B8 내려받기 | 2 | 2 |
| B9 파일 올리기 | 2 | 2 |
| B10 page.fetch | 2 | 2 |
| B11 키보드·붙여넣기·목록·끌어 놓기 | 5 | 5 |
| B12 프레임 | 3 | 3 |
| B13 작업 공간 상태 | 8 | 7 |
| B14 스크립트 실행·세션 | 3 | 3 |
| B15 사람에게 넘기기 | 1 | 0 |
| **합계** | **54** | **51** |

## B1 스냅숏 (probes/01, 10)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 1.1 | `page.snapshot()` (quotes 첫 쪽) | 첫 줄은 대괄호 머리말 한 줄: 탭 라벨과 제목, 작업 공간 이름과 id, 관리하는 탭 수와 관리 밖 탭 수, 그리고 공간 안 탭 목록(지금 탭에 표시). 이어 들여쓰기 나무. 줄 꼴은 `역할 "이름" [ref=N, loc=<다시 찾는 법>, url=<주소>]`, 글은 `text "…"`. 7,199바이트, 137줄, 12~30ms | 확인 | 스냅숏 첫 줄에 탭 id·작업 공간·탭 수를 넣어, 에이전트가 따로 `tab list` 를 부르지 않게 한다 |
| 1.2 | 화면보다 긴 쪽 | 끝에 대괄호 한 줄: 화면 아래에 내용이 더 있다는 표시, 지금 scrollY(0), 화면 높이(1104)와 쪽 높이(1800), 그리고 스크롤하거나 `full_page` 를 쓰라는 안내 | 확인 | 기본은 화면 안만, 잘렸으면 끝에 "아래에 더 있음 + 어떻게 보나" 한 줄 |
| 1.3 | `scope: "full_page"` | 같은 쪽 10,346바이트, 222줄(화면 안만의 1.4배) | 확인 | `--full` 같은 선택지 |
| 1.4 | `loc=` 가 붙는 조건 | 쪽 안에서 하나로 정해질 때만 `loc=href:/login`, `loc=role:link[name="…"]`, `loc=css:input[name="username"]` 이 붙는다. 같은 링크가 세 번 나오면(같은 작가 about) `loc` 없이 `ref` 와 `url` 만 | 확인 | ref 와 함께 "다음 호출에도 쓸 수 있는 선택자"를 유일할 때만 붙인다. ref 는 쪽이 바뀌면 죽고, loc 는 산다 |
| 1.5 | 비밀번호 칸을 채운 뒤 스냅숏 | 아이디 칸은 `textbox [ref=101 …]` 밑에 `text "demo-user"`, 비밀번호 칸은 값 줄이 아예 없다 | 확인 | 비밀번호 값은 스냅숏·로그 어디에도 안 나온다(Orca `password-ax-mask.ts` 와 같은 생각) |
| 1.6 | 표(the-internet /tables, books 상세) | `table` → `table_row` → `table_cell` → `text "Smith"` 로 칸 글이 다 나온다. 6,421바이트. `includeActionMarks`·`includeStableLocator` 를 켜도 이 판에서는 글이 같았다(7,199바이트) | 확인 | 표는 행·칸 구조를 그대로. 큰 표는 evaluate 로 뽑는 길을 안내 |

견본(quotes 첫 쪽, 앞부분):
```
anchor [ref=1, loc=role:link[name="Quotes to Scrape"], url=https://quotes.toscrape.com/]
  text "Quotes to Scrape"
paragraph
  anchor [ref=2, loc=href:/login, url=https://quotes.toscrape.com/login]
    text "Login"
...
      anchor [ref=3, url=https://quotes.toscrape.com/author/Albert-Einstein]
        text "(about)"
```

ref 번호는 탭 안에서 계속 늘어난다(같은 탭의 다음 스냅숏은 ref=56, 99, 106 …에서 시작). 그래서 낡은 ref 를 새 ref 로 착각하는 일이 없다(B2.5).

## B2 요소 찾는 문법 (probes/02)

hover 로 찾기만 해 보았다(쪽을 바꾸지 않으므로).

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 2.1 | `text=Next`, `text=next`, `loc=role:link[name*="Next"]`, `loc=href:/page/2/`, `xpath=//li[@class="next"]/a`, `li.next a`, `css=li.next a`, `a:has-text("Next")`, `@ref`, `ref=N` | 모두 하나로 찾고 성공. 따옴표 없는 text 는 대소문자 무시·부분 일치 | 확인 | 이 열 가지 꼴을 다 받는다 |
| 2.2 | `text="Next →"`, `loc=role:link[name="Next →"]`(정확한 이름) | 0개로 실패(화면 글은 "Next →" 처럼 보이지만 정확 일치가 안 됨). 부분 일치 꼴은 성공 | 확인 | 정확 일치가 실패하면 문구에 "부분 일치 꼴로 다시"를 넣는다 |
| 2.3 | 여러 개 걸림: `.quote`(10개), `text=Einstein`(3개) | 곧바로(4~7ms) `ElementResolutionError`(`kind: "permanent"`). 문구: 몇 개가 걸렸는지(보이는 것/숨은 것 수), 후보 셋을 `요소 "글 앞 80자" (visible)` 꼴로, 그리고 "지금 스냅숏의 ref 나 더 좁은 선택자를 쓰라" | 확인 | 여러 개면 기다리지 않고 바로 거절 + 후보 3개 + 고치는 법 한 줄 |
| 2.4 | 여러 개 중 고르기 `.quote >> nth=2`, `text=Einstein >> nth=0` | 성공. 단 `#table1 >> text=Last Name` 처럼 `>>` 로 범위를 좁히는 꼴은 잘못된 선택자라는 오류와 받는 꼴 목록 | 확인 | `>> nth=N` 만 받고, 다른 `>>` 는 받는 꼴을 보여 주며 거절 |
| 2.5 | 없는 것: `.does-not-exist` | 약 0.5초 뒤 실패. 문구: "0개, 쪽이 N ms 동안 조용했고(DOM 변화·요청 없음) 곧 나타날 것 같지 않다, 새 스냅숏으로 확인하거나 나중에 나타날 것이면 waitForSelector". `timeout: 500` 을 주면 0.5초 뒤 `kind: "transient"` 와 "timed out" | 확인 | 없는 요소는 3초를 다 기다리지 않고 "쪽이 조용함"을 보고 일찍 끊는다. 까닭(조용했던 시간)을 문구에 |
| 2.6 | 낡은 ref, 없는 ref | 쪽 이동 뒤 앞 ref: "낡은 ref" 라는 짧은 한 줄 + 새 스냅숏을 찍으라(7ms). 큰 번호: "모르는 ref" 라는 한 줄 + 같은 안내 | 확인 | 낡은 ref 와 모르는 ref 를 나눠 알린다 |

걸린 시간: 선택자로 hover 는 0.3~0.4초, ref 로는 0.07~0.1초.

## B3 누르기 전 자동 스크롤과 영수증 (probes/02, 04, 05, 07)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 3.1 | 맨 위(scrollY 0)에서 맨 아래 "Next" 를 hover | 따로 스크롤하지 않아도 scrollY 696.5 로 내려가 성공 | 확인 | click·fill·hover·drag 는 대상이 화면 밖이면 알아서 스크롤 |
| 3.2 | 동작 답(영수증) | 아무 일 없으면 `{}`. 새 창이 뜨면 `{ popups: [{ label: "p2", targetId }] }`, 대화 상자가 뜨면 `{ dialog: { url, frameId, message, type, hasBrowserHandler, defaultPrompt } }`. 내려받기를 일으킨 누르기의 영수증은 `{}`(내려받기는 영수증에 안 나옴). 주소 바뀜도 영수증에 없다 | 확인 | 영수증은 일이 있을 때만 붙는다. mab 2판은 여기에 `url`·`downloads` 를 더해 ego 보다 한 걸음 많이 알려 준다 |

## B4 쪽 이동이 멈췄을 때 (probes/06)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 4.1 | `goto("…/delay/10", { timeout: 2000 })` | 2.3초 뒤 `EGO_NAVIGATION_TIMEOUT`, 필드 `committed: false, stopped: true, url, readyState, waitUntil: "load", timeoutMs: 2000`. 문구: 시작 못 한 이동을 멈췄고 탭은 앞 문서 그대로, 더 긴 timeout 으로 다시 하거나 새 탭에서. 그 뒤 `url()` 은 앞 주소 | 확인 | 이동 시간 넘김은 멈추고(탭을 살려 두고) `committed`·`stopped` 를 답에 |
| 4.2 | 페이지 코드로 느린 이동을 건 뒤 `title()`, `evaluate()` | 각각 약 10.2초 기다린 뒤 새 쪽에서 성공(httpbin 의 10초 지연이 먼저 끝남) | 확인 | 이동 중인 탭에 온 명령은 한도 시간까지 기다린다 |
| 4.3 | 그 한도를 넘는 이동 | 안내문: 한 번의 정해진 기다림 뒤 `EGO_PAGE_UNRESPONSIVE`, 이동을 멈추고 지금 보이는 문서와 다시 불러오는 법을 알림 | 안내문 | 사내 시스템의 느린 화면에서 중요. mab 는 엔진 동작 기본 시간(`AGENT_BROWSER_DEFAULT_TIMEOUT` 25000ms, 엔진 도움말)을 그대로 둘지 정해야 함 |

`evaluate(() => new Promise(() => {}))` 는 15.0초 뒤 `EGO_PAGE_EVALUATION_TIMED_OUT`(`executionStopped: false, mayHaveLateEffects: true, pageResponsive: true`). 곧바로 다음 `evaluate` 는 3ms 에 성공.

## B5 기다리기 (probes/06)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 5.1 | dynamic_loading/2 에서 Start 누른 뒤 `waitForSelector("#finish", { state: "visible" })` | 5.1초 뒤 `true` | 확인 | — |
| 5.2 | `waitForSelector("#never", { timeout: 1000 })` | 1.0초 뒤 시간 넘김 한 줄(메서드 이름, 기다린 ms, 선택자) | 확인 | 시간 넘김 문구에 선택자 |
| 5.3 | `waitForURL(/nowhere/)` | 실패 문구에 기대한 것과 **마지막 주소** | 확인 | 시간 넘김에 지금 주소를 붙인다 |
| 5.4 | `waitForFunction(() => false, …, { timeout: 800 })` | 실패 문구에 탭 라벨, 마지막 주소, 마지막 제목 | 확인 | 같음 |
| 5.5 | `waitForLoadState("networkidle", { idleMs: 300 })`, `waitForTimeout(300)`, `goto(…, { waitUntil: "commit" | "networkidle" })` | 모두 기대대로. networkidle 이동 0.8초, commit 0.3초 | 확인 | — |

## B6 새 창 (probes/04)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 6.1 | the-internet /windows 의 "Click Here" 누르기 | 영수증 `popups: [{ label: "p2", targetId }]`. `pages()` 는 `p1, p2`, 새 탭이 앞으로(active), 원래 탭 그대로. 새 탭 제목 "New Window", `openedBy: "agent"` | 확인 | 2판 D-06 과 같다(새 탭 + 영수증) |
| 6.2 | 누르기 전에 `waitForEvent("popup")` 을 걸고 누르기 | 같은 탭 핸들이 돌아옴(0.3초). 아무 창도 안 뜨면 정한 시간 뒤 시간 넘김 한 줄(사건 이름, ms) | 확인 | — |

## B7 대화 상자 (probes/04)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 7.1 | alert·confirm·prompt 를 띄우는 누르기 | 영수증과 `info().dialog` 에 `{ type: "alert"|"confirm"|"prompt", message, url, frameId, defaultPrompt }` | 확인 | — |
| 7.2 | 떠 있는 채 `snapshot`, `evaluate`, `title` | 곧바로(1~16ms) `EGO_PAGE_DIALOG_OPENED`. 필드 `method`(막힌 저수준 명령), `dialog`(위와 같음). 문구: 어떤 대화 상자가 무슨 글로 떠 있고 acceptDialog/dismissDialog 로 먼저 처리하라 | 확인 | 2판 D-07 과 같다 |
| 7.2b | 떠 있는 채 `click` | **15.0초** 기다린 뒤 같은 오류 | 확인 | ego 의 빈틈. mab 은 누르기도 곧바로 거절(2판 목표 0.1초) |
| 7.3 | `acceptDialog()`, `dismissDialog()`, prompt 에 `acceptDialog("probe answer")` | 처리했으면 `true`, 떠 있는 게 없으면 `false`. 결과 글: "You clicked: Ok", "You clicked: Cancel", "You entered: probe answer", 취소한 prompt 는 "You entered: null" | 확인 | prompt 에 글 넣기는 mab 2판에 없음(Electron 에 prompt 창 없음) |

## B8 내려받기 (probes/05)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 8.1 | `waitForEvent("download")` 를 건 뒤 파일 링크 누르기 → `saveAs(절대 경로)` | `url()`, `suggestedFilename()` "Images.txt", `page().label` "p1", 저장 0.2초, 1,145바이트. `path()` 는 임시 파일, `failure()` 는 `null` | 확인 | 2판 `download <sel> <경로>` 와 같은 일 |
| 8.2 | 기다림 없이 그냥 누르기 | 영수증 `{}`, 탭 그대로, 스크립트 쪽에서는 파일이 어디 갔는지 알 길 없음. 실제로는 사람의 내려받기 폴더(`~/Downloads/Images.txt`, 1,145바이트)에 저장됐다 | 확인 | mab 2판은 앱 내려받기 폴더에 두고 영수증 `downloads` 로 알림(ego 보다 나음) |

## B9 파일 올리기, 고르기까지 (probes/05)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 9.1 | `setInputFiles("#file-upload", [절대 경로])` | 10ms, 고른 파일 `upload-probe.txt:18`. 상대 경로는 TypeError. **없는 파일 경로는 오류 없이 지나감** | 확인 | 상대 경로 거절은 따르고, 없는 파일은 거절(ego 의 빈틈) |
| 9.2 | `waitForFileChooser()` 를 걸고 끌어 놓기 칸 누르기 → `setFiles` | `isMultiple() true`, 칸에 파일 이름과 완료 표시. **주의: 이 칸은 파일을 넣자마자 연습 사이트의 `/upload` 로 올리는 위젯이라, 18바이트짜리 연습 파일 하나가 실제로 올라갔다**(뒤에 `curl` 로 쪽 코드를 보고 알았다. 시험 스크립트에서는 이 걸음을 막았다). 창이 안 뜨면 `EGO_FILE_CHOOSER_TIMEOUT` | 확인 | 누르면 열리는 고르기 창 가로채기는 2판에 없음 |

## B10 page.fetch (probes/05)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 10.1 | 같은 출처 `/get`, `/post`(JSON 되돌려 주기), `/status/404`, `/image/png` + `saveAs` | `{ ok, status, statusText, url, headers, body(글) }`, 404 는 오류가 아니라 `ok: false`. `saveAs` 면 `body` 대신 `savedPath`. 0.2초 | 확인 | 2판 `fetch … saveAs` 와 같음 |
| 10.2 | 다른 출처, 시간 넘김 | CORS: "page.fetch 는 window.fetch 라 CORS 를 따른다, A 에서 B 로의 요청이 실패" 한 줄. 시간 넘김: 메서드 이름과 ms 만 담은 한 줄 | 확인 | CORS 실패 문구에 까닭을 넣는다 |

## B11 키보드·붙여넣기·목록·끌어 놓기 (probes/07)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 11.1 | `press("#target", "Tab")`, `keyboard.press("Escape" | "ControlOrMeta+a")`, `down/up("Shift")`, 모르는 키 | 결과 글 TAB, ESCAPE, A, SHIFT. 모르는 키는 "모르는 키" 한 줄과 그 이름 | 확인 | `ControlOrMeta` 같은 운영체제 무관 이름(Windows 판에 필요) |
| 11.2 | `keyboard.type("Kim 한글")`, `insertText`, `paste("line1\nline2")`(1회) | 셋 다 값이 그대로 들어감. 붙여넣기 0.13초 | 확인 | 한글 입력 보장 |
| 11.3 | `fill` 두 번(`clearFirst` 유무) | 둘 다 앞 값을 지우고 새 값(Lee → Park) | 확인 | — |
| 11.4 | `selectOption`: `{ label }`, 값 글, `{ index }`, 없는 항목, `null` | 고른 값 배열 `["2"]` 을 돌려줌. 없는 항목은 **3초 기다린 뒤** 실패하지만 문구에 고를 수 있는 항목 전부(값·글). `null` 은 안내문("비운다")과 달리 한 줄 목록의 값이 `"1"` 로 남았다 | 확인 | 없는 항목은 바로 거절 + 항목 목록. 비우기가 안 되는 목록이면 그렇다고 알림 |
| 11.5 | `dragAndDrop("#column-a", "#column-b")`(HTML5 끌어 놓기), `hover` 로 숨은 글 보이기, `dblclick`, 좌표 `mouse.click` | 모두 성공(A 칸 머리가 B 로 바뀜, 0.2초) | 확인 | — |

## B12 프레임 (probes/03, 10)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 12.1 | iframe 이 있는 쪽 스냅숏(the-internet /iframe) | `iframe "Rich Text Area" [ref=128, url=about:srcdoc]` 밑에 프레임 안 나무가 들여쓰기로 이어짐 | 확인 | 프레임 안 내용을 같은 스냅숏에 |
| 12.2 | `snapshot({ scope: "subtree", root: "@<iframe ref>" })` | 머리말 + 그 프레임만(약 300바이트) | 확인 | 프레임만 보기 |
| 12.3 | 옛 `<frameset>` 쪽(the-internet /nested_frames) | 스냅숏이 `root` 한 줄뿐(화면·전체 모두). 그런데 `text=MIDDLE` hover, `text=BOTTOM` 누르기는 성공(동작은 프레임 안까지 찾음). iframe 안 `fill("#tinymce", …)` 도 성공 | 확인 | **ego 의 빈틈, 사내 시스템에 중요**: 옛 frameset 화면은 ego 스냅숏에 안 보인다. mab 은 frameset 도 스냅숏에 넣는다 |

## B13 작업 공간 상태 (probes/01, 08a~d, 99)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 13.1 | `taskSpace("새 이름")`, 같은 이름 다시, `taskSpace(id)` | 새 id(63, 65), 탭 `p1`(빈 새 탭), `ownership: "agent"`. 같은 이름은 같은 공간(id 같음). 0.04~0.3초 | 확인 | 이름으로 다시 잡기 |
| 13.2 | `newPage()` → p2, `p2.close()` → 다시 `newPage()` | 라벨 p3(닫힌 라벨을 다시 쓰지 않음). 닫힌 핸들을 쓰면 "닫힌 탭" 오류. 없는 라벨은 "있는 라벨 목록 + newPage 로 만들라" | 확인 | 라벨 재사용 안 함(2판 t# 도 같음) |
| 13.3 | `finish({ keep: ["p1"] })` | `{ closedSpace: false, keptManagedLabels: ["p1"], closedManagedLabels: [] … }`, 공간 소유가 `user` 로 바뀜 | 확인 | 2판 S6 와 같음 |
| 13.4 | 끝낸 공간을 `takeOverTaskSpace(id)` | **그 프로세스의 그때까지 출력이 모두 사라지고** 멈춤 안내 글만 남음, 종료 코드 0. 안내: 끝난 일이니 사람이 이어 하라고 할 때까지 기다렸다 `claimTaskSpace` 로. `taskSpace(id)` 는 오류 없이 `ownership: "user"` 를 돌려줌 | 확인 | 멈춤은 출력을 지우지 말고 한 줄로 덧붙인다 |
| 13.5 | `claimTaskSpace(id)` | `pages()` 는 빈 배열, `tabs()` 에 라벨 없는 탭, `userPage()` 있음. `adopt(tab.page)` → p1, `adopt(…, { as: "result" })` → 라벨 "result" | 확인 | 되찾은 뒤 라벨을 다시 붙이는 순서 |
| 13.6 | 에이전트가 연 탭을 `release` | 거절: "에이전트가 만든 탭이니 닫아라" | 확인 | 2판 `tab release` 와 같은 제한 |
| 13.7 | `finish({ keep: [] })`, `finish({})` | 앞은 `closedSpace: true` + 닫힌 라벨 목록, 그 뒤 `taskSpace(id)` 는 "그런 공간 없음" 오류. 뒤는 `keep` 필수 TypeError. 같은 프로세스에서 곧바로 `listTaskSpaces()` 를 부르면 한 번은 닫힌 공간이 아직 보였다(새 프로세스에서는 없음) | 확인 | `keep` 을 반드시 적게 한다 |
| 13.8 | 사람 탭이 섞인 공간을 `keep: []` 로 | 안내문: 공간은 안 닫히고 출력이 그렇다고 알림 | 안내문 | 2판 S6 와 같음 |

`listTaskSpaces()` 는 사람 소유 공간의 이름, 최근 탭 제목, 프로필 이름까지 돌려준다. mab 은 남의 공간 내용은 id·주인만 보이는 편이 낫다.

## B14 스크립트 실행·세션 (probes/09)

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 14.1 | `ego-browser nodejs -e 'help()'` 한 번 | 전체 0.41초. 스크립트 하나에 이동 네 번 + 스냅숏 셋 = 2.7초, 동작 40여 개 = 7~11초 | 확인 | 2판 `mab js` 와 같은 생각 |
| 14.2 | `--session mab-study-dfs` 로 `var n = 41` → 다음 호출 `n + 1` | `42`, 호출당 0.06~0.11초. 깊은 객체·긴 배열도 줄이지 않고 찍음 | 확인 | 상주 런타임은 2판에 없음(다시 볼 조건: 한 걸음 1초 넘을 때) |
| 14.3 | `--timeout-ms 1000` 에 3초 스크립트, `throw`, `process.exit()` | 코드 `EGO_DEADLINE` 으로 시작하는 한 줄(한도 ms 와 런타임을 멈췄다는 뜻), 종료 코드 1. 다음 호출 첫 줄에 "세션을 다시 지었다(까닭: deadline)" 표시와 함께 변수가 사라짐. throw 는 쌓인 호출 줄과 종료 코드 1. exit 뒤는 같은 표시에 까닭만 "런타임이 끝남" | 확인 | 시간 넘김 코드와 "다시 지었다" 한 줄 |

## B15 사람에게 넘기기

| # | 무엇을 하면 | 무엇이 나온다 | 근거 | 우리 쪽 계약 초안 |
|---|---|---|---|---|
| 15.1 | `handOff()` 뒤 사람이 로그인·사람 확인 → `takeOverTaskSpace(id)` → `userPage()` 를 adopt | 안내문: 제어가 사람에게 가고(`agentDelegatedToUser`), 에이전트는 그 판을 끝내고 사람에게 할 일을 말한다. 사람이 마쳤다고 하면 되찾는다. 이때 `finish` 는 부르지 않는다 | 안내문 | 주인 쓰임새(로그인 30~60분 뒤 풀림)에 중요. 2판은 명령 자리만 |

## 걸린 시간 요약 (확인)

| 일 | 시간 |
|---|---|
| 스크립트 한 번 띄우기(아무 일 없이) | 0.4초 |
| 세션 이어 쓰기 한 번 | 0.06~0.11초 |
| `goto`(연습 사이트) | 0.2~1.2초, 첫 접속 2.2초 |
| `snapshot` | 12~30ms |
| 선택자 `hover`/`click` | 0.06~0.4초(ref 가 빠름) |
| 없는 요소 실패 | 약 0.5초(조용함 판정) |
| 대화 상자가 뜬 채 `click` | 15초 |
| `evaluate` 안전 시간 | 15초 |
