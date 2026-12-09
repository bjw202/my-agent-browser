# M9-audit 레일 감사 (M8·M9, 읽기 전용)

## 범위
- 지난 감사(M7 다시 감사, `.rail/review/M7-reaudit.json`, 끝 기록 커밋 a9e76ac) 뒤의 마일스톤 M8(느린 화면 살리기)·M9(프레임 스냅숏, 위험) 전체: `git log --oneline a9e76ac..HEAD`, `git diff a9e76ac..HEAD -- . ':!.rail/log.jsonl' ':!.rail/state.json'`.

## 위치
- 코드: `src/main/`(commands·frames·tabs·engine·strict·main·server·login-keep·paths), `src/vendor/orca/`(Orca 에서 잘라 온 다리, 이 앱이 더한 줄은 `mab:` 주석), `src/cli/`(mab·script·skill), `scripts/`(run-tasks·tasks·long-run·intranet-sim·helper·secret-scan), 검증기 `checks/T-0*.mjs`
- 시험: `tests/*.test.mjs`(M8 은 `tests/m8-*`, M9 는 `tests/m9-*`), 재현 시험 `.rail/check/<step>/`
- 기획서: `docs/PLAN.md`(맨 위 네 줄, "## 첫날 실패 장면" 의 "깨지면 안 되는 것", 장면 S10·S11, 결정 D-10~D-19), 결정 문서 `docs/decisions/`, step 표 `docs/plan/M8.md`·`docs/plan/M9.md`, 코드 지도 `CLAUDE.md`
- 레일 기록: `.rail/log.jsonl`, `.rail/check/`(확인 기록 json·재현 시험), `.rail/review/`(M8-6.json, M9-4.json), 리허설 `.rail/rehearsal/M8/`·`.rail/rehearsal/M9/`
- 규칙 파일: `.claude/rules/*.md`(Codex 는 자동으로 읽지 않으니 직접 연다)

## 시험·앱을 돌릴 때
- HOME 은 절대 바꾸지 않는다. 시험 앱은 임시 폴더 둘을 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래, 예 `mktemp -d /tmp/m9a.XXXX`)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로 띄운다(pid 적기, 앱 기록 "준비됨"·"키체인: 흉내" 확인). 검증기 `checks/T-0*.mjs` 와 `node scripts/run-tasks.mjs` 는 그 환경 변수로 돌린다. 끝나면 내가 띄운 pid 만 SIGTERM 으로 끄고 임시 폴더를 지운다. pkill·killall 쓰지 않는다.
- 로그인 시험은 흉내 사이트(`node scripts/intranet-sim/server.mjs`, 127.0.0.1, 가짜 계정)로만. 회사 시스템·실제 계정·인터넷 사이트 로그인·양식 제출, 주인 Chrome 프로필, 주인 앱 자리(`~/Library/Application Support/my-agent-browser`), 주인 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`), 남의 Electron(~/.mab-demo, 다른 세션의 npm start 앱)은 쓰지도 건드리지도 않는다.
- 운영체제 창(키체인·권한·알림 허락)이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다. 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 시작 전·중·뒤에 적는다. 사진은 찍지 않는다(글 출력).
- 비밀 값(흉내 계정 비밀번호, 세션 쿠키 값, `/sso?ticket=` 표 값, 다리 64자 토큰)은 보고·json 에 글자로 적지 않고 횟수만 센다.

## 하지 말 것
제품 코드·시험·기획서·표·레일 파일 고치기(쓰는 것은 `.rail/review/M9-audit.json` 하나), 커밋, 원격 푸시.

## 보고 (worker_done)
must 수, nice 수, 돌린 명령마다 통과·실패·건너뜀 숫자, 앞 앱 이름, 띄운 앱·서버·데몬을 닫았는지, 본 범위.

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).

## 규칙 파일 (리더가 붙임: Codex 는 .claude/rules 를 읽지 않는다)
### .claude/rules/frames.md
---
paths:
  - "src/main/frames.mjs"
  - "src/main/commands.mjs"
  - "src/vendor/orca/cdp-debugger-channel.mjs"
  - "tests/m9-*"
---
# 칸(프레임) 잇기 규칙 (M9, D-15·D-19)

- `snapshot`(옵션 `-s`·`--delta` 없음)은 칸마다 엔진 스냅숏을 떠 `- frame "이름" (출처) [ref=eN]:` 머리 줄 아래 들여 이어 붙인다. 칸이 없는 쪽은 엔진 답 그대로(이음 일을 하지 않음). 이은 글은 응답 관문을 빠짐없이 지난다 — 모든 명령 공통 두 겹 거름은 받아들였고, 칸이 관문 호출을 더하지 않는다. 시험: tests/m9-2-*, .rail/check/M9-6/must2-gate-once.test.mjs
- 칸 안 ref 는 앱이 칸 사슬과 칸 요소의 엔진 ref(수명 표지)를 기억했다가 들어가 누르고 나온다. 칸 구성이 바뀌거나(이름 맞바꿈·순서·갈아 끼움) 쪽이 다시 불렸으면 아무것도 누르지 않고 한국어 한 줄 "snapshot 다시". 이름·src 는 머리 줄 글에만 쓴다. 시험: tests/m9-2-fix-*, m9-6-frame-identity, m9-7-stale-ref
- 칸만 보기: 엄격이 아닌 탭 `snapshot --frame @eN`(엔진엔 그 옵션이 없어 앱이 들어가 뜸), 엄격 탭은 분류표 그대로 거절하고 `frame @eN` → `snapshot`, 돌아오기 `frame main`. 시험: tests/m9-3-*
- 탭별 읽기·쓰기 자물쇠. 명령 하나 55초 마감(자물쇠 기다림 포함, 넘으면 `command_timeout`, 칸 안에 남지 않음). 시험: tests/m9-6-command-limit
- 엔진에 보내기 직전 한 자리(D-19): 모든 엔진 호출은 `rawRun` 을 지나고, 거기서 commands 가 넘긴 `gateFor`(사람 차례·대화 상자, 읽기 허용은 지금 판정)로 늘 다시 본다. 새 엔진 호출 길은 `rawRun` 을 거쳐야 한다(엔진을 직접 부르지 않는다). 칸에서 나오는 정리 `frame main` 만 확인 없이. 시험: tests/m9-8-*, .rail/check/M9-6/must5-*, .rail/check/M8-6/handoff-wait
- 다른 출처 칸은 다리가 `Target.setAutoAttach` 답보다 앞선 자식 세션 알림을 엔진의 다음 명령 뒤로 미뤄(연결 세대별 셈) 엔진에 잇는다. 쥔 알림 순서 둘은 아직 nice(`.rail/check/M9-1/hold-order.test.mjs` 첫째·둘째). 시험: tests/m9-1-*, m9-6-bridge-epoch
- 엄격 탭 감지 줄(tabs 의 passwordInfo·#pierceCount·markStrict, strict.mjs)은 이 모듈이 부르기만 한다. 다른 출처 칸이 있는 쪽은 탐침이 못 읽어 엄격이 된다(그대로).

### .claude/rules/human-turn.md
---
paths:
  - "src/main/tabs.mjs"
  - "src/main/commands.mjs"
  - "src/main/frames.mjs"
  - "src/main/main.mjs"
  - "src/main/tabbar.*"
  - "src/main/tabbar-preload.cjs"
  - "scripts/helper.mjs"
  - "scripts/long-run.mjs"
  - "scripts/tasks.mjs"
  - "scripts/intranet-sim/**"
  - "checks/T-05*.mjs"
---
# 풀림 알아채기와 사람 차례 규칙 (M6, D-12·D-13 — 상세 docs/decisions/D-12-logout-detect.md, D-13-human-turn.md)

- 셈: commands 의 `LOGIN_WATCH`(= ACTIONS, hover·scroll·focus 포함) 동작 앞뒤로 `tabs.loginBegin`·`tabs.loginCheck` 가 모든 프레임의 보이는 비밀번호 칸을 센다. 동작 뒤 0.5초 동안 50ms 마다 + 적재·이동 신호마다(T-05 A+B), 적재가 끝나 조용하면 일찍 멈춤. 늘 때만 풀림. 숨은 칸(0×0, display·visibility, 불투명도 0 조상 포함, 부모 쪽에서 숨긴 iframe)은 세지 않는다. 까닭 하나: basicAuth > 401 > newPasswordField. 시험: tests/logout-detect.test.mjs, tests/m6-7-review.test.mjs, 검증기 checks/T-05.mjs
- 풀림·사람 차례 함수는 탭 관리 쪽의 "있으면 쓰는" 함수다(`loginBegin`·`loginCheck`·`humanTurnOf`·`basicAuthOf`·`countOf`·`captureOf`). 가짜 탭으로 도는 잠긴 시험(secret-mask, m4-2-key-alias, m4-4-review, clear-guard)은 이 함수가 없어도 그대로 통과해야 한다.
- 늦은 풀림: 이동이 있으면 늦은 훑기가 사람 차례를 연다. 같은 문서에 칸이 늦게 생기면 탭의 `judged`(마지막 판정 뒤 셈)보다 다음 동작 앞 셈이 커서 엔진 전 `human_turn`. 다 했음·이동·적재에서 기준을 새로 잡는다.
- 사람 차례 탭: 읽기(snapshot, get, screenshot, tab list)는 가림을 거쳐 되고 나머지는 엔진 전 `human_turn`. 거절 순서는 `secret_input` 먼저. 시험 도우미 표지 요청(`helper: true`)은 시험 모드에서만 지나간다.
- 기본 인증: `login` 신호의 콜백을 잡아 둔다(취소 안 함). 그동안 엔진은 그 탭에 붙지 못하므로 읽기(get url·title·text·count, snapshot, screenshot)는 앱이 곧바로 답하고, 엔진 명령 도중 오면 `runUntilDialog` 가 기다리지 않고 `loggedOut: basicAuth` 로 돌아온다. 글자는 탭 줄 칸 → `login` 응답으로만, 저장·기록·답에 없음. 크로미움은 넣은 인증을 그 실행 동안 기억한다. 시험: tests/basic-auth-turn.test.mjs, tests/m6-4-read-basic-auth.test.mjs
- 창 앞으로·알림은 main 이 주입하는 함수. `MAB_QUIET=1` 또는 `MAB_TEST_MODE=1` 이면 창을 show:false 로 만들고 showInactive, 앞으로·독 튕기기·알림을 하지 않는다(주인 키보드 포커스). Electron 알림은 맥 개발판에서 실패 → 앱 기록 한 줄과 독 튕기기.
- `wait-human`: 기본 30분, 타이머 한도(2^31-1ms) 안으로 자름. 풀리면 `{waited:true, before, now}`(before 는 튕기기 전 주소).
- 흉내 사이트(`scripts/intranet-sim/server.mjs`): 풀림 꼴 redirect·frame·alert·same200(`--expire-mode`, 표준 입력 `expire`·`mode 꼴`), 기본 인증 `/basic/`. 긴 시험 `scripts/long-run.mjs` 셈은 순수 함수(countRun·finalLine·missingModes), alert 꼴은 대화 상자 닫은 답에서 알아채면 알아챔(docs/plan/M6.md "셈의 뜻"). 시험: tests/long-run.test.mjs
- 넘긴(handoff) 탭(M8-8): 요소를 기다리던 동작은 기다리는 동안과 엔진 직전에 사람 차례를 다시 봐 `human_turn` 으로 멈춘다(넘긴 뒤 엔진 click 0회). 시험: tests/m8-8-handoff-wait.test.mjs, .rail/check/M8-6/handoff-wait.test.mjs
- 3판 M9(D-19): 기다린 뒤(자물쇠·요소·칸 옮기기) 사람 차례·대화 상자 확인은 엔진에 보내기 직전 한 자리(`frames.mjs` 의 `rawRun` + commands 의 `gateFor`)에서 한다. 자리마다 따로 더하지 않는다. 시험: tests/m9-8-*, .rail/check/M8-6/handoff-wait.test.mjs

### .claude/rules/strict.md
---
paths:
  - "src/main/strict.mjs"
  - "src/main/commands.mjs"
  - "src/main/tabs.mjs"
  - "src/main/login-keep.mjs"
  - "src/cli/script.mjs"
  - "src/cli/skill.mjs"
  - "tests/m7-*.test.mjs"
---
# 로그인한 탭 엄격 모드 규칙 (D-18)

결정·한계·다시 볼 조건은 `docs/decisions/D-18-strict-login-tab.md`. 여기는 코드를 만질 때 지킬 것만.

- 로그인한 탭 정의 넷(닫힐 때까지 고정, `tabs.strictOf`/`markStrict`): 비밀번호 칸이 있었던 적(닫힌 shadow 는 DOMSnapshot 으로 셈), 로그인 꼴 사람 차례, 로그인 사이트(앱 자리 호스트 목록 0600, `setLoginSites`), 탐침 실패. 탐침이 실패하면 엄격으로 본다(느슨하게 넘기지 않음).
- 분류표 `strict.mjs`(명령·하위 명령·옵션)에 없는 것은 기본 거절. 엔진에 새 명령·옵션이 생기거나 mab 에 명령을 더하면 표에 넣고 시험(tests/m7-8-strict-tab)을 같이 고친다. `connect` 줄(`--remote-debugging-port` 포함)은 한 덩어리 그대로 둔다(tests/bridge 가 봄).
- 거절은 엔진 전, 코드 `strict_tab`. 차례는 옛 거절이 먼저: secret_input → human_turn → secret_script → secret_unreadable → strict_tab. 모든 탭에서 거절: state·HAR 내보내기, 엔진 auth·자격 증명, `wait <선택자> --state`.
- 출력 가림은 관문 하나(commands 의 마지막 출력 길)로만. 새 출력 길을 따로 만들지 않는다. `mab js` 는 걸음마다 같은 관문을 지난다.
- 앱은 `createAppHandler`(realTabs: true)를 쓴다. 시험의 가짜 탭은 탐침 함수가 없을 때만 예외(D-18 문서의 "가짜 탭 예외").
- 읽는 사이 문서가 바뀌면(`docGenOf`) `doc_changed` 로 거절한다. 늦게 적재되는 프레임 쪽에서 날 수 있다.
- `mab login forget` 은 디스크 목록만 지우고 열린 탭 표지는 그대로.
- 주인 결정(2026-12-09): 이 울타리를 더 넓히지 않는다. 리뷰 미룸 목록은 `.rail/review/M7-12.json` 의 deferred.
- 3판 M9(D-15): 칸 글도 같은 응답 관문을 지난다(칸 잇기는 `frames.mjs`, `.claude/rules/frames.md`). 엄격 탭의 `snapshot --frame` 은 분류표대로 `strict_tab`, 칸만 보려면 `frame @eN` → `snapshot` → `frame main`. 시험: tests/m9-3-*, .rail/check/M9-6/must2-gate-once.test.mjs

### .claude/rules/bridge.md
---
paths:
  - "src/vendor/**"
  - "src/main/tabs.mjs"
---
# 다리(탭 ↔ 엔진) 규칙

- `src/vendor/orca/` 11파일은 Orca v1.4.291(커밋 98bb6c1)에서 잘라 온 것이다. 파일 머리 출처 주석과 "바꾼 것" 줄을 지우지 않는다. 이 앱이 더한 줄에는 `mab:` 주석을 붙인다.
- 뺀 것(손님 탭 입력·화면 보정, 원격 입장 검사, paint hold)과 빠지면 안 되는 것은 `docs/HOW-TO-BUILD.md` 단계 1 표를 따른다. 더 가져오면 `THIRD_PARTY_NOTICES.md` 표도 고친다.
- 다리 주소는 `ws://127.0.0.1:<포트>/<64자 토큰>`. 토큰 없으면 404, Origin·다른 Host 면 403(`cdp-loopback-request-guard`). 시험: tests/bridge.test.mjs
- 숨긴 창·가려진 탭 입력: 루트 세션 `Input.*` 을 줄 세워 첫 입력 전 초점 흉내, `mousePressed` 마다 `capturePage`(cdp-ws-proxy). 탭은 `setVisible(false)` 로 숨기지 않고 겹쳐 둔 뒤 지금 탭을 맨 위로 올린다(숨기면 사진이 멈춤).
- 탭 닫기는 `tabs.beforeClose` 로 엔진 데몬 close 를 기다린 뒤 닫는다(× 와 `mab tab close` 같은 길).
- 3판 M9: `cdp-debugger-channel.mjs` 가 `Target.setAutoAttach` 답보다 앞선 자식 세션 알림을 엔진의 다음 명령 뒤로 쥐었다 낸다(최대 64개·3초, 연결 세대별 셈). 다리 약속(127.0.0.1·64자 토큰·404·Origin 403)은 그대로. 시험: tests/m9-1-*, tests/m9-6-bridge-epoch.test.mjs

### .claude/rules/engine.md
---
paths:
  - "src/main/engine.mjs"
  - "src/main/commands.mjs"
  - "src/main/server.mjs"
  - "src/cli/**"
  - "scripts/**"
---
# 엔진·명령 규칙

- 엔진은 agent-browser 0.43.0 판 고정. 다리 주소는 명령마다 환경 변수 `AGENT_BROWSER_CDP` 로만 넘기고, 주소 없는 탭은 엔진을 부르지 않는다(부르면 그 이름의 데몬만 생김). 시험: tests/cli.test.mjs, tests/stray-daemon.test.mjs
- 엔진 환경: 사용자의 `AGENT_BROWSER_*` 를 빼고 SOCKET_DIR(`/tmp/mab-ab-<uid>`), 빈 CONFIG, IDLE_TIMEOUT_MS=600000, NO_AUTO_DIALOG, NO_VERSION_CHECK 만 넣는다.
- 엔진 데몬은 뜰 때마다 토큰 없는 화면 송출 포트를 연다. 명령 뒤 `<세션>.stream` 이 보이면 `stream disable`. (시험 없음)
- `run` 은 세션·연결·브라우저 띄우기를 바꾸는 옵션(`--session`, `--cdp`, `--profile` …)과 명령(`connect`, `stream`, `get cdp-url` …)을 거절하고, 답·오류의 토큰을 가린다. 시험: tests/run-guard.test.mjs
- 탭을 적지 않은 `run`·`tab-close`·`tab-show` 는 `need_tab`(종료 코드 2, 문구는 `NEED_TAB` 하나). 엔진의 `tab` 명령도 거절. 시험: tests/need-tab.test.mjs, tests/tab-ambiguity.test.mjs
- 데몬 정리: 탭 닫기 때 close, 앱 시작·끝 때 소켓 폴더 세션을 이름과 상관없이 sweep.
- mab 종료 코드: 0 성공, 1 실패, 2 쓰는 법(거절 포함), 3 앱 꺼짐. mab 자기 옵션(`--tab`, `--session`)은 명령 앞과 맨 끝 꼬리에서만 읽는다. 시험: tests/cli-args.test.mjs
- 2판: 엔진 `batch`·`wait --download` 거절(몰아 하기는 `mab js`). `download <누를 곳> <경로>` 는 앱이 받는다(엔진은 다리 연결에서 거절). `wait --url` 은 앱이 탭 주소를 직접 본다(엔진 것은 이동 중 시작하면 안 끝남). 화면 밖 요소라 거절되면 scrollintoview 뒤 한 번 다시. 시험: tests/v2-guard.test.mjs
- 대화 상자: tabs 가 디버거 신호로 상태를 들고, commands 가 `dialog` 말고는 `dialog_open` 으로 곧바로 거절. `dialog accept|dismiss|status` 는 엔진을 부르지 않고 tabs.handleDialog(Page.handleJavaScriptDialog)로 — 엔진은 대화 상자가 뜬 쪽에 새로 붙지 못한다. 디버거로 풀면 Electron 이 그린 상자가 남으므로 `-cancel-dialogs` 를 보낸다. 엔진 명령 도중 뜨면 기다리지 않고 돌아온다. 탭은 빈 쪽을 열고 다리를 붙인 뒤 진짜 주소로 간다(아무것도 안 연 탭에는 디버거가 곧 떨어짐). Electron 에는 prompt() 가 없다. 시험: tests/m2-4-dialog-review.test.mjs
- `text=글` 선택자는 commands 의 textSelector 가 동작 명령(click·fill …)만 `find text <글> <동작>` 으로 바꾸고, 막기 검사는 바꾼 뒤 인자로 한다. 시험: tests/m2-text-selector.test.mjs
- 영수증은 ACTIONS 명령에만, 일이 있을 때만 붙인다(읽은 바이트가 성공 기준이라 기본으로 쪽 모양을 붙이지 않는다).
- 3판 M4(D-10): 비밀번호 칸 값은 tabs 가 모든 프레임에서 읽어(마지막 읽은 값도 메모리에만) commands 가 run 답·오류·영수증·탭 목록·대화 상자 문구에서 `<비밀번호 가림>` 으로 바꾼다. 비밀번호 칸 `get value`·입력 계열(fill·type·find fill|type·press/key·keydown·keyup·keyboard type|inserttext·clipboard paste)은 `secret_input`(종료 코드 1), 칸 정보를 못 읽으면 `secret_unreadable`. eval 은 앞뒤 비밀번호 칸 값을 견주어 바뀌면 되돌리고 거절. 판정은 엔진 공통 옵션을 빼낸 명령·위치 인자로. 도우미 표지 요청은 `MAB_TEST_MODE=1` 앱에서만, 채우기는 탭 디버거로(엔진 인자에 글자 없음). 시험: tests/secret-mask.test.mjs, tests/m4-2-key-alias.test.mjs, tests/m4-4-review.test.mjs
- 쿠키·저장소 전체 지우기(`cookies clear`, `storage local|session clear`)는 `usage`(종료 코드 2)와 대신 할 길 한 줄. 없는 파일·빈 인자·폴더·파일 없는 upload 거절. 시험: tests/clear-guard.test.mjs
- 3판 M8(D-14, 상세 docs/decisions/D-14-nav-timeout.md): commands 의 한도 상수(`NAV_DEFAULT_LIMIT_MS` 30초, `NAV_WAIT_DEFAULT_MS` 5초·최대 30초, `QUIET_MS` 2초·상한 25초, `EVAL_DEFAULT_LIMIT_MS` 10초·최대 60초, `wait --url` 59초)가 한곳에 있다. 이동 한도는 `runWithNavLimit`(넘기면 tabs.stopLoading·`nav_timeout`·committed/stopped/url, 엔진이 안 돌아오면 `killDaemon`), 이동 중은 `navJobs`·`waitNavigation`(`navigating`), 없는 요소는 tabs 의 격리된 세계 탐침 `elementProbe`+`quietGuard`(`not_found_quiet`·`not_found`·`doc_changed`), eval 은 `terminateScript`(Runtime.terminateExecution, 엔진 상한 = 앱 한도 + 5초), 나가기 전 확인은 will-prevent-unload 셈으로 `leave_blocked`·`receipt.leaveBlocked`. `text=` click 도 `navVerb` 로 이동 한도를 탄다. 실패 답의 committed·stopped·url 은 MabError 에 실어 응답 관문을 지난다. `killDaemon` 은 `ps eww` 로 세션·소켓 폴더를 맞춰 보는 맥·유닉스 가정. 시험: tests/m8-*.test.mjs, checks/T-06.mjs, 재현 .rail/check/M8-*/

### .claude/rules/app.md
---
paths:
  - "src/main/main.mjs"
  - "src/main/login-keep.mjs"
  - "src/main/paths.mjs"
  - "checks/**"
---
# 앱 켜기·끄기와 로그인 유지 규칙

- 켜기 순서(startService): 지난번 데몬 sweep → 남긴 로그인 되살리기(첫 탭 전) → 쿠키 변화 듣기 → 소켓 서버. 시험·확인은 늘 임시 `MAB_HOME`·`MAB_ENGINE_SOCKET_DIR` 로 띄운다(주인 앱 자리와 키체인 항목을 섞지 않게).
- 끄기: 창 닫기·SIGTERM·SIGINT 모두 before-quit 정리 길(로그인 flush → 탭 데몬 close → sweep → 서버 닫기)을 한 번만, 10초 한도. 크로미움이 첫 신호 뒤 자기 처리기를 떼므로 정리 동안 신호 처리기를 다시 건다. 정리 뒤에는 `tabs.beforeClose` 를 비워 창이 닫힐 때 데몬을 다시 띄우지 않는다. 시험: tests/m5-1-sigterm-twice.test.mjs
- login-keep(D-11)은 Electron·운영체제를 모른다: 쿠키 저장소·암호화(available/encrypt/decrypt)·파일 자리·기록 함수를 받는다. 남기는 것은 `session: true` 쿠키만, 0개면 파일 지움, 임시 파일에 쓰고 이름 바꾸기, 기록에는 개수만. 첫 변화는 곧바로·이어지는 변화는 2초 모아 최대 10초. 시험: tests/login-keep.test.mjs, tests/m5-4-review.test.mjs
- `mab login forget`(commands 의 login-forget): 파일·임시 파일 지우고 그 실행 동안 안 남김, 열린 탭 쿠키는 그대로, 지우기 실패면 실패로 답함. 시험: tests/login-forget.test.mjs
- 바깥 정답 `checks/T-04.mjs`(verify): 제품 앱을 두 번 띄워 껐다 켠 뒤 업무 첫 화면과 남은 데몬 0. 안 꺼지면 SIGKILL.



## 넓게 볼 것 (레일이 붙임, 넓게 볼 것)
- 이번 step 표 약속만이 아니라 기획서(docs/PLAN.md) "## 첫날 실패 장면" 의 "깨지면 안 되는 것"(없으면 기획서 전체의 안전·비밀·개인 정보·주인 화면 약속)이 어떤 길로든 깨지는가? 그 약속에 닿는 길은 정해 준 범위 밖이라도 따라간다.
- 앞 확인·리뷰의 must 를 고친 방식이 정말 막았는가(예: 실행 전에 막지 않고 실행 뒤 되돌림)? (.rail/check/, .rail/review/)
- 시험이 쉽게 통과하게 짜였는가(건너뜀을 성공으로 셈, 가짜 대상만 씀, 문자열만 봄, 정해 놓고 안 쓰는 기준값)? 새 시험의 기대값 하나를 골라 완료 기준이나 재현 입력과 대 본다.
- 감사: 이 일에 관여하지 않은 눈으로 지난 감사 뒤 마일스톤들에 걸친 흐름에서 위 셋을 본다. 작업자 보고 대신 코드·시험·기획서·레일 기록(.rail/log.jsonl, .rail/check/, .rail/review/)을 읽고, 시험은 직접 다시 돌려 통과·실패·건너뜀 숫자를 센다. 코드·시험·기획서는 고치지 않고 .rail/review/M9-audit.json 에 {"must":[{"what","where","repro"}],"nice":[]} 만 쓴다.
- 보고에 본 범위(읽은 파일·돌린 명령)를 적는다. 다 못 봤으면 못 본 곳을 적는다.


## 끝내기 (레일이 붙임)
- 일을 마치면(실패여도) Orca 안내문에 적힌 `orca orchestration send --type worker_done ... --outcome succeeded|failed` 완료 보고를 한 번 보내고 차례를 끝낸다. 보내지 않으면 리더가 이 일을 닫지 못한다.
