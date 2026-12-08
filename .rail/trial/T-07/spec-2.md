# T-07 두 번째 시험: 다리가 자식 세션(다른 프로세스 칸)을 엔진에 이으면 다른 출처 칸 ref 누르기가 된다 (버릴 코드)

## 무엇을 확인하나
- 앞 시험(docs/decisions/T-07-frame-trial.md, 커밋 6088f58)에서 우리 앱의 다른 출처 칸 ref 누르기가 0/3 이었다. 같은 엔진이 엔진 자체 크롬에서는 Iframe ref 로 3/3, 그냥 snapshot 도 다른 출처 칸 안을 냈다. 원인은 다리(탭 디버거 ↔ 엔진 통로, `src/vendor/orca/`)에서 자식 세션이 엔진에 이어지지 않는 것으로 보인다(엔진은 `Target.setAutoAttach` 를 보내고 `Target.attachedToTarget` 도 받지만 그 세션으로 명령을 안 보냄).
- 조정자 판정(2026-12-09, D-15): A(엔진 스냅숏)를 지키고 다리 고장을 고친다. 이 시험은 그 고침이 되는지 버리는 코드로 먼저 본다. 안 되면 고치려 애쓰지 말고 멈춰서 사실을 보고한다(조정자가 다시 판단).
- 통과 기준(숫자):
  1. 고친 다리로 우리 앱(시험 모드)에서 로컬 `/xo`·`/xi`(checks/T-07-server.mjs) 다른 출처 칸 단추를 ref 로 눌러 칸 안 글이 CLICKED CROSS 로 바뀜 3/3씩. 엔진에 들어가는 길은 Iframe ref(`frame @eN` → snapshot → click) 또는 그냥 snapshot 에 칸 안이 나오면 그 ref 바로 click.
  2. 그냥 `snapshot` 이 다른 출처 칸 안 글(CELL CROSS)을 내는지 적는다(진짜 크롬은 냄).
  3. `node checks/T-07.mjs` 가 고친 판에서 종료 0(3/3, 남은 데몬 0)이면 더 좋다 — 안 되면 어느 판정 줄에서 걸리는지.
  4. 같은 출처 칸·the-internet `/nested_frames`(Iframe ref 로 LEFT·MIDDLE·RIGHT·BOTTOM) 는 고친 뒤에도 3/3(깨지지 않음).
- 조정자 조건(시험에서 재고 적는다, 깨지면 고치지 말고 멈춰 보고):
  a. 다리 약속 그대로: `node --test tests/bridge.test.mjs` 통과(127.0.0.1·64자 토큰·없으면 404·Origin 403).
  b. 다리의 비밀번호 칸 AX 가림(`src/vendor/orca/password-ax-mask.mjs`)이 자식 세션 답에도 걸림: 비밀번호 칸이 있는 다른 출처 칸 쪽(`/xpw`, 합성 값을 시험 도우미나 디버거로 넣은 뒤)에서 엔진 snapshot 원문에 그 값이 없음.
  c. 다른 출처 칸 스냅숏 글도 응답 관문(maskPolicy)을 지남: 고친 판 제품 앱 `mab --tab <id> snapshot` 답에 넣은 합성 값이 없고 가림 표시가 보임(관문이 실제로 그 글을 지나는지 — 가능하면 관문 함수 호출을 세거나 합성 쿠키·토큰 꼴 글을 칸에 두고 가려지는지로).
  d. 이은 뒤 `node --test .rail/check/M7-15-open/m4-oopif-focus.test.mjs` 를 고친 판에서 돌려, 다른 출처 칸 안 비밀번호 칸 키보드 입력이 지금처럼 거절(칸이 알린 값 0)되는지. 이 시험 파일 안 '같은 출처 iframe' 대조 세 시험은 지금도 실패하는 주인 질문 건이라 그대로 실패해도 된다(바뀌면 적기). 다른 출처 쪽 시험이 새로 실패하면(새는 길) 고치지 말고 멈춰서 보고.
  e. 엄격 탭 규칙 그대로: 다른 출처 칸 쪽 탭의 `mab tab list` strict 값과 까닭을 고치기 전·후 적는다(엄격 탭 감지 코드 tabs passwordInfo·markStrict·strict.mjs 는 조정자 보류 줄이라 손대지 않는다).

## 자료
- 로컬 `checks/T-07-server.mjs`(`/xo`, `/xi`, `/xpw`, `/same`, `/many`), the-internet `/nested_frames`(읽기만, 제출·로그인 없음).

## 방법 (같은 축: 다리가 자식 세션을 다루는 길)
- A(지금): 다리 그대로 — 앞 시험 숫자 그대로 쓴다(0/3).
- B(고침): 다리가 엔진의 자식 세션 명령(`sessionId` 붙은 메시지)을 탭 디버거의 그 자식 세션으로 넘기고, 자식 세션 알림·답을 엔진에 돌려준다. 어디가 끊기는지는 먼저 재서 찾는다: 엔진 ↔ 엔진 자체 크롬 사이에 127.0.0.1 기록용 중계(시험 폴더 안, 버리는 코드)를 두고 오가는 CDP 메시지 이름·sessionId 를 기록해(값·주소·토큰은 기록에 남기지 않음), 같은 쪽에서 엔진 ↔ 우리 다리의 기록과 견준다. 예: `Target.attachedToTarget` 의 `targetInfo`(type·url·attached)·`waitingForDebugger`, `Runtime.runIfWaitingForDebugger`, `Target.getTargets`/`setDiscoverTargets` 답, 자식 세션 `Page.enable`·`Runtime.enable` 답 등.

## 할 일
1. 버리는 작업 트리에서만 고친다: `git worktree add --detach /tmp/t07b HEAD` 와 `ln -s <레포>/node_modules /tmp/t07b/node_modules`. 이 레포 작업 트리의 `src/`·`tests/`·`scripts/`·`checks/` 는 고치지 않는다(지금 다른 작업자는 없지만 리더 작업 트리다). 끝나면 고친 diff 를 `.rail/trial/T-07/bridge-fix.diff` 로 남기고 `git worktree remove --force /tmp/t07b`.
2. 고침은 `src/vendor/orca/` 안 파일만, 고친 줄에 `mab:` 주석. 다른 파일을 고쳐야 한다면 고치지 말고 왜 필요한지 보고.
3. 기록용 중계·견줌 스크립트는 `.rail/trial/T-07/` 안에.
4. 결과는 `.rail/trial/T-07/result.md` 에 `## 두 번째 시험: 다리 자식 세션 잇기` 절로 더한다(숫자, 원문 오류, 조건 a~e 각각의 결과, 끊긴 곳 한 줄 설명, 고친 파일·줄 수).

## 하지 말 것
커밋. 이 레포 작업 트리의 제품·시험 파일 고치기. HOME 을 바꾸지 않는다. 앱·시험용 Electron 은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만, 창은 보이지 않게 띄우고 띄우기 전에 그 환경을 글로 단언한다. 엔진 자체 크롬은 `AGENT_BROWSER_EXECUTABLE_PATH` 로 `~/.agent-browser/browsers/chrome-147.0.7727.57/…` 만, headless·엔진 임시 프로필·임시 소켓 폴더(주인 Google Chrome.app·프로필 절대 안 씀). 다리 주소·토큰은 출력·기록·파일에 남기지 않는다(앞 시험에서 한 번 찍힌 일이 있음 — 처음부터 가림을 넣고 시작). 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 사진은 찍지 않는다(글 출력). 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·남의 Electron(~/.mab-demo, 다른 세션 npm start 앱)은 건드리지 않는다.

## 보고 (worker_done)
쉬운 말 한 문장, 통과 기준 1~4 숫자, 조건 a~e 결과, 끊긴 곳과 고침 요약(파일·줄 수), 남은 앱·데몬·크롬 수, 앞 앱 이름. 기획서 T-07 줄 초안(`- T-07 … — 시험: 통과|실패 · <숫자> · 감수: <한 줄> · 검증기: T-07`).

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)


- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).


## 끝내기 (레일이 붙임)
- 일을 마치면(실패여도) Orca 안내문에 적힌 `orca orchestration send --type worker_done ... --outcome succeeded|failed` 완료 보고를 한 번 보내고 차례를 끝낸다. 보내지 않으면 리더가 이 일을 닫지 못한다.
