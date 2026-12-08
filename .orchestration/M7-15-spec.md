# M7-15 다시 감사 보강 고침 (엄격 탭 감지의 마지막 고침)

## 무엇
조정자 다시 감사 판정 `.rail/review/M7-reaudit.json` 의 must 3건과 nice 셋을 고친다. 다른 작업자가 먼저 쓴 재현 시험 `.rail/check/M7-15/*.test.mjs`(지금 20개 중 실패 14)가 통과로 바뀌는 것이 완료 기준이다. 재현 시험은 잠겨 있으니 고치지 않는다.

## 처음 읽을 것
- `CLAUDE.md`, `docs/plan/M7.md` 의 M7-15 줄, `docs/decisions/D-18-strict-login-tab.md`, `.rail/review/M7-reaudit.json`, `.rail/check/M7-15.json` 과 시험 네 파일, `.claude/rules/strict.md`·`engine.md`·`app.md`·`human-turn.md`, 아래에 붙인 `workers-owner-safety.md`

## 고칠 것
1. (must 1) 닫힌 shadow 안 비밀번호 칸에 초점이 있으면 초점 입력(`keyboard type`·`keyboard inserttext`·글자 `press` 등)을 엔진 전에 거절한다. 페이지 글로는 닫힌 shadow 의 초점을 못 보니 탭 디버거(예: DOM.getDocument pierce·DOMSnapshot·Accessibility 의 초점 노드)로 본다. 입력 대상(선택자)의 type 조회가 실패(예외·null·실패 답)하면 일반 칸이 아니라 거절로 닫는다(비밀번호 칸이 있는 탭에서). 확인은 입력 직전에. 평범한 일반 칸 입력은 그대로 된다.
2. (must 2) `scripts/run-tasks.mjs`·`scripts/long-run.mjs`·`scripts/mix-test.mjs` 는 첫 소켓 연결 전에 앱 자리가 임시 자리(기본 앱 자리 아님, `paths.mjs` 의 판정을 쓴다, `MAB_TEST_AS_OWNER_HOME=1` 이면 기본 자리로 본다)이고 `MAB_ENGINE_SOCKET_DIR` 이 따로 정해졌는지 확인하고, 아니면 아무 요청 없이 한 줄 까닭과 0 아닌 종료 코드로 멈춘다. 세 실행기가 한 함수를 함께 쓰게 한다. 이 확인 때문에 바뀌는 verify(`.rail/config.json` 의 T-03 명령)나 다른 시험·문서의 띄우는 법이 있으면 보고에 적는다(고치지 말고).
3. (must 3) 앱 기록 출구와 응답 출구의 가림을 한 함수(한 정책)로 맞춘다. 응답이 가리는 것을 기록도 가리게 하는 쪽이다. 가리는 범위(무엇을 비밀로 보나)는 넓히지 않는다.
4. (nice) `src/cli/skill.mjs` 의 로그인한 탭 안내 중 frame 거절 문구를 `src/main/strict.mjs` 의 실제 허용 표와 맞춘다(8192 바이트 한도). `scripts/long-run.mjs` 마지막 줄에 두 집계(기존 셈, 첫 엔진 명령까지 보는 셈)를 함께 적고 장면 합격에 쓰는 수치가 어느 것인지 밝힌다(기대값·판정 함수·성공 조건은 바꾸지 않는다). `tests/m7-1-mask.test.mjs` 178–179 줄 근처의 쪼갠 합성 문자열 옆 옛 주석만 지운다(단언·문자열은 그대로, 이 파일은 잠긴 시험이라 리더가 허락 표지를 줄 때만 — 커밋 전에 리더에게 그 줄만 말하고 리더가 한다).

## 조건 (조정자)
- 이것이 엄격 탭 감지의 마지막 고침이다. 고치다가 감지를 비켜 가는 다른 길을 찾으면 고치지 말고 보고에 적는다(설계 결정으로 올림).
- 시험 단언을 약하게 하거나 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 시험을 비켜 가지 않는다. 재현 시험이 고침과 안 맞으면(가짜 탭의 끼움 자리를 가정한 경우 등) 시험을 고치지 말고 멈추고 보고한다.
- 다섯 점검: 앞으로 올리지 않기·앱 창만 찍기, 개인 정보 없음, 비밀 출력 없음, 운영체제 창 없음·HOME 유지·흉내 키체인, 원격 푸시 없음.

## 고쳐도 되는 파일
src/main/tabs.mjs, src/main/commands.mjs, src/main/strict.mjs, src/main/main.mjs, src/main/paths.mjs(판정 함수를 내보내는 것만), scripts/run-tasks.mjs, scripts/long-run.mjs, scripts/mix-test.mjs, scripts/ 아래 새 도우미 파일 하나, src/cli/skill.mjs, 새 시험 tests/m7-15-*.test.mjs. 그 밖은 고치지 않는다.

## 완료 기준
- `node --test '.rail/check/M7-15/*.test.mjs'` 20/20, `node --test '.rail/check/M7-12/*.test.mjs' '.rail/check/M7-7/m*.test.mjs'` 그대로 통과, 전체 `node --test` 통과(건너뜀 수 적기).
- 시험 모드 앱(임시 MAB_HOME, 따로 둔 MAB_ENGINE_SOCKET_DIR)에서 `node scripts/run-tasks.mjs --only T12a,T13s,T21s` 성공(건너뜀 0)과 `node scripts/long-run.mjs --session-sec 5 --minutes 1` 마지막 줄.
- 커밋 한 번(메시지 `fix(M7-15): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 사진은 창 번호로 앱 창만. 남의 Electron(~/.mab-demo)과 주인 앱 자리·기본 엔진 소켓 폴더, 주인 Chrome 프로필은 건드리지 않는다. 인터넷 사이트 로그인 금지.

## 보고 (worker_done)
must·nice 마다 고친 방식 한 줄, 재현 20개·M7-12·M7-7·전체 node --test 수(통과·실패·건너뜀), run-tasks·long-run 결과, 바뀌어야 할 verify·문서, 찾은 다른 우회 길(있으면), 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수.

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).
