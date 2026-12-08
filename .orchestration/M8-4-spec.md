# M8-4 페이지 코드 안전 시간 (G22, 장면 S10)

## 무엇
에이전트가 `mab --tab t2 eval "<코드>"` 로 쪽 안 코드를 돌렸는데 끝나지 않으면(끝없는 고리 `while(true){}`, 영영 안 풀리는 약속 `new Promise(()=>{})`), 지금은 엔진 시간 상한까지 멈추고, 고리 꼴은 쪽의 스크립트 줄이 막혀 다음 `eval 1+1` 도 안 된다. 기획서 S10·차이표 G22: 정한 시간 뒤 끊고 "늦게 일어날 수 있음" 표시와 함께 실패 답, 곧바로 다음 `eval 1+1` 이 2. 로그인한 탭(strict)·비밀번호 칸 있는 쪽·사람 차례의 eval 거절은 지금 그대로.

## 처음 읽을 것
`CLAUDE.md`, `docs/PLAN.md` 의 S10 줄, `docs/ego-study/gap.md` 의 G22 줄, `docs/plan/M8.md`(머리 문단과 M8-4 줄), `src/main/commands.mjs` 의 eval 길(isScriptCommand, SECRET_SCRIPT_MSG, eval 앞뒤 비밀번호 칸 견주기 — "M4-4 리뷰 must 2" 주석 자리, runWithNavLimit·quietGuard 와 엔진 부르는 자리), `src/main/engine.mjs`(commandTimeout, killDaemon), `.claude/rules/engine.md`·`strict.md`·`human-turn.md`·`app.md`, 아래 `workers-owner-safety.md`.

## 할 일
1. 안전 시간: eval(와 `wait --fn` 처럼 쪽 코드를 돌리는 명령 중 정한 것)에 기본 안전 시간을 둔다(값과 까닭을 보고, 제안 10초. 에이전트가 `--timeout` 을 주면 그 값을 따르되 60초를 넘게 멈추는 명령은 없게).
2. 넘기면 앱이 그 탭 쪽 코드를 끊는다 — 막힌 고리는 탭 디버거의 실행 끊기(`Runtime.terminateExecution` 같은 것)로 풀고, 엔진 명령이 그 탭 데몬 줄을 붙들면 M8-1 의 길(killDaemon)을 쓴다. 실패 답 `{ok:false, code:<하나, 예: eval_timeout>, error:<한 줄>, late:true}` — 한 줄 예: "쪽 코드가 10초 안에 끝나지 않아 끊었습니다. 이미 건 타이머·요청은 늦게 일어날 수 있습니다." 곧바로 다음 `eval 1+1` 이 2(1초 안).
3. 비밀번호 칸 보호(D-10, M4-4 리뷰 must 2) 차례: 끊은 뒤에도 eval 앞뒤 비밀번호 칸 값 견주기와 되돌리기가 그대로 돈다(막힌 고리를 먼저 풀어야 견주기 탐침이 돈다). 견주기가 못 돌면 지금처럼 거절 쪽으로 닫는다. 보류 줄(아래)은 부르기만 한다.
4. 차례: 엔진 전 거절(로그인한 탭·비밀번호 칸 쪽·사람 차례의 eval 거절 `SECRET_SCRIPT_MSG`, 대화 상자, batch), M8-2 이동 중 기다림이 먼저. `mab js` 걸음의 eval 도 같은 길.
5. 끊은 뒤 그 탭의 다리·탭·다음 명령이 살아 있어야 한다. 쪽이 다시 그려지지 않으면(막힌 쪽) 다음 명령이 어떻게 되는지 보고.
6. 흉내 사이트(`scripts/intranet-sim/server.mjs` 느린 쪽 자리)에 필요하면 eval 시험용 쪽(예: 비밀번호 칸 있는 쪽은 이미 있으니 쓰지 않아도 됨)을 더한다.
7. 과제: `T20s`(흉내 사이트)에 이 몫을 더한다 — 끝없는 고리 eval 이 정한 시간 + 1초 안에 표시와 함께 실패, 안 풀리는 약속도 같은 꼴, 곧바로 `eval 1+1` 이 2. `T20`(the-internet 판, 돌리지 않음)에도 같은 몫(읽기·eval 만, 제출 없음).
8. `src/cli/skill.mjs` 에 한 줄(지금 바이트를 재고 한도 8192 를 넘기지 않게, M8-5 몫으로 50바이트 넘게 남긴다).
9. 시험 `tests/m8-4-*.test.mjs`: (가) 가짜 탭·엔진으로 끝나지 않는 eval → 안전 시간 + 0.5초 안 그 코드와 late 표시, 끊기 함수 불림. (나) 곧바로 다음 eval 이 엔진으로 가 성공. (다) 끊긴 eval 이 비밀번호 칸 값을 바꿔 두었으면 되돌리고 `secret_input`(엔진 입력 0회는 아님 — eval 자체는 갔으므로 값이 앞 값으로 돌아왔음을 단언). (라) 로그인한 탭·사람 차례 eval 거절이 먼저(엔진 0회). (마) 시험 모드 앱과 흉내 사이트로 `while(true){}` 를 실제로 끊고 다음 `eval 1+1` 이 2 인 시험 하나(짧게, 끝나면 닫기).

## 조건
- 엄격 탭 감지·키보드 입력 줄(tabs 의 passwordInfo·#pierceCount·#axFocusIsPassword·markStrict, commands 의 입력 거절·strict 분류, strict.mjs)은 주인 답까지 고치지 않는다. 부르기만 한다. 고쳐야 하면 멈추고 보고.
- 시험은 로컬 흉내 사이트·로컬 서버로만(인터넷 사이트는 돌리지 않음). 시험 단언을 약하게 하거나 글자 모양을 바꿔 비켜 가지 않는다. 잠긴 시험·`.rail/check/`·checks/ 는 고치지 않는다. 잠긴 시험과 뜻이 부딪히면 멈추고 보고.

## 고쳐도 되는 파일
src/main/commands.mjs, src/main/tabs.mjs(위 보류 줄 밖: 쪽 스크립트 끊기 자리), src/main/engine.mjs, scripts/intranet-sim/server.mjs(느린 쪽 자리만), scripts/tasks.mjs, src/cli/skill.mjs, 새 시험 tests/m8-4-*.test.mjs.

## 완료 기준
시험 모드 앱(임시 MAB_HOME·따로 둔 MAB_ENGINE_SOCKET_DIR)에서 `node scripts/run-tasks.mjs --only T19s,T20s --runs 3` → 6/6(eval 끊김 답 밀리초, 다음 eval 밀리초 적기), `node checks/T-06.mjs` 종료 0, 전체 `node --test` 통과(건너뜀 수), 재현 `.rail/check/M8-3/*`·`M8-1/*`·`M7-15/*`·`M7-12/*`·`M7-7/m*` 그대로 통과. 커밋 한 번(`feat(M8-4): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 사진은 창 번호로 앱 창만. 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron 은 건드리지 않는다.

## 보고 (worker_done)
정한 안전 시간과 까닭, 대상 명령, 끊는 길(디버거·데몬), 비밀번호 칸 견주기 차례, 앱에서 잰 숫자, 과제 이름, checks/T-06 결과, T19s·T20s 3회 숫자, 전체 node --test·재현 수, skill 바이트, 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수, 보류 줄에 닿아야 했던 곳(있으면).

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).
