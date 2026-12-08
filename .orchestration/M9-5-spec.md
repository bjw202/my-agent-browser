# M9-5 넣는 순간 확인 (주인 결정, D-18 끝 절)

## 무엇
주인 결정(2026-12-09, 조정자 전달 "가로 해", `docs/decisions/D-18-strict-login-tab.md` 끝 절): 비밀번호 칸이 있었던 탭(D-18 정의 1)에서는 키보드 직접 입력(keyboard type·inserttext, 글자 press, clipboard paste)과 선택자 채우기(fill·type 등)를 **엔진에 넣는 그 순간** 대상 칸이 비밀번호 칸이 아님을 확인할 때만 허용하고, 확인이 안 되면 거절한다. 감지를 넓히는 고침(프레임마다 초점 찾기)은 하지 않는다 — 확인할 수 없는 곳은 거절로 닫는다.
지금 새는 길 둘(재현 잠김):
1. 같은 출처 iframe 안 닫힌 shadow 비밀번호 칸에 초점이 있을 때 keyboard type·inserttext·글자 press 가 들어감 — `.rail/check/M7-15-open/m4-oopif-focus.test.mjs` 의 '같은 출처 iframe' 대조 세 시험(지금 실패).
2. 명령 때 없던 `#x` 가 엔진이 기다리는 사이 비밀번호 칸으로 늦게 생기면 fill·type 이 그 칸을 채움 — `.rail/check/M9-5/late-password.test.mjs` (가)(나-1)(지금 실패, 알린 입력 1번·15번). 같은 파일 (다)(늦게 생기는 일반 칸 fill 성공)는 지금 통과하고 고친 뒤에도 통과해야 한다.

## 처음 읽을 것
`CLAUDE.md`, `docs/decisions/D-18-strict-login-tab.md`(정의 1~4, 허용 목록, 끝 절), `docs/decisions/D-10-secret-input.md`, `docs/plan/M9.md`(머리 문단과 M9-5 줄), `.rail/check/M9-5.json`, 위 두 재현 파일, `src/main/commands.mjs` 의 입력 거절 길(secret_input·secret_unreadable·strict), `src/main/tabs.mjs` 의 입력 대상·초점 확인 자리, `.claude/rules/engine.md`·`strict.md`·`human-turn.md`, 아래 `workers-owner-safety.md`.

## 할 일
1. 확인을 "명령을 받은 때"가 아니라 "엔진에 넣는 그 순간"으로: 선택자 채우기는 엔진이 요소를 기다리다 늦게 생긴 칸에 넣지 못하게 한다(예: 앱이 대상 요소가 지금 있고 비밀번호 칸이 아님을 확인한 뒤에만 보내고, 없으면 앱이 기다렸다 다시 확인, 엔진에는 기다림 없이 보내기 — 방법은 고르되 엔진이 확인 뒤 다른 칸에 넣는 틈이 없게). 키보드 직접 입력은 지금 초점 칸이 비밀번호 칸이 아님을 확인할 수 있을 때만(초점이 iframe·닫힌 shadow 처럼 앱이 끝까지 못 따라가면 거절).
2. 거절 코드는 지금 있는 꼴(`secret_input` — 비밀번호 칸임을 앎, `secret_unreadable` — 확인할 수 없음)을 쓰고, 한 줄 안내는 대신 할 길(사람에게 넘기기 등)을 적는다. 새 코드를 만들어야 하면 까닭을 보고.
3. 적용 범위는 비밀번호 칸이 있었던 탭(정의 1). 다른 까닭으로 엄격한 탭(사람 차례·로그인 사이트·탐침 실패)과 엄격이 아닌 탭은 지금 동작 그대로 두고, 그 사실을 보고에 적는다(범위를 넓힐지는 조정자 몫).
4. 시험 `tests/m9-5-*.test.mjs`: 가짜 탭으로 판정 단위(확인됨→보냄, 비밀번호 칸→secret_input, 확인 못 함→secret_unreadable, 엔진 호출 수), 실제 앱으로 정상 일반 칸 입력(같은 탭 일반 칸 fill·keyboard type)이 그대로 성공.

## 조건
- 감지 함수(tabs 의 passwordInfo·#pierceCount·markStrict)와 strict.mjs 분류표는 고치지 않는다. 입력 대상 확인 자리만 고친다. 감지를 넓혀야만 되면 멈추고 보고.
- 잠긴 시험(tests/secret-mask·m4-2-key-alias·m7-8-strict-tab·m4-4-review 등)과 재현 파일은 고치지 않는다. 잠긴 시험과 뜻이 부딪히면 멈추고 보고. 시험 단언을 약하게 하거나 글자 모양을 바꿔 비켜 가지 않는다.
- 시험은 로컬 서버로만, 글자는 합성 값만.

## 고쳐도 되는 파일
src/main/commands.mjs, src/main/tabs.mjs(입력 대상 확인 자리만), 새 시험 tests/m9-5-*.test.mjs.

## 완료 기준
`node --test .rail/check/M9-5/late-password.test.mjs` 모두 통과, `node --test .rail/check/M7-15-open/m4-oopif-focus.test.mjs` 10/10, 정상 일반 칸 입력 성공(시험), 전체 `node --test` 통과(건너뜀 수), 재현 `.rail/check/M8-*/*`·`M7-15/*`·`M7-12/*`·`M7-7/m*` 그대로 통과, `mab skill` 8192바이트 이하(안내를 고쳤다면). 커밋 한 번(`fix(M9-5): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 사진은 찍지 않는다(글 출력). 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron 은 건드리지 않는다. 같은 작업 트리에서 M9-1 작업자가 src/vendor·scripts/intranet-sim 을 고치는 중이다 — 그 파일은 건드리지 않고, 커밋할 때 내 파일만 `git add` 한다(남의 고친 파일을 함께 커밋하지 않음).

## 보고 (worker_done)
확인하는 때와 방법(선택자 채우기·키보드 직접 입력 각각), 거절 코드·안내 글, 적용 범위와 그 밖 탭의 동작, 재현 결과(고치기 전 → 뒤), m4-oopif-focus 결과, 전체 node --test·재현 수, 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수, 보류 줄(감지 함수·분류표)에 닿아야 했던 곳(있으면).

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)


- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).
