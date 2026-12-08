# M8-1-fix 멈춘 이동 살리기 — 확인 must 2 고침

## 무엇
M8-1(커밋 c291fed, 멈춘 이동 살리기 G20) 확인이 꼭 고칠 것 2건을 냈다(`.rail/check/M8-1.json`). 재현 시험 `.rail/check/M8-1/nav-limit-gaps.test.mjs` 는 다른 작업자가 썼고 잠겨 있다(8bd4edb). 이 시험이 통과로 바뀌는 것이 완료 기준이다. 재현 시험은 고치지 않는다.
1. (must 1) click 등 이동을 일으키는 동작에 `--timeout 1000` 을 줘 늦은 쪽(머리 늦음) 링크를 누르면, 클릭 직후 탭이 아직 적재 중으로 잡히지 않아 한도 검사가 지나쳐 4.9초 뒤 성공 답이 온다. 1.5초 안에 멈추고 nav_timeout 답(committed·stopped·지금 주소)이 와야 한다.
2. (must 2) `--timeout` 없는 기본 `open` 은 엔진 기본 25초가 앱 기본 30초보다 먼저 걸려 영어 오류로 끝나고 nav_timeout·committed·stopped·지금 주소가 없으며 이동도 멈추지 않는다. 기본 값에서도 앱의 한도가 먼저 걸리게 한다(값과 까닭을 보고, 60초 넘게 멈춘 명령 없음).
함께 고칠 nice 둘:
3. `Engine.killDaemon` 은 pid 파일 프로세스의 명령줄이 `/agent-browser/` 를 담기만 하면 SIGKILL 한다. pid 가 다시 쓰이면 경로에 my-agent-browser 가 든 다른 프로세스(앱·셸·시험)를 죽일 수 있다(주인 컴퓨터 안전). 엔진 실행 파일 경로(engineBinary())와 그 탭 세션 이름이 둘 다 맞을 때만 끝낸다. 맞지 않으면 끝내지 않고 표지 파일만 치운다. 시험 하나.
4. `--timeout` 소수(0.5)가 앱 예상 밖 오류를 낸다: 정수로 올리고 1 보다 작으면 쓰는 법 오류. 시험 하나.

## 처음 읽을 것
`CLAUDE.md`, `docs/plan/M8.md` 의 M8-1 줄, `git show c291fed`, `.rail/check/M8-1.json`, 재현 시험, `.claude/rules/engine.md`·`human-turn.md`·`strict.md`, 아래 `workers-owner-safety.md`.

## 조건
- 엄격 탭 감지·키보드 입력 줄(tabs 의 passwordInfo·#pierceCount·#axFocusIsPassword·markStrict, commands 의 입력 거절·strict 분류)은 주인 답까지 손대지 않는다.
- 시험은 로컬 흉내 사이트·로컬 서버로만. 시험 단언을 약하게 하거나 글자 모양을 바꿔 비켜 가지 않는다. 잠긴 시험·검증기(checks/)는 고치지 않는다. 재현 시험이 고침과 안 맞으면 멈추고 보고.
- 다섯 점검: 앞으로 올리지 않기·앱 창만 찍기, 개인 정보 없음, 비밀 출력 없음, 운영체제 창 없음·HOME 유지·흉내 키체인, 원격 푸시 없음.

## 고쳐도 되는 파일
src/main/commands.mjs, src/main/tabs.mjs(보류 줄 밖), src/main/engine.mjs, src/cli/mab.mjs(--timeout 읽기만), src/cli/skill.mjs(8192바이트 한도), 새 시험 tests/m8-1-fix-*.test.mjs, tests/m8-1-nav-timeout.test.mjs(이번 마일스톤에 생긴 시험).

## 완료 기준
`node --test '.rail/check/M8-1/*.test.mjs'` 통과, 고친 뒤 재현을 `tests/m8-1-fix-*.test.mjs` 새 파일로 복사해 검사 명령이 돌게 함(같은 것을 보는 시험이 이미 있으면 복사하지 않음), 전체 `node --test` 통과(건너뜀 수), `node checks/T-06.mjs` 종료 0, 시험 모드 앱에서 `node scripts/run-tasks.mjs --only T19s --runs 3` → 3/3. 재현 `.rail/check/M7-15/*`·`M7-12/*`·`M7-7/m*` 그대로 통과. 커밋 한 번(`fix(M8-1): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 사진은 창 번호로 앱 창만. 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron(~/.mab-demo, 다른 세션의 npm start 앱)은 건드리지 않는다.

## 보고 (worker_done)
must·nice 마다 고친 방식 한 줄, 기본 한도 값과 까닭, 재현·전체 node --test·T-06·T19s 숫자, 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수.

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).
