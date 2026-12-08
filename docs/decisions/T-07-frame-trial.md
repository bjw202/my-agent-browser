# T-07 엔진 스냅숏이 frameset·다른 출처 iframe 에서 무엇을 내는지, 칸마다 이은 ref 로 누를 수 있는지 (M9)

버린 코드: .rail/trial/T-07/(레포에 안 올림). 아래는 그 result.md 를 그대로 옮긴 것이다. 검증기: checks/T-07.mjs(+ checks/T-07-server.mjs).


## 한 줄 요약 (쉬운 말)
같은 출처 칸(같은 사이트 주소의 칸)은 엔진이 읽고 누르기까지 잘 된다. 하지만 **다른 출처 칸(다른 사이트 주소의 칸)은 엔진이 안에 들어가지 못해**, 칸 안 단추를 ref 로 누르기가 되지 않는다(3/3 모두 실패). 앱이 디버거로 직접 하는 길(B)은 3/3 된다. 통과 기준 2번이 깨졌으니 조정자 조건대로 고치거나 B 로 가지 않고 사실만 보고한다.

## 방법
- A: 엔진에 `frame <CSS 선택자>` → `snapshot` → `click @eN` → `frame main`. 칸 안 칸은 차례로 들어간다.
- R(A 의 변형, 엔진이 스스로 알려 준 길): 메인 `snapshot` 의 `Iframe` ref 로 `frame @eN` → `snapshot` → `click @eN` → `frame main`. 칸 안 칸이면 그 칸 스냅숏의 맨 바깥 `Iframe` ref 로 한 번 더. (A 의 CSS 선택자가 안 되는 곳이 있어 따로 쟀다.)
- B: 탭 디버거(`wc.debugger`)로 `Page.getFrameTree`(+ `Target.setAutoAttach` flatten 으로 붙은 다른 출처 자식 세션) → `Accessibility.getFullAXTree` → `DOM.resolveNode`+`Runtime.callFunctionOn(click)`. 견줌용.
- 환경: 시험 모드(`MAB_TEST_MODE=1`·`MAB_QUIET=1`), 임시 MAB_HOME, `/tmp/t07ab-*` 소켓 폴더, 창 show:false. 다리 주소는 환경 변수로만(출력은 엔진 답의 lifecycle 를 버리고 ws 주소를 가림). 코드: `main.mjs`(시험 본체), `run.mjs`(띄우기·앞 앱 이름·요약), `explore.mjs`/`explore.sh`(한 줄씩 원문 탐색), `../../checks/T-07-server.mjs`(로컬 서버: `/xo`, `/xi`, `/same`, `/many?n=&x=`).
- 한 회 = 새 탭 하나. ms 는 탭이 뜬 뒤 칸 읽기(·누르기·글 읽기) 전체. **A·R 의 시간에는 엔진 데몬 시작(첫 명령 약 150~200ms)이 들어 있고, B 의 시간에는 디버거 붙이기(`setup`, 고정 125ms 대기 포함)가 빠져 있다** — 그래서 A·R 과 B 의 ms 를 곧바로 견주면 안 된다(B 를 견주려면 약 +125ms).

## 통과 기준
| # | 기준 | A(CSS 선택자) | R(Iframe ref) | B(디버거) | 판정 |
|---|---|---|---|---|---|
| 1 | the-internet `/nested_frames` 칸마다 떠 이으면 LEFT·MIDDLE·RIGHT·BOTTOM | **0/3** (BOTTOM 만. 칸 안 칸 `frame[name=frame-left]` → `Could not find frame for selector`) 210~217ms | **3/3** 287~292ms | **3/3** 6~10ms | 통과(R·B 로) — A 의 CSS 선택자만으로는 안 됨 |
| 2 | 로컬 frameset 안 다른 출처 칸(localhost) 단추가 스냅숏에 나오고 그 ref 로 누르기 | **0/3** `frame frame[name=cross]` → `Frame not found` | **0/3** `frame @e2` 는 ok, 이어 `snapshot` 에서 `CDP error (Accessibility.getFullAXTree): Frame with the given frameId is not found.` | **3/3** 7~9ms (누른 뒤 칸 안 글 `CLICKED CROSS` 확인) | **깨짐** (엔진 길로는 안 됨) |
| 2' | 같은 기준, 다른 출처 iframe(`/xi`, id=xf) | 0/3 `frame #xf` → `Frame not found` | 0/3 같은 `getFullAXTree` 오류 | 3/3 10~12ms | 깨짐(같은 까닭) |
| 3 | 같은 출처 frameset 칸 안 단추 ref 누르기 (`/xo` SAME, `/same` S2) | 3/3, 3/3 (225~256ms, 204~255ms) | 3/3, 3/3 (207~254, 213~238) | 3/3, 3/3 (7~10ms) | 통과 |
| 4 | 칸 4·10·20 시간 | 아래 표 | 아래 표 | 아래 표 | 숫자만 |
| 5 | 남은 엔진 데몬 0, 다리 끊김 0 | 남은 데몬 0(탭을 다 닫은 뒤 sweep 이 닫은 수 0, 앱 쪽 `checks/T-07.mjs` 도 세션 수 0). 다리 끊김: 셈 변수 없이 **오류 글을 보고 판단**했다 — 실패한 회의 오류는 모두 `Frame not found`·`Could not find frame`·`getFullAXTree … not found` 이고 실패 뒤 `frame main` 과 다음 명령이 성공했다(연결 오류 글 없음) | 같음 | 같음 | 통과(눈으로 본 근거) |

### 다른 출처 칸 ref 누르기가 A 로 되나? — 안 된다
- **어느 단계에서**: 엔진이 칸에 들어가는 `frame` 단계(CSS 선택자: `Frame not found`)와, 들어간 것처럼 보인 뒤 `snapshot` 단계(Iframe ref 로 `frame @eN` 은 ok → `snapshot` 이 `CDP error (Accessibility.getFullAXTree): Frame with the given frameId is not found.`).
- 까닭(다리 코드 읽기 + 다리가 탭 디버거로 보내는 명령 이름 추적 `explore.mjs` T07_TRACE, `/xi` 에서): 다른 출처 iframe 은 별도 프로세스(OOPIF)라 `Page.getFrameTree` 에 안 나오고 `Target.setAutoAttach`(flatten) 로 붙는 자식 세션으로만 보인다(B 가 봄). 엔진은 `Target.setAutoAttach` 를 보내고 다리는 그대로 넘겨 `Target.attachedToTarget`(자식 세션 id 포함)이 올라오는 것까지 확인했다. 그런데 엔진은 그 자식 세션으로 명령을 한 번도 보내지 않고(추적에 자식 세션 명령 없음), 메인 세션에 `Accessibility.getFullAXTree`(칸 frameId)만 보내 `Frame with the given frameId is not found` 를 받는다. 다리는 가짜(합성) 세션 id 가 아닌 세션 id 를 그대로 디버거로 넘기는 코드다(`cdp-synthetic-session-registry.mjs:57-60`). → **엔진 쪽 한계가 원인일 가능성이 크고 다리 탓은 아닌 쪽**. 단 "다리가 자식 세션 명령을 실제로 넘긴다"는 엔진을 거치지 않고는 이 시험에서 직접 보내 보지 않았다(B 는 다리를 거치지 않음), 진짜 크롬에서 엔진이 어떻게 하는지도 보지 않았다.
- 엔진 도움말·명령 문구는 그대로이며 제품 코드는 안 고쳤다.

### 칸 4·10·20 "칸마다 떠서 잇기" (로컬 `/many?n=N`, 3회 중앙 근처, ms)
`전체` = 메인 snapshot 으로 찾기(+데몬 시작 포함) + 칸마다 떠서 잇기, `이음` = 칸마다 떠서 잇기만, `칸당` = 이음/N.
| 칸 수 | 출처 | A 전체 / 이음 / 칸당 | R 전체 / 이음 / 칸당 | B 전체 / 이음 / 칸당 |
|---|---|---|---|---|
| 4 | 같은 | 237 / 66 / 16 (4/4 발견, 3/3) | 297 / 125 / 31 (3/3) | 11 / 10 / 2.5 (3/3) |
| 10 | 같은 | 329 / 140 / 14 (3/3) | 560 / 370 / 37 (3/3) | 28 / 16 / 2 (3/3) |
| 20 | 같은 | 492 / 260 / 13 (3/3) | 1352 / 1130 / 57 (3/3) | 30 / 28 / 1.4 (3/3) |
| 4 | 다른(localhost) | 0/3: 첫 칸 `frame #f0` 에서 `Frame not found`(칸 4개 모두 실패, 199ms) | 0/3(`snapshot` 오류, 270ms) | 3/3, 11 / 10 / 2.5 |
| 10 | 다른 | 0/3(257ms) | 0/3(431ms) | 3/3, 19 / 18 / 2 |
| 20 | 다른 | 0/3(330ms) | 0/3(790ms) | 3/3, 30 / 27 / 1.4 |
- R 은 칸마다 메인을 다시 떠야 해서(스냅숏을 뜨면 다른 ref 가 지워진다) 칸 수에 따라 칸당 시간이 늘어난다(20칸 57ms/칸, 메인 스냅숏 안에 칸 내용이 이미 이어져 붙어 있어 커짐).
- 다른 출처 줄의 A·R 시간은 실패까지 걸린 시간이라 뜻이 없다(참고용).

## 함께 적은 사실(통과 기준 아님)
- **그냥 `snapshot` 이 칸 안을 내나**: 같은 출처 칸 → 낸다(`/same` S1·S2, `/xo` SAME, `/many` 같은 출처 4칸 4/4, `/iframe` 편집기 칸). 칸 줄은 `Iframe [ref=eN]` 아래 들여 써서 나오고 ref 도 붙는다. 다른 출처 칸 → 빈 `Iframe [ref=eN]` 한 줄만(`/xi` 0/1, `/many x=1` 0/4, `/xo` 에서 CROSS 없음). 칸 안 칸은 한 단계만: `/nested_frames` 는 BOTTOM 만 나오고 LEFT·MIDDLE·RIGHT 는 안 나옴(같은 출처인데도).
- **ref 번호가 칸마다 겹치나**: 안 겹친다. 칸 4개를 차례로 떴을 때 e1,e2 / e3,e4 / e5,e6 / e7,e8(번호가 계속 이어짐).
- **`frame main` 으로 돌아와서도 칸에서 뜬 ref 를 쓸 수 있나**: 같은 출처에서 된다(`/many` 4칸에서 `#f2` 칸 안에서 뜬 단추 ref e6 을 `frame main` 뒤 눌러 칸 글이 `CLICKED F2` 로 바뀜). 단 다른 칸·메인에서 `snapshot` 을 새로 뜨면 앞 ref 들은 지워진다(`removedRefs`, 이후 `Unknown ref`).
- **`frame` 의 선택자**: CSS 로 `<frame>`·`<iframe>` 을 부를 수 있는 건 메인 문서의 같은 출처 칸뿐. 칸 안에서 그 칸 안 칸을 CSS 로 부르면 `Could not find frame for selector`(`/nested_frames`). 다른 출처 iframe 은 `#xf`·`iframe[name=xf]`·`iframe`·`[src*=localhost]` 모두 `Frame not found`, 이름만 쓰면 `Could not find frame for selector`, 메인 스냅숏의 Iframe ref 는 `frame @eN` 이 ok 지만 이어 `snapshot` 이 위 오류.
- **the-internet**: `/nested_frames`·`/iframe` 에서만 읽었다(로그인·양식 제출 없음). `/frames` 는 열어 보지 않았다(재지 않음).
- **B 의 프레임 목록**: `Page.getFrameTree` 만으로는 다른 출처 칸이 안 나오고, `Target.setAutoAttach {autoAttach:true, waitForDebuggerOnStart:false, flatten:true}` 로 붙은 type=iframe 세션(targetId = frameId)을 더해야 한다. `setup()` 은 `Target.setAutoAttach` 뒤 고정 125ms 를 기다린다(잰 값이 아니라 대기 상한).

## 제품 앱에서 한 번 (시험 모드 앱, `checks/T-07.mjs --probe`)
- 다른 출처 iframe 이 있는 쪽(`/xi`)을 연 탭은 `mab tab list` 에서 **`strict: true`**(snapshot 한 번 뒤). 쪽별: `/same`(같은 출처 frameset) false, `/many?n=4&x=0`(같은 출처 iframe 4) false, `/cell`(칸 없음) false, **`/xo`·`/xi`·`/many?n=4&x=1`(다른 출처 칸 있음) true**. 엄격이 된 까닭 낱말은 앱 기록의 `로그인한 탭: tN (까닭 probe)` 줄로 확인: **까닭 `probe`**(프레임별 비밀번호 칸 탐침을 못 읽음 → D-18 정의 4 "못 읽으면 엄격"). 이 시험의 다른 출처 칸 쪽 탭 8개가 모두 `probe` 이고 같은 출처 쪽은 하나도 없음. 이 때문에 다른 출처 칸이 있는 쪽은 앞으로 로그인 탭처럼 분류표가 적용된다.
- 그 탭에서 `mab --tab t5`: `snapshot` ok(바깥 단추·빈 Iframe 만, 칸 안 없음) · `frame #xf` → `Frame not found`(엔진 오류, 탭 거절 아님; 분류표는 `frame` 을 통과시킴) · `frame @e3` → ok 이어 `snapshot` → `CDP error (Accessibility.getFullAXTree): Frame with the given frameId is not found.` · `click @e3` → `Unknown ref: e3` · `frame main` ok · `click #outer`(바깥 단추) ok.
- **`snapshot --frame #xf`** → 거절 `strict_tab`: "로그인한 탭에서는 "--frame" 를 쓰지 않습니다(비밀이 새지 않게 앱이 막습니다)…". (`snapshot` 옵션 표에 `--frame` 이 없음. 로그인한 탭이 아닌 탭에서는 이 시험에서 쓰지 않음.)
- **엄격 탭에서 되는 길(`/xo`, 이 탭도 strict=true)**: `snapshot` ok(메인 스냅숏에 SAME 칸 글·`누르기 SAME` ref e4 가 이미 나옴, CROSS 는 빈 Iframe) → `frame frame[name=same]` ok → `snapshot` ok → `click @e4` ok → `snapshot` 에 `CLICKED SAME`(칸 안 글이 바뀜) → `frame main` ok → `frame frame[name=cross]` 는 `Frame not found`(엔진 오류) → `frame main` ok. 즉 엄격 탭에서도 같은 출처 칸의 frame·snapshot·click 은 분류표를 통과해 된다. 안 되는 것은 엔진이 못 하는 다른 출처 칸과 거절되는 `--frame` 옵션뿐. 바깥 단추는 `click @e2` ok.
- 검증기가 쓰는 ref 찾기(`findButton`)는 진짜 답 모양에서 되는 것을 확인했다: 같은 탭 메인 스냅숏에서 `findButton(…, '누르기 SAME')` → `e4`. 그래서 지금 실패하는 까닭은 ref 찾기 문제가 아니라 CROSS 칸 글이 스냅숏에 없기 때문이다.
- 제품 코드(`strict.mjs`·`tabs.mjs`)는 읽기만 했고 고치지 않았다.

## 검증기
`checks/T-07.mjs` (+ `checks/T-07-server.mjs`, `--probe` 로 위 제품 앱 원문도 찍음): 제품 앱을 시험 모드로 스스로 띄워 `/xo` 탭에서 `mab --tab <id> snapshot` 한 번에 CELL SAME·CELL CROSS 와 다른 출처 칸 단추 ref 가 나오고 그 ref 로 click 뒤 snapshot 에 `CLICKED CROSS` 가 나오면 한 회 통과, 3/3 이고 남은 데몬 0 이면 종료 0. 지금(제품에 칸 잇기 없음)은 **종료 1**: `실패: 0/3, 남은 데몬 0 — snapshot 에 다른 출처 칸 글(CELL CROSS)이 없음 / 다른 출처 칸의 누르기 단추 ref 가 snapshot 에 없음`.

## 주인과의 큰 약속에 닿는 점 (리뷰용)
- B 는 앱이 `Accessibility.getFullAXTree` 를 직접 읽어 다리의 비밀번호 칸 가림(`password-ax-mask`) 길을 거치지 않는다. 이 시험은 역할·이름만 모았지만, 제품에 넣으면 AX 값(value)·비밀번호 칸 가림을 앱이 다시 해야 한다(조정자가 B 를 고르지 않은 까닭과 같음).
- 다른 출처 칸이 있는 탭이 strict 로 바뀌는 것은 사람이 로그인한 탭 약속(D-18)과 겹치는 부수 효과다.
- 토큰 붙은 다리 주소가 첫 탐색 실행(`explore.mjs` 에 가림 처리를 넣기 전)에서 엔진 답의 `lifecycle` 안에 있어 도구 출력에 한 번 찍혔다(임시 탭의 한 번 쓰는 주소, 그 탭은 곧 닫힘). 그 뒤 코드는 `lifecycle` 을 버리고 ws 주소를 가린다. 남긴 파일(`last.json`, `result.md`)에는 ws 주소·토큰이 없음을 grep 으로 확인했다.
- 이 시험은 앞 앱(Orca)을 시작 전·중·뒤 모두 그대로 두었고 운영체제 창은 뜨지 않았다. 사진은 찍지 않았다(글 출력만).

## 기획서 T-07 줄 초안
`- T-07 … — 시험: 실패(기준 2) · 같은 출처 칸 ref 누르기 A 3/3·3/3·B 3/3, 다른 출처 칸 ref 누르기 A 0/3(`frame` Frame not found / `frame @ref` 뒤 snapshot 오류)·B 3/3, nested_frames 는 CSS 선택자 A 0/3·Iframe ref 변형 3/3·B 3/3, 칸 4·10·20(같은 출처) 이음 A 66·140·260ms·B 10·16·28ms · 감수: 다른 출처 칸은 엔진이 못 들어가(다리는 자식 세션을 넘김) B(앱이 디버거로 직접)만 되고 B 는 비밀번호 칸 가림을 앱이 다시 해야 함 · 검증기: T-07`

## 원인 가르기 (2026-12-09, 조정자 추가 요청: 고치지 않고 재기만)

### (1) 진짜 크롬 대조 — 엔진 단독(다리 없음), 엔진 자체 크롬만 (`standalone.mjs`)
- 조건 확인(도움말·바이너리 문자열·실행 중 프로세스 명령줄): `--executable-path`(여기선 환경 변수 `AGENT_BROWSER_EXECUTABLE_PATH`)로 `~/.agent-browser/browsers/chrome-147.0.7727.57/Google Chrome for Testing.app/…` 만 썼다. 주인 Google Chrome.app·프로필은 안 씀(실행 중 크롬 명령줄에 `/Applications/Google Chrome.app` 없음). 엔진이 기본으로 붙이는 인자에 `--headless=new`·`--use-mock-keychain`·`--password-store=basic` 이 있고, 실제 프로세스 명령줄에서도 셋 다 확인했다. 프로필: `--profile` 을 안 주면 엔진이 임시 프로필 `$TMP/agent-browser-chrome-<uuid>` 를 만들어 쓴다(명령줄의 `--user-data-dir` 로 확인). 소켓 폴더는 `/tmp/t07sa-*`. 운영체제 창 안 뜸, 앞 앱 이름 시작 전·뒤 Orca.
- 결과(각 3회, 같은 로컬 쪽 `/xo`·`/xi`):

| 쪽 | 방법 | 결과 | 원문 |
|---|---|---|---|
| `/xo` | A(`frame frame[name=cross]`) | **0/3** | `Frame not found` |
| `/xo` | R(`frame @Iframe-ref`→snapshot→click @e6→`get text #t`) | **3/3** | `CLICKED CROSS` |
| `/xi` | A(`frame #xf`) | **0/3** | `Frame not found` |
| `/xi` | R | **3/3** | `CLICKED CROSS`(단추 e5) |
- **그냥 `snapshot` 이 다른 출처 칸 안을 내나**: 진짜 크롬에서는 **낸다**(`CELL CROSS` 포함, 12/12회). 우리 Electron 탭에서는 빈 `Iframe` 줄뿐이었다.
- 끝: 그 세션 모두 `close`, 남은 엔진 세션 0·소켓 폴더 안 프로세스 0·`Chrome for Testing` 프로세스 0.
- **뜻**: 엔진은 진짜 크롬에서 다른 출처 칸을 자식 세션(OOPIF)으로 다룰 줄 안다(Iframe ref 로 들어가기 3/3, 그냥 snapshot 도 낸다). 즉 우리 앱에서 R 이 `getFullAXTree … frameId is not found` 로 깨지는 것은 엔진이 원래 못 해서가 아니라 **다리(탭 디버거 ↔ 엔진 통로) 쪽에서 자식 세션이 엔진에 제대로 이어지지 않는 것**일 가능성이 크다(앞 절의 "엔진 한계" 추정은 이 대조로 약해짐; 어느 지점인지는 안 쪼갬 — 앞 추적에서 `Target.attachedToTarget` 은 올라오고 엔진은 자식 세션으로 명령을 안 보냈음). 한편 A(CSS 선택자)가 다른 출처 칸에서 `Frame not found` 인 것은 진짜 크롬에서도 같아 **엔진 자체의 한계**다(Iframe ref 로 들어가야 함).

### (2) 사이트 격리를 끈 시험용 Electron (`main.mjs` 에 `T07_NOISO=1`: `disable-site-isolation-trials` + `disable-features=IsolateOrigins,site-per-process`, 제품 main 아님)
| 항목 | 격리 켬(기본) | 격리 끔 |
|---|---|---|
| 프레임별 렌더러 프로세스 id(`/xo`) | 40·40·**41**(다른 출처 칸만 다른 프로세스) | 22·22·22 (전부 같음) |
| `/xi` | 42·**43** | 23·23 |
| `getAppMetrics` Tab 수 증가 | 0(이 값은 변화를 못 잡아 뜻 없음) | 0 |
| A(`/xo`·`/xi` 다른 출처 칸 누르기) | 0/3, `frame … Frame not found` | **0/3, 다른 오류**: `frame` 은 됨·`snapshot` 에 칸 안 단추 나옴(`누르기 CROSS` ref) → `click @eN` 에서 `Element '@e2' is outside the viewport, so the click would not reach it` |
| R | 0/3, `snapshot: CDP error (Accessibility.getFullAXTree): Frame with the given frameId is not found.` | **0/3**, `click: Element '@e6' is outside the viewport, so the click would not reach it`(`/xi` 는 `@e5`) |
| B | 3/3 | 3/3 |
| 같은 출처 칸 누르기(대조, 격리 끔) | — | A·R·B 모두 3/3(`/xo` SAME, `/same` S2) |
| 탐침(`TabManager.passwordInfo`) | `/xo`·`/xi`·`/xpw` 모두 `null`(못 읽음) → `엄격 true`(까닭 probe) | `/xo`·`/xi` 는 `{count:0, 프레임 3·2}`로 읽힘 → **엄격 false**, 비밀번호 칸이 있는 다른 출처 칸 `/xpw` 는 `count:1` 로 읽혀 `엄격 true`(까닭 password) |
- 격리를 끄면: 다른 출처 칸이 같은 프로세스로 들어오고, 엄격 탐침이 그 칸을 읽는다(비밀번호 칸 1개도 센다). 엔진은 `frame frame[name=cross]`·`frame #xf` 로 들어가 snapshot 도 내지만 칸 안 `click` 은 `outside the viewport` 로 0/3(칸 안 CSS 선택자는 `Element not found in the selected frame`, `eval` 은 메인 문서에서 돈다: `location.origin`=바깥 쪽). 같은 출처 칸 안 click 은 같은 판에서 된다. 이 click 오류의 원인(칸 좌표 계산 추정)은 더 안 팠다.
- `getAppMetrics` 로는 프로세스 수 변화를 못 봐서 프레임별 `processId` 로 대신했다.
- 한계: 격리를 끄는 것은 시험용 Electron 에서만 해 봤다. 제품에 켜면 보안 경계(다른 출처 칸이 같은 프로세스)가 약해지므로 조정자·주인 판단 몫이다.

### 요약 (원인)
1. 진짜 크롬 + 엔진 단독: R 3/3·그냥 snapshot 이 다른 출처 칸을 냄 → 엔진은 OOPIF 를 다룰 줄 안다. A(CSS)는 진짜 크롬에서도 안 됨(엔진 한계, Iframe ref 로 우회).
2. 우리 앱: 같은 R 이 `getFullAXTree … not found` → 다리·Electron 디버거 쪽에서 자식 세션이 엔진 길에 안 이어지는 문제가 유력.
3. 격리 끔: 엔진이 칸 안까지 읽지만 click 이 `outside the viewport` → 격리를 끄는 것만으로는 해결 안 됨, 탐침만 칸을 읽게 됨.

남은 파일: `checks/T-07-server.mjs` 에 `/cellpw`·`/xpw`(비밀번호 칸이 있는 다른 출처 칸) 쪽 추가, `.rail/trial/T-07/standalone.mjs` 신설, `main.mjs`·`explore.mjs` 에 `T07_NOISO`·`T07_ONLY`·`iso` 추가.
