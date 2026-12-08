# M8-6 M8 마지막 리뷰 (느린 화면 살리기)

## 처음 읽을 것
- `CLAUDE.md`, `docs/plan/M8.md`(머리 문단 전체와 표), `docs/PLAN.md` 의 맨 위 네 줄, S10 장면 줄, D-14·T-06 줄(`docs/decisions/T-06-stop-trial.md`), "깨지면 안 되는 것" 줄, D-10·D-12·D-13·D-18 줄
- 확인 기록 `.rail/check/M8-1.json` … `M8-5.json`, 재현 시험 `.rail/check/M8-*/`
- 규칙은 아래에 붙였다(Codex 는 `.claude/rules` 를 읽지 않는다).

## 범위
`git diff 57cbbba..HEAD -- . ':!.rail/log.jsonl' ':!.rail/state.json'` (M8 전체: 표 승인 뒤부터). 주로 src/main/commands.mjs, tabs.mjs, engine.mjs, src/cli/mab.mjs, skill.mjs, scripts/tasks.mjs, intranet-sim/server.mjs, 새 시험 tests/m8-*.test.mjs. 검증기 `checks/T-06.mjs` 는 그 앞(3754b84)에 들어왔다.

## 무엇을 보나
1. S10 과 이번 표의 약속: 멈춘 이동(M8-1, nav_timeout·committed·stopped·지금 주소), 이동 중 명령 한도(M8-2, navigating), 조용하면 일찍 끊기(M8-3, not_found_quiet), 쪽 코드 안전 시간(M8-4, eval_timeout·late), 나가기 전 확인(M8-5, leave_blocked). 60초 넘게 멈추는 명령이 어떤 길로든 남는지, 답만 보고 다음 수를 알 수 있는지.
2. 새 답 필드(지금 주소·선택자·오류 글)가 모두 응답 관문(gate/out, maskPolicy)을 지나는지 — 표(ticket)·토큰·비밀번호 값이 새 길로 새지 않는지.
3. 멈춤·끊기·기다림이 사람 차례·대화 상자·기본 인증·로그인한 탭(strict) 거절·비밀번호 칸 입력 거절·M7-13 문서 세대 검사와 순서가 맞는지. 기다리는 사이 문서·로그인 상태가 바뀌면 다시 보는지(changedAfterGen), 로그인한 탭에서 기준을 말없이 옮기지 않는지. `mab js` 걸음도 같은 길인지.
4. 주인과의 큰 약속이 어떤 길로든 깨지는지: AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다 / 로그인은 사람만 한다 / 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다 / 공개될 파일에 개인 정보가 없다. 특히 새로 들어온 것: 격리된 세계에서 선택자 요소 수를 세는 요소 확인(M8-3 elementProbe — 선택자로 값을 맞히는 단서가 새로 열리는가, 로그인한 탭의 [value…] 선택자는 엔진 길에 맡김), 엔진 데몬 끝내기(killDaemon — `ps eww` 로 데몬 환경을 읽음: 다리 토큰이 든 환경 글이 어디에도 기록·출력되지 않는지, pid 재사용·다른 프로세스에 닿는지), 쪽 코드 끊기(Runtime.terminateExecution 뒤 비밀번호 칸 앞뒤 견주기).
5. 앞 확인 must 를 고친 방식이 충분한지: M8-1 must 2(누르기 뒤 이동 한도·엔진 25초 오류), M8-3 must 1(하위 프레임 적재로 doc_changed — 다시 보기와 엔진 직전 한 번 더), M8-4 must 1(엔진 상한이 먼저 끝남), M8-5 must 1(reload·back·forward).
6. 시험이 쉽게 통과하게 짜였는지: 건너뜀을 성공으로 셈, 가짜 탭·가짜 엔진만 씀(실제 앱 길을 안 봄 — M8-5 확인에서 실제로 나옴), 문자열만 봄, 셈 변수가 실제 길에서 안 올라감. 판정으로 고친 시험 둘: `tests/m8-3-quiet.test.mjs` 의 한 시험을 (a)·(b) 로 나눔(조정자 허락, ca0d03e), `.rail/check/M8-5/reload-leave.test.mjs` 준비 순서 바로잡음(조정자 허락, 540bca9) — 느슨해지지 않았는지.
7. 리더가 모아 둔 판단거리(각각 must 인지 nice 인지):
   (가) killDaemon 이 환경 글을 빈칸으로 잘라 맞춤 — 소켓 폴더 경로에 빈칸이 있으면 못 끝냄(기본 경로엔 빈칸 없음).
   (나) 이동 중 탭에서 비밀번호 칸 입력 거절(secret_input) 대신 navigating 이 먼저 나갈 수 있음(어느 쪽도 엔진에 안 감).
   (다) 본문이 끝없이 오는 쪽은 그려져 있어도 명령마다 5초 뒤 navigating(reload·open 으로만 풀림, M8-2 확인 nice).
   (라) SSE 가 열린 쪽은 늘 바쁨으로 세어 없는 요소가 25초 뒤에야 끊김(M8-3 확인 nice).
   (마) 요청 없이 타이머로 명령 2초 뒤를 넘겨 생기는 요소는 not_found_quiet 로 끊김(여유 약 0.2~0.4초).
   (바) 명령 때 비밀번호 칸이 없던 쪽에서 `fill #x` 를 기다리는 사이 #x 가 비밀번호 칸으로 늦게 생기면 채워짐 — 옛 길, 엄격 탭 감지·입력 거절 줄이라 주인 질문으로 올림(고치지 않음). 이번 변경이 이 길을 넓혔는지만 판단.
   (사) 끝난 eval 뒤 늦게 도는 타이머가 비밀번호 칸을 바꾸면 앞뒤 견주기가 못 잡음(옛 한계).
   (아) 앞으로·뒤로 갈 기록이 없는 back·forward 는 엔진이 아무 일 없이 ok:true.
   (자) mab skill 이 8166바이트(한도 8192), 줄이며 뜻이 빠진 줄이 없는지.
   (차) 큰 사내 화면에서 비밀번호 칸 탐침(접근성 트리 전체 읽기 #axFocusIsPassword)이 느려지는지 — 아래 무거운 확인 4 로 잰다.
8. 새 층은 운영체제를 모르게(맥 가정은 paths.mjs·engine.mjs 엔진 패키지 이름에만). `ps eww` 같은 맥·유닉스 가정이 어디에 들어갔는지.
9. 기획서·코드 지도(CLAUDE.md)가 이번 변경과 맞는지. 가장 많이 자란 commands.mjs 에서 다음 기능을 어렵게 하는 것을 nice 에.

## 무거운 확인 (돌리고 결과를 보고에)
HOME 은 절대 바꾸지 않는다. 운영체제 창(키체인·권한·알림 허락)이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다. 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 시작 전·중·뒤에 적는다. 사진이 필요하면 창 번호로 앱 창만.
1. `node --test` 전체(통과·건너뜀 수). 재현 `node --test '.rail/check/M8-1/*.test.mjs' '.rail/check/M8-3/*.test.mjs' '.rail/check/M8-4/*.test.mjs' '.rail/check/M8-5/*.test.mjs'`.
2. 임시 폴더 둘을 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로(pid 적기, 앱 기록 "준비됨"·"키체인: 흉내" 확인). 같은 환경 변수로:
   - `node scripts/run-tasks.mjs --only T19,T20,T19s,T20s --runs 3` → 과제마다 걸린 시간과 마지막 줄 "성공 a/b, 건너뜀 c". T19 는 httpbin `/delay/3` 을 1초 한도로(공개 연습 사이트, 읽기만), T20 은 the-internet `/dynamic_loading/1`(읽기와 Start 누르기·eval 만, 아무것도 제출하지 않음). 인터넷이 안 되면 그 과제는 실패로 적고 까닭을 쓴다(성공으로 세지 않는다).
   - `node scripts/run-tasks.mjs --runs 1 --only T6-T11`(verify T-03 과 같은 것) 마지막 줄.
   - 끝나면 그 pid 를 SIGTERM 으로 끄고 이 앱 엔진 데몬 0 확인.
3. `node checks/T-04.mjs`, `node checks/T-05.mjs`, `node checks/T-06.mjs` 각 종료 코드. T-05 는 다른 시험 앱(위 2 와 같은 꼴의 임시 자리 앱)을 하나 띄워 둔 채 10번 돌려 통과 수(흔들림 재현 여부)를 적고, 곁 앱을 닫는다.
4. 큰 사내 화면 탐침 시간: /tmp 아래 임시 폴더에 정적 쪽 둘을 만들어 로컬 http 서버(127.0.0.1)로 띄운다 — (작은) 비밀번호 칸 하나 + 요소 몇 개, (큰) 비밀번호 칸 하나 + 표 행 5천 개쯤(요소 수만 개). 시험 모드 앱에서 각 쪽 탭에 `get title`·`click <있는 단추>` 를 5번씩 보내 답 밀리초 중앙값을 적는다(접근성 트리 읽기 몫이 커지는지). 쪽·서버는 끝나면 지운다.
5. 비밀 0 검사(숫자만): 시험 비밀번호 글자(scripts/intranet-sim/accounts.json 의 값), 흉내 사이트 세션 쿠키 값, `/sso?ticket=` 표 값, 다리 토큰(64자)이 위 실행들의 표준 출력·오류 전체와 앱 기록에 몇 번 나오는지, `git log -p 57cbbba..HEAD` 의 accounts.json 밖 내용에 몇 번 나오는지. 글자 자체는 적지 않는다.
6. 회사 시스템·실제 계정·인터넷 사이트 로그인·주인 Chrome 프로필·주인 앱 자리(`~/Library/Application Support/my-agent-browser`)·주인 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)는 쓰지도 건드리지도 않는다. 남의 Electron(~/.mab-demo, 다른 세션의 npm start 앱)은 건드리지 않는다. pkill·killall 쓰지 않는다.

## 결과
지적을 `.rail/review/M8-6.json` 에 `{"must":[{"what","where","repro"}],"nice":[{"what","where"}]}` 꼴로 써라. 꼭 고칠 것(must)마다 재현 방법을 한 줄로. must 는 완료 기준·장면·약속을 어기는 것만, 취향은 nice. 엄격 탭 감지·키보드 입력 줄(tabs 의 passwordInfo·#pierceCount·#axFocusIsPassword·markStrict, commands 의 입력 거절·strict 분류, strict.mjs)을 비켜 가는 새 길을 찾으면 must 로 적되 "설계 결정 거리(주인 질문)"라고 표시하라(조정자 조건: 고치지 않고 올림).

## 하지 말 것
제품 코드·시험·표·레일 파일 고치기, 커밋, 원격 푸시.

## 보고 (worker_done)
must 수, nice 수, 판단거리 (가)~(차) 각각 판정, 무거운 확인 숫자(node --test 통과 수, 재현, run-tasks 과제마다 시간과 마지막 줄, T-03 줄, T-04·T-05(10번 중 통과)·T-06, 큰 화면·작은 화면 답 중앙값, 비밀·토큰 횟수, 앞 앱 이름), 띄운 앱·서버·데몬을 닫았는지. 리뷰가 15분 안에 끝났으면 위 범위를 다 봤는지(못 본 파일·항목) 적어라.

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).

## 이 변경에 걸리는 규칙 (리더가 붙임: Codex 는 .claude/rules 를 읽지 않는다)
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

### .claude/rules/human-turn.md
---
paths:
  - "src/main/tabs.mjs"
  - "src/main/commands.mjs"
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


## 끝내기
일을 마치면(실패여도) Orca 안내문에 적힌 `orca orchestration send --type worker_done ... --outcome succeeded|failed` 완료 보고를 한 번 보내고 차례를 끝낸다.
