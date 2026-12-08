# M8-5 나가기 전 확인 쪽에서 open 이 곧바로 실패하고 까닭을 알린다 (장면 S10, M2-4 리뷰 nice)

## 무엇
사내 입력 화면은 입력 중 떠나지 못하게 "나가기 전 확인"(beforeunload)을 건다. Electron 은 이 확인 창을 띄우지 않고 말없이 이동을 막아, 지금은 `open` 이 `Navigation failed: net::ERR_ABORTED` 한 줄로 끝나고 까닭·지금 주소·다음 할 일이 없다(`.rail/review/M2-4.json` 의 nice, 재현 글 그대로 있음). 기획서 S10 "답만 보고 다음 수를 안다": 이 쪽에서 `open`(그리고 `reload`·`back`·`forward`)이 곧바로 실패하고, 답에 까닭(나가기 전 확인이 걸려 쪽에 남았음)과 지금 주소를 싣는다. 쪽을 떠나게(입력을 버리게) 하지 않는다 — 사람이나 에이전트가 넣던 내용을 앱이 말없이 버리지 않는다.

## 처음 읽을 것
`CLAUDE.md`, `docs/PLAN.md` 의 S10 줄과 88줄(함께 옮김), `.rail/review/M2-4.json` 의 beforeunload nice, `docs/plan/M8.md`(머리 문단과 M8-5 줄), `src/main/commands.mjs` 의 M8-1·M8-2 길(runWithNavLimit·navCut·navJobs·waitNavigation — 이 실패가 nav_timeout·navigating 으로 잘못 나가지 않게), `src/main/tabs.mjs`(탭 만들기의 webContents 신호 자리), `.claude/rules/engine.md`·`human-turn.md`·`app.md`, 아래 `workers-owner-safety.md`.

## 할 일
1. tabs 가 그 탭의 `will-prevent-unload` 신호를 받아 적어 둔다(기본 동작 그대로 — 막힘 유지, preventDefault 로 떠나게 하지 않는다).
2. 이동 명령(`open`·`reload`·`back`·`forward`)이 그 신호로 막혔으면 실패 답 `{ok:false, code:<하나, 예: leave_blocked>, error:<한 줄>, url:<지금 주소>}` — 한 줄 예: "이 쪽이 나가기 전 확인을 걸어 이동하지 않고 쪽에 남았습니다(지금 주소 …). 입력을 저장·취소 단추로 끝내거나 사람에게 물어보세요." 답은 곧바로(1초 안) 온다. 지금 주소와 글은 응답 관문(gate/out)을 거친다.
3. 엔진 오류(ERR_ABORTED)만으로 가르지 말고 그 탭의 신호로 가른다(다른 까닭의 ERR_ABORTED — 내려받기·204 등 — 은 지금처럼).
4. 누르기류(click 등)로 일으킨 이동이 이 신호로 막힌 경우는 어떻게 보이는지 보고(영수증에 한 줄 붙일 수 있으면 붙이고, 아니면 보고만).
5. 탭 닫기(`mab tab close`)가 이 쪽에서 어떻게 되는지 보고(지금 동작을 바꾸지 않는다 — 데몬 정리 약속은 그대로).
6. `src/cli/skill.mjs` 에 한 줄(지금 8141바이트, 한도 8192 — 51바이트뿐이니 다른 줄을 줄여 자리를 만들고 뜻은 지킨다).
7. 흉내 사이트(`scripts/intranet-sim/server.mjs` 느린 쪽 자리)에 로그인 없는 나가기 전 확인 쪽 하나(예: `/slow/leave` — 입력 칸 하나, 칸에 글이 들어가거나 단추를 누르면 beforeunload 를 거는 쪽. 쪽이 사람 몸짓을 요구하면 단추 누르기로 맞춘다).
8. 시험 `tests/m8-5-*.test.mjs`: (가) 가짜 탭·엔진으로 막힘 신호가 있을 때 `open` → 곧바로 그 코드·지금 주소, 신호가 없는 ERR_ABORTED 는 지금 답 그대로. (나) 지금 주소에 합성 ticket 을 넣어 가려짐. (다) 시험 모드 앱과 흉내 사이트로 실제 쪽에서 `open` 다른 주소 → 1초 안 그 답, `get url` 은 옛 주소, 다음 명령 정상(짧게, 끝나면 닫기).

## 조건
- 엄격 탭 감지·키보드 입력 줄(tabs 의 passwordInfo·#pierceCount·#axFocusIsPassword·markStrict, commands 의 입력 거절·strict 분류, strict.mjs)은 고치지 않는다. 부르기만 한다. 고쳐야 하면 멈추고 보고.
- 시험은 로컬 흉내 사이트·로컬 서버로만(인터넷 사이트는 돌리지 않음). 시험 단언을 약하게 하거나 글자 모양을 바꿔 비켜 가지 않는다. 잠긴 시험·`.rail/check/`·checks/ 는 고치지 않는다. 잠긴 시험과 뜻이 부딪히면 멈추고 보고.

## 고쳐도 되는 파일
src/main/commands.mjs, src/main/tabs.mjs(위 보류 줄 밖), scripts/intranet-sim/server.mjs(느린 쪽 자리만), src/cli/skill.mjs, 새 시험 tests/m8-5-*.test.mjs.

## 완료 기준
흉내 사이트 나가기 전 확인 쪽에서 `open` 다른 주소 → 곧바로 실패 답(까닭과 지금 주소, 걸린 밀리초 적기), 60초 넘게 멈춘 명령 0, `node checks/T-06.mjs` 종료 0, 시험 모드 앱에서 `node scripts/run-tasks.mjs --only T19s,T20s --runs 3` → 6/6, 전체 `node --test` 통과(건너뜀 수), 재현 `.rail/check/M8-4/*`·`M8-3/*`·`M8-1/*`·`M7-15/*`·`M7-12/*`·`M7-7/m*` 그대로 통과. 커밋 한 번(`feat(M8-5): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 사진은 창 번호로 앱 창만. 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron 은 건드리지 않는다.

## 보고 (worker_done)
신호를 받는 자리와 가르는 법, 답 꼴, 누르기류·탭 닫기 동작, 새 경로, 앱에서 잰 숫자, checks/T-06 결과, T19s·T20s 3회, 전체 node --test·재현 수, skill 바이트, 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수, 보류 줄에 닿아야 했던 곳(있으면).

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).
