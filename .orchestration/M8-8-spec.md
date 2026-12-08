# M8-8 마지막 리뷰 must 7건 고침

## 무엇
M8 마지막 리뷰(Codex, `.rail/review/M8-6.json`)의 꼭 고칠 것 7건과 덤 nice 14. 재현 시험은 고치지 않는 작업자가 써서 잠갔다(`.rail/check/M8-6/*.test.mjs`, 결과 `.rail/check/M8-6.json` — 지금 8개 모두 실패, 리더 직접 확인). 이 재현이 통과로 바뀌는 것이 완료다. 조정자 판정(2026-12-09)으로 7건 모두 이 줄에서 고친다.

## 고칠 것 (리뷰 must 순서, 재현 파일)
1. 넘긴(handoff) 탭에서 요소를 기다리던 click 이 넘긴 뒤 실행됨 — `handoff-wait`. M8-3 요소 기다림(quietGuard)이 기다리는 동안과 요소가 보인 뒤 엔진 직전에 사람 차례를 다시 본다(handoff 를 포함한 모든 사람 차례 — 명령이 온 뒤 새로 생긴 차례면 `human_turn`). 넘긴 뒤 엔진 click 0회.
2. 탐침 중 세대 경쟁 — `probe-gen-race`. **조정자가 정한 한 가지 방향**: 다시 보기(changedAfterGen) 탐침 전에 세대를 떠 두고, 탐침 뒤 세대가 다르면 다시 보지 말고 곧바로 `doc_changed` 로 닫는다(엔진 입력 0회, 다시 보기 고리를 만들지 않는다). M8-2 이동 기다림 뒤 다시 보기와 엔진 직전 한 번 더 보기에도 같은 규칙.
3. 동시 명령이 이동 시작 커밋 수를 덮음 — `nav-committed`. 이동 시작 기록(navStarts)을 요청마다 따로 두어(탭 하나에 하나를 덮어쓰지 않게) committed 가 새 문서 확정과 맞게.
4. 같은 길이로 바뀌는 화면을 조용하다고 오판 — `same-length-change`. 화면 모양 숫자(요소 수·글자 수)만이 아니라 바뀜 자체를 잡는다(예: 격리된 세계에서 글자 해시, 또는 DOM·스타일 바뀜 신호). 쪽에 오래 남는 스크립트를 심지 않는다. 값·글자를 내보내지 않는다(숫자 하나만).
5. text= click 이 이동 한도 감시에서 빠짐 — `text-click-limit`. text= 를 find 로 바꾼 뒤에도 이동을 일으킬 수 있는 동작이면 이동 한도 감시(runWithNavLimit, NAV_MAYBE)를 탄다. `mab js` 길(src/cli/script.mjs)도 같게.
6. eval --timeout 60000 이 엔진의 다른 오류(Resource temporarily unavailable)로 끝나 쪽 코드를 안 끊음 — `eval-60s`. 엔진 오류의 꼴에 기대지 말고, 쪽 코드 명령이 앱 한도에 닿았거나 엔진이 어떤 실패로든 돌아왔는데 그 탭 쪽 코드가 아직 돌고 있으면(혹은 확인할 수 없으면) 끊고(terminateScript, 필요하면 killDaemon) `eval_timeout`·`late:true` 로. 곧바로 다음 `eval 1+1` 이 2. 엔진 내부 응답 한도와 앱 한도의 앞뒤를 정리해 60초 넘는 명령이 없게.
7. wait --url --timeout 61000 이 61초 — `wait-url-61s`. 앱이 직접 보는 wait --url 의 한도를 60초 안으로 자르거나 쓰는 법으로 거절.
덤(nice 14). `eval … --timeout 1500.5` — `eval-fraction-timeout`. 소켓·`mab js`·CLI 모두에서 정수로 올림하거나 쓰는 법 오류.

## 처음 읽을 것
`CLAUDE.md`, `docs/plan/M8.md`(머리 문단과 M8-8 줄), `.rail/review/M8-6.json`, `.rail/check/M8-6.json` 과 재현 시험, `src/main/commands.mjs` 의 M8-1~M8-5 길(runWithNavLimit·navStarts·waitNavigation·changedAfterGen·quietGuard·eval 끊기·runWithLeaveWatch·wait --url), `src/main/tabs.mjs` 의 elementProbe·terminateScript, `src/main/engine.mjs`, `src/cli/script.mjs`, `.claude/rules/engine.md`·`human-turn.md`·`strict.md`, 아래 `workers-owner-safety.md`.

## 조건
- 엄격 탭 감지·키보드 입력 줄(tabs 의 passwordInfo·#pierceCount·#axFocusIsPassword·markStrict, commands 의 입력 거절·strict 분류, strict.mjs)은 고치지 않는다. 부르기만 한다. 고쳐야 하면 멈추고 보고.
- 시험 단언을 약하게 하거나 글자 모양을 바꿔 비켜 가지 않는다. 잠긴 시험·`.rail/check/`·checks/ 는 고치지 않는다. 잠긴 시험과 뜻이 부딪히면 멈추고 보고. 시험은 로컬 흉내 사이트·로컬 서버로만.
- 재현을 `tests/m8-8-*.test.mjs` 로 옮겨 늘 돌게 한다(오래 걸리는 ⑥·⑦ 은 따로 파일, 전체 `node --test` 시간이 크게 늘면 보고).

## 고쳐도 되는 파일
src/main/commands.mjs, src/main/tabs.mjs(보류 줄 밖), src/main/engine.mjs, src/cli/mab.mjs, src/cli/script.mjs, src/cli/skill.mjs, 새 시험 tests/m8-8-*.test.mjs.

## 완료 기준
`node --test '.rail/check/M8-6/*.test.mjs'` 8개 모두 통과, ① 은 실제 앱에서 넘긴 뒤 엔진 click 0회, 전체 `node --test` 통과(건너뜀 수), 시험 모드 앱(임시 MAB_HOME·따로 둔 MAB_ENGINE_SOCKET_DIR)에서 `node scripts/run-tasks.mjs --only T19s,T20s --runs 3` → 6/6, `node checks/T-06.mjs` 종료 0, 재현 `.rail/check/M8-5/*`·`M8-4/*`·`M8-3/*`·`M8-1/*`·`M7-15/*`·`M7-12/*`·`M7-7/m*` 그대로 통과. 커밋 한 번(`fix(M8-8): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron 은 건드리지 않는다.

## 보고 (worker_done)
must 마다 고친 방식 한 줄, 재현 8개 결과, 새 시험 이름, 전체 node --test 수와 걸린 시간, 재현 수, T-06, T19s·T20s 숫자, skill 바이트, 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수, 보류 줄에 닿아야 했던 곳(있으면).

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).


## 코드 지도 (레일이 붙임)
- `CLAUDE.md` 의 코드 지도를 먼저 읽는다. 지도와 다른 구조(새 폴더·모듈, 다른 자료 길)를 만들었거나, 잠긴 시험 때문에 옛 함수·옛 길을 지우지 못하고 남겼으면 worker_done 보고에 적는다.
- 같은 일을 하는 길이 둘 이상이면(규칙 파일 `.claude/rules` 에 적혀 있다) 둘 다 확인한다.


## 시험 (레일이 붙임)
- 시험을 쓰기 전에 묻는다. 약속(장면·완료 기준)을 그대로 지킨 변경인데도 이 시험이 깨질 수 있는가? 그렇다면 약속보다 많이 못박은 것이니 덜어 낸다.
- 정확한 값이나 형식까지 약속했다면 그대로 적는다. 다만 정답은 고칠 코드에서 베끼지 않고 기획서·손계산·상대가 준 예제에서 가져온다.
- 이번에 막으려는 잘못을 이미 있는 시험이 잡으면 더 쓰지 않고, 놓치는 경우만 새로 쓴다.
- 시험과 확인은 주인이 쓰는 컴퓨터 상태 — 키보드 포커스(창을 앞으로 올리기), 운영체제 대화창(키체인·권한·알림 허락), 주인 HOME 의 파일과 설정 — 를 바꾸지 않는다. 자료 자리는 임시 폴더(CLI·웹은 가짜 HOME 도 된다)로 넘기되, 데스크톱 앱은 HOME 을 바꿔 띄우지 않는다(키체인을 못 찾아 운영체제 창이 뜬 일이 있다). 사진을 찍으면 만드는 제품의 창이나 그 화면 영역만 찍는다.


## 끝내기 (레일이 붙임)
- 일을 마치면(실패여도) Orca 안내문에 적힌 `orca orchestration send --type worker_done ... --outcome succeeded|failed` 완료 보고를 한 번 보내고 차례를 끝낸다. 보내지 않으면 리더가 이 일을 닫지 못한다.
