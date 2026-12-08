# M8-1 멈춘 이동 살리기 (G20, 장면 S10)

## 무엇
에이전트가 `mab --tab t2 open <느린 주소> --timeout 1000` 처럼 이동을 걸었는데 한도를 넘기면, 지금은 답이 한도보다 한참 늦게(가정 시험 때 3.4초) 오고, 탭이 어느 쪽에 있는지 답에 없다. 결정 D-14 A(조정자 판정, 주인 위임에 따름): 한도를 넘기면 앱이 그 탭의 이동을 멈추고(`webContents.stop()`, 제품 `tabs.stopLoading` 이 이미 쓰는 길) 실패 답에 `committed`(새 문서가 이미 섰나)·`stopped:true`·지금 주소를 싣는다. 지금 주소는 응답 관문(maskPolicy)을 거쳐 나간다(표·토큰 가림). 가정 시험 T-06(`docs/decisions/T-06-stop-trial.md`, 버린 코드 `.rail/trial/T-06/` 는 읽어도 됨): 멈춘 뒤 탭·다리 살아 있음, 머리 늦음은 앞 쪽 그대로(committed:false), 본문 늦음은 새 쪽(committed:true).

## 처음 읽을 것
`CLAUDE.md`, `docs/PLAN.md` 의 S10 과 D-14·T-06 줄, `docs/plan/M8.md`(머리 문단과 M8-1 줄), `checks/T-06.mjs`(완료 기준의 검증기, 고치지 않음), `.claude/rules/engine.md`·`human-turn.md`·`strict.md`·`app.md`, 아래 `workers-owner-safety.md`.

## 할 일
1. 이동을 일으키는 명령(`open`, 그리고 이동을 일으킬 수 있는 동작 — 엔진 `--timeout` 이나 앱 기본 한도를 넘긴 경우)에서 한도를 넘기면 앱이 그 탭 이동을 멈추고 실패 답(`ok:false`, 코드 하나, 예: `nav_timeout`)에 `committed`·`stopped`·지금 주소를 싣는다. 답은 한도 + 0.5초 안에 온다. 곧바로 다음 `get title` 이 1초 안에 성공한다. 기본 한도(에이전트가 `--timeout` 을 안 줬을 때)는 사내 느린 화면을 생각해 정하고 그 값과 까닭을 보고에 적는다(S10 "60초 넘게 멈춘 명령이 없다").
2. 흉내 사이트(`scripts/intranet-sim/server.mjs` 의 `routeExtraPages` 자리)에 로그인 없이 열리는 느린 쪽 둘: 머리 응답이 n 밀리초 늦는 쪽, 머리는 곧 오고 본문이 n 밀리초 동안 천천히 오는 쪽(경로 이름은 정해서 보고).
3. 과제 둘을 `scripts/tasks.mjs` 에: `T19s`(흉내 사이트 두 꼴, 개발 중 시험은 이것만 돌린다)와 `T19`(기획서 S10 그대로 httpbin `/delay/3` 을 1초 한도로 — 조정자: 장면 증거는 마지막 리뷰·리허설에서 잰다. 너는 짜기만 하고 돌리지 않는다. T19s 와 주소만 다르게 같은 판정). 판정: 1.5초 안 실패 답, `committed:false, stopped:true` 와 앞 쪽 주소(머리 늦음), 곧바로 다음 `get title` 1초 안 성공, 본문 늦음은 `committed:true`.
4. `src/cli/skill.mjs` 에 한 줄(지금 8160바이트, 한도 8192 — 넘으면 시험이 막는다. 다른 줄을 줄여 자리를 만들어도 되지만 뜻은 지킨다).
5. 시험 `tests/m8-1-*.test.mjs`: 답 필드, 지금 주소가 관문을 거침(주소에 합성 ticket 을 넣어 가려지는지), 사람 차례·대화 상자·로그인한 탭 거절이 멈춤보다 먼저인 차례(엔진 전 거절은 그대로).

## 조건
- 엄격 탭 감지·키보드 입력 줄(tabs 의 passwordInfo·#pierceCount·#axFocusIsPassword·markStrict, commands 의 입력 거절·strict 분류)은 주인 답까지 손대지 않는다. 분류표 strict.mjs 에 새 명령·옵션을 더해야 하면 고치지 말고 보고한다.
- 시험은 로컬 흉내 사이트·로컬 서버로만(httpbin·인터넷 사이트는 돌리지 않음). 시험 단언을 약하게 하거나 글자 모양을 바꿔 비켜 가지 않는다. 잠긴 시험·검증기(checks/)는 고치지 않는다.
- 다섯 점검: 앞으로 올리지 않기·앱 창만 찍기, 개인 정보 없음, 비밀 출력 없음, 운영체제 창 없음·HOME 유지·흉내 키체인, 원격 푸시 없음.

## 고쳐도 되는 파일
src/main/commands.mjs, src/main/tabs.mjs(위 보류 줄 밖), src/main/engine.mjs, scripts/intranet-sim/server.mjs, scripts/tasks.mjs, scripts/run-tasks.mjs, src/cli/skill.mjs, 새 시험 tests/m8-1-*.test.mjs.

## 완료 기준
`node checks/T-06.mjs` 종료 0, 시험 모드 앱(임시 MAB_HOME·따로 둔 MAB_ENGINE_SOCKET_DIR)에서 `node scripts/run-tasks.mjs --only T19s --runs 3` → 3/3(걸린 시간 적기), 전체 `node --test` 통과(건너뜀 수), 재현 `.rail/check/M7-15/*`·`M7-12/*`·`M7-7/m*` 그대로 통과. 커밋 한 번(`feat(M8-1): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 사진은 창 번호로 앱 창만. 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron(~/.mab-demo, 다른 세션의 npm start 앱)은 건드리지 않는다.

## 보고 (worker_done)
고친 방식, 정한 기본 한도와 까닭, 새 경로·과제 이름, checks/T-06 결과 줄, T19s 3회 숫자, 전체 node --test·재현 수, skill 바이트, 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수, 보류 줄에 닿아야 했던 곳(있으면).

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).
