# M10-1 M9 레일 감사 보강 고침

## 처음 읽을 것
- `CLAUDE.md`(코드 지도), `docs/plan/M10.md` 머리 문단과 M10-1 줄(할 일·고쳐도 되는 파일·완료 기준), 감사 기록 `.rail/review/M9-audit.json`, 잠긴 재현 `.rail/check/M10-1/*.test.mjs` 와 `.rail/check/M10-1.json`.
- 기획서 `docs/PLAN.md` 의 S11·D-14·D-15·D-18·D-19 줄, `docs/decisions/D-19-human-turn-gate.md`, `docs/decisions/D-18-strict-login-tab.md`, 규칙 `.claude/rules/frames.md`·`human-turn.md`·`strict.md`·`engine.md`.

## 할 일 (표 M10-1 줄 그대로)
1. (#1) 칸 안 옛 ref 는 확실히 같은 요소일 때만 누른다. 같은 이름 요소의 순서가 바뀌는 등 확실하지 않으면 아무것도 누르지 않고 M9-7 과 같은 한국어 한 줄(snapshot 다시)로 거절한다.
2. (#2) 55초 명령 마감을 자물쇠를 짧게 기다리거나 안 기다린 길을 포함한 모든 실행 길에 똑같이 건다. 이미 지났으면 엔진에 보내지 않고 `command_timeout`, 남았으면 엔진 한도는 남은 시간 안.
3. (#3) 이은 스냅숏이 어떤 끝맺음(대화 상자·사람 차례 거절·오류·마감)으로 끝나도 엔진이 `frame main` 으로 돌아온다.
4. (#4) 엔진에 보내기 직전 한 자리(frames.mjs 의 `rawRun` 과 commands 가 넘기는 `gateFor`)에서 사람 차례·대화 상자에 더해 엄격 분류(D-18 분류표 판정)와 문서 세대도 다시 본다. D-19 가를 넓히는 것이므로 자리마다 따로 더하지 않는다. 엄격 감지 함수(tabs 의 passwordInfo·#pierceCount·markStrict)와 분류표 strict.mjs 는 손대지 않는다(부르기만).
5. (nice 둘째) `.rail/check/M9-5/late-password.test.mjs` 의 find 입력 두 건(164~175줄 둘레)에 거절 단언을 더한다. 이 파일은 단언을 **더하는 것만** 허락받았다(조정자 2026-12-09) — 다른 줄은 바꾸지 않는다. 시험 잠금 훅이 막으면 멈추고 리더에게 알린다.

## 완료 기준
- 잠긴 재현 `node --test .rail/check/M10-1/must1-same-frame-reorder.test.mjs .rail/check/M10-1/must2-deadline-all-paths.test.mjs .rail/check/M10-1/must3-stitch-return-main.test.mjs .rail/check/M10-1/must4-recheck-after-lock.test.mjs` 13/13(지금 7 실패), 실제 앱 긴 시험 `node --test .rail/check/M10-1/must2-real-wait-61s.test.mjs` 통과(60초 안 `command_timeout`).
- `.rail/check/M9-5/late-password.test.mjs` 가 더한 단언과 함께 통과.
- 재현 `.rail/check/M9-6/*`·`.rail/check/M9-2/*`·`.rail/check/M8-6/*`·`.rail/check/M7-15-open/m4-oopif-focus.test.mjs`(10/10) 그대로 통과(`.rail/check/M9-1/hold-order.test.mjs` 첫째·둘째는 원래 실패 — 결과만 적음).
- 전체 `node --test` 통과(지금 528).
- 시험 모드 앱(아래 꼴)에서 verify: `node checks/T-04.mjs`·`T-05.mjs`·`T-06.mjs`·`T-07.mjs` 종료 0, `node scripts/run-tasks.mjs --runs 1 --only T6-T11` 마지막 줄.
- 새 시험이 필요하면 `tests/m10-1-*.test.mjs` 에(잠긴 재현을 되풀이하지 말고 놓치는 경우만).

## 고쳐도 되는 파일
src/main/frames.mjs, src/main/commands.mjs, src/main/tabs.mjs(보류 줄 밖 — passwordInfo·#pierceCount·markStrict 는 그대로), src/main/engine.mjs(실행 한도 넘기기 자리만), tests/m10-1-*.test.mjs, .rail/check/M9-5/late-password.test.mjs(find 입력 두 건의 거절 단언 더하기만). 그 밖은 고치지 않는다. 잠긴 시험이 걸리면 글자 모양을 바꿔 비켜 가지 말고 멈춰 리더에게.

## 시험 앱 띄우는 꼴
임시 폴더 둘을 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래, 예 `mktemp -d /tmp/m101.XXXX`)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron . > $MAB_HOME/app.log 2>&1 &` (pid 적기, 앱 기록 "준비됨"·"키체인: 흉내" 확인). 끝나면 그 pid 만 SIGTERM 으로 끄고 임시 폴더를 지운다. pkill·killall 금지. 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 시작 전·중·뒤에 적는다.

## 하지 말 것
원격 푸시. 주인 앱 자리(`~/Library/Application Support/my-agent-browser`)·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron(~/.mab-demo, 다른 세션 npm start 앱) 건드리기. HOME 바꾸기. 인터넷 사이트 로그인·양식 제출. 운영체제 창이 뜨면 단추를 누르지 말고 내 pid 를 닫고 보고. 사진은 찍지 않는다.

## 보고 (worker_done)
고친 방식 한 문단(must 마다), 커밋 해시, 위 완료 기준의 숫자(재현 13/13·긴 시험 시간·late-password·다른 재현·전체 node --test 수·T-04~T-07 종료 코드·T-03 마지막 줄), 앞 앱 이름, 남은 앱·데몬 수, 지도와 다른 구조를 만들었으면 그것.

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
