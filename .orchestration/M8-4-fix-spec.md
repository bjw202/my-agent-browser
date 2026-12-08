# M8-4-fix eval 긴 한도에서 엔진 상한이 먼저 끝나 쪽 코드를 안 끊음

## 무엇
M8-4(쪽 코드 안전 시간, 커밋 c2e0010) 확인에서 꼭 고칠 것 1건(`.rail/check/M8-4.json`): `eval '<끝없는 고리>' --timeout 60000` 처럼 31~60초를 주면 앱이 `--timeout` 을 떼어 가서 엔진 명령 시간 상한(engine.mjs commandTimeout, 기본 30초)이 먼저 `timedOut` 으로 끝난다. 그러면 앱이 쪽 코드를 끊지 않아(답은 nav_timeout 꼴 "30초 안에 끝나지 않았습니다") 고리가 계속 돌고 탭이 영구 먹통이 된다. 완료 기준("끝나지 않는 eval 이 정한 시간 뒤 표시와 함께 실패, 곧바로 다음 eval 1+1 이 2") 위반. 재현: `.rail/check/M8-4/eval-engine-cap.test.mjs`(잠금, 지금 실패).

## 고칠 방향
- 앱이 떼어 간 한도에 맞춰 엔진 명령 시간 상한도 늘린다(앱 한도보다 길게, 60초를 크게 넘지 않게). 엔진 부르기에 상한을 넘기는 길이 필요하면 engine.mjs 에 둔다.
- 그래도 엔진이 먼저 시간 초과로 끝나는 경우(쪽 코드 명령)에도 앱이 쪽 코드를 끊고(terminateScript), 필요하면 데몬을 끝내고, `eval_timeout`·`late:true` 같은 꼴로 답한다 — 어떤 길로 끝나든 고리가 남지 않게.
- nice 1 도 함께: `eval … --timeout=500` 처럼 `=` 꼴도 같은 옵션으로 알아본다(엔진에 코드 글자로 넘어가 SyntaxError 가 나지 않게).
- nice 2 도 함께: `wait --fn` 기본 한도 30초가 엔진 상한 30초와 겹친다 — 앱 한도가 늘 먼저 오게.

## 처음 읽을 것
`CLAUDE.md`, `docs/plan/M8.md`(M8-4 줄), `.rail/check/M8-4.json`, 재현 시험, `src/main/commands.mjs` 의 M8-4 길, `src/main/engine.mjs`(commandTimeout), `.claude/rules/engine.md`·`strict.md`, 아래 `workers-owner-safety.md`.

## 조건
- 엄격 탭 감지·키보드 입력 줄(tabs 의 passwordInfo·#pierceCount·#axFocusIsPassword·markStrict, commands 의 입력 거절·strict 분류, strict.mjs)은 고치지 않는다. 부르기만 한다.
- `--timeout` 을 떼어 가는 처리가 쪽 코드 거절(isScriptCommand)·로그인한 탭 분류 판정을 비켜 가지 않게(판정은 지금처럼 떼기 전 인자로).
- 시험 단언을 약하게 하거나 글자 모양을 바꿔 비켜 가지 않는다. 잠긴 시험·`.rail/check/`·checks/ 는 고치지 않는다. 시험은 로컬 서버·흉내 사이트로만.

## 고쳐도 되는 파일
src/main/commands.mjs, src/main/engine.mjs, src/main/tabs.mjs(보류 줄 밖), 새 시험 tests/m8-4-fix-*.test.mjs.

## 완료 기준
`node --test '.rail/check/M8-4/*.test.mjs'` 통과, 재현을 `tests/m8-4-fix-engine-cap.test.mjs` 로 옮김, `=` 꼴·wait --fn 겹침 작은 시험, 전체 `node --test` 통과(건너뜀 수), `node checks/T-06.mjs` 종료 0, 시험 모드 앱에서 `node scripts/run-tasks.mjs --only T19s,T20s --runs 3` → 6/6, 재현 `.rail/check/M8-3/*`·`M8-1/*`·`M7-15/*`·`M7-12/*`·`M7-7/m*` 그대로 통과. 커밋 한 번(`fix(M8-4): ...`), 원격 푸시 없음.

## 하지 말 것
HOME 을 바꾸지 않는다. 앱은 `MAB_TEST_MODE=1`·`MAB_QUIET=1`·임시 MAB_HOME·짧은 /tmp 아래 MAB_ENGINE_SOCKET_DIR 로만 띄우고 띄우기 전에 그 환경을 글로 단언한다. 운영체제 창이 뜨면 단추를 누르지 말고 곧바로 내 pid 를 닫고 보고. 내가 띄운 pid 로만 끈다(pkill·killall 금지). 앞 앱 이름을 시작 전·중·뒤 적는다. 주인 앱 자리·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron 은 건드리지 않는다.

## 보고 (worker_done)
고친 방식 한 줄씩(must·nice 1·nice 2), 재현 결과, 새 시험 이름, 전체 node --test·재현 수, T-06, T19s·T20s 숫자, 커밋 해시, 앞 앱 이름, 남은 앱·데몬 수, 보류 줄에 닿아야 했던 곳(있으면).

## 주인 화면 보호와 마지막 리뷰 (`.claude/rules/workers-owner-safety.md` 그대로)

- 사진은 앱 창만 찍는다(`screencapture -l <창 번호> -o`, 앱·엔진의 탭 사진, 또는 창 영역만 자르기). 화면 전체 찍기(창 지정 없는 `screencapture`, 전체 화면 단축키)는 금지다. 주인의 다른 창·대화·메뉴 막대가 사진에 들어가 공개 레포에 샌 적이 있다(2026-12-08). 창이 가려져 창만 못 찍으면 사진 대신 글 출력으로 남긴다.
- 시험·확인·리허설로 앱을 띄울 때 주인의 키보드 포커스를 뺏지 않는다: 앱은 조용한 모드(`MAB_QUIET=1` 또는 시험 모드)로 띄워 창을 앞으로 올리지 않고(창 앞으로·독 튕기기·알림 끔), 시작 전·중·후 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 적어 바뀌지 않았음을 남긴다(주인 요청 2026-12-08). 실제 사용에서 사람 차례에 창을 앞으로 올리는 기능은 그대로다.
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다. HOME 을 바꿔 앱을 띄우지 않는다(키체인을 못 찾아 "기본값으로 재설정" 창이 뜬 일이 있다, 2026-12-08). "주인 기본 자리" 같은 흉내는 경로를 정하는 함수만 바꾸거나 한쪽으로만 엄해지는 표지(`MAB_TEST_AS_OWNER_HOME=1`)로 한다. 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로 띄운다 — 표지가 있고 앱 자리가 기본 자리가 아닐 때만 main 이 흉내 키체인(`use-mock-keychain`)을 켜고, 기본 앱 자리(주인의 진짜 앱)면 표지가 있어도 진짜 키체인이므로 시험을 기본 앱 자리로 돌리지 않는다. 그런 창이 뜨면 단추를 누르지 말고 곧바로 내가 띄운 pid 를 닫고 보고한다.
- 마지막 리뷰에 늘 더한다(조정자 지시 2026-12-08, M7-7 부터): ① 이번 step 표의 약속만이 아니라 주인과의 큰 약속이 어떤 길로든 깨지는지 묻는다 — AI 는 비밀번호·쿠키·토큰을 보지도 넣지도 못한다, 로그인은 사람만 한다, 시험은 주인 화면(포커스·운영체제 창)을 건드리지 않는다, 공개될 파일에 개인 정보가 없다. ② 앞 리뷰·확인의 must 를 고친 방식이 충분한지 다시 본다(예: M4 의 "실행 뒤 되돌림"이 감사에서 부족했던 일). ③ 시험이 쉽게 통과하게 짜였는지 본다(건너뜀을 성공으로 셈, 가짜 탭만 씀, 문자열만 봄, 셈 변수가 실제 길에서 안 올라감). ④ 모델은 Codex `--model gpt-6.2-sol --effort medium`(`orca orchestration worker-start` 로 직접, 주인 결정 2026-12-08), 리뷰가 15분 안에 끝나면 범위를 다 봤는지 보고에 적게 한다.
- 리뷰·확인의 must 는 고칠 작업자가 아닌 작업자가 먼저 지금 실패하는 재현 시험으로 쓰고 커밋해 잠근 뒤, 그 시험이 통과로 바뀌는 것을 고침의 완료 기준으로 삼는다(M7-7 부터).
- 시험이 걸리면 글자 모양을 바꿔(쪼개기·이어 붙이기·인코딩) 비켜 가지 않는다. 시험의 뜻과 코드가 부딪히면 멈추고 리더에게 보고한다(조정자 지시 2026-12-08, M7-8 에서 bridge 시험의 금지 글자를 쪼개 넘긴 일 뒤).
