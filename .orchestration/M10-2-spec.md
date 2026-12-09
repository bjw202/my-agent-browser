# M10-2 과제 T14·T15·T16·T22 와 M9 끝 바이트 기준 재기

## 처음 읽을 것
- `CLAUDE.md`(코드 지도), `docs/plan/M10.md` 머리 문단과 M10-2 줄, 기획서 `docs/PLAN.md` 의 S12 장면과 S4 장면(`docs/scenes/S4.md`), D-16 줄.
- 과제 정의 `docs/ego-study/twin-tasks.md`(T14·T15·T16 줄과 "지표와 세는 법"), ego 의 모양 `docs/ego-study/behavior.md` B1·B2(모양만 참고, ego 코드는 옮기지 않음).
- 지금 과제 길 둘: `scripts/tasks.mjs`+`scripts/run-tasks.mjs`(엔진 단독·mab 양쪽 같은 순서, T1~T21 일부) 와 `scripts/compare.mjs`+`scripts/compare/<도구>/Tn.js`(mab 와 ego-lite 를 같은 과제로, 지금 T1~T11). 흉내 사이트 `scripts/intranet-sim/server.mjs`. 규칙 `.claude/rules/engine.md`·`human-turn.md`.

## 할 일 (표 M10-2 줄 그대로)
1. `scripts/tasks.mjs` 에 T14·T15·T16·T22 를 더한다(T1~T21 은 그대로). 과제 스크립트는 에이전트처럼 스냅숏을 읽어 고를 것을 찾는다(바이트가 S12 의 잣대이므로 eval 지름길로 답만 뽑지 않는다 — 판정은 따로 읽은 값과 견줌).
   - T14 books.toscrape.com: "Poetry" 분류 → 목록에서 "Olio" → 상세 쪽 표에서 UPC·가격(세금 전)·재고. 판정은 같은 쪽을 따로 읽어 견줌.
   - T15 the-internet `/tables`: 표 2 에서 성이 Conway 인 줄의 Due(`$50.00`), Due 머리를 눌러 정렬한 뒤 첫 줄의 성(판정기가 표 값을 따로 정렬해 견줌).
   - T16 the-internet `/challenging_dom`: Lorem 칸이 "Iuvaret4" 인 줄의 "edit" 링크를 누름 → 주소가 `#edit` 로 끝남, 버튼 id 를 선택자로 쓰지 않음(스크립트 검사).
   - T22 긴 사내 목록(흉내 사이트에 새 쪽, 예 `/m10/list?n=200`: 200행 표, 행마다 번호·이름·값): 화면 밖 180번째 행의 값 찾기. 지금(M9 끝)은 쪽 전체가 나오므로 스냅숏 한 번에 찾음 — 그 바이트를 기준으로 남김. M10-3 뒤에는 안내 줄을 보고 `--full` 이나 스크롤로 찾는 길이 된다(과제 스크립트는 안내 줄이 있으면 따르고 없으면 그대로 찾게 써 둔다).
2. `scripts/compare.mjs` 가 T14~T16 을 알게 하고(`TASKS`·`CHECK`), `scripts/compare/mab/T14.js`~`T16.js` 와 `scripts/compare/ego/T14.js`~`T16.js` 를 같은 순서·같은 판정으로 쓴다(지금 T1~T11 꼴 그대로).
3. 시험 모드 앱에서 `node scripts/run-tasks.mjs --only T14,T15,T16,T22 --runs 3` → 12/12 와 과제마다 바이트·호출 수, `node scripts/compare.mjs --runs 3 --only T14,T15,T16` 의 mab·ego 숫자를 `docs/scenes/S12-baseline.md` 에 "M9 끝 기준(커밋 해시, 날짜)" 으로 적는다(성공 수·호출 수·바이트·시간 가운데 값, 가장 오래 걸린 호출). 인터넷이 안 되면 그 과제는 실패로 적고 까닭을 쓴다(성공으로 세지 않음).
4. `tests/m10-2-*.test.mjs`: 새 과제의 판정 함수(정답 견주기)와 T22 쪽(200행, 180번째 행 값)이 맞는지, compare 가 T14~T16 을 아는지. 공개 사이트를 부르지 않는 시험으로(`node --test` 전체가 인터넷에 기대지 않게).

## ego 비교 조건 (조정자 2026-12-09)
ego 는 주인의 평소 ego 프로필과 로그인을 쓰지 않는 새 작업 공간에서만 쓴다. 주인 쪽 탭·기록·쿠키를 읽거나 지우지 않는다. 공개 연습 사이트에서도 입력·제출을 하지 않는다(T14~T16 은 읽기·누르기만). 끝나면 작업 공간을 닫는다(`finish({ keep: [] })`). ego 를 돌리기 전·도중·뒤 앞 앱 이름이 바뀌면 곧바로 멈추고 리더에게 알린다. ego 를 쓰기 전에 ego-browser 스킬을 읽는다.

## 완료 기준
- `node scripts/run-tasks.mjs --only T14,T15,T16,T22 --runs 3` → 12/12(시험 모드 앱).
- `docs/scenes/S12-baseline.md` 에 M9 끝 기준 숫자(run-tasks 과제마다 바이트·호출, compare 의 mab·ego 표와 합계 줄).
- 전체 `node --test` 통과(지금 535).

## 고쳐도 되는 파일
scripts/tasks.mjs(더하기만, T1~T21 그대로), scripts/run-tasks.mjs(새 과제 이름을 알게 하는 줄만, 필요하면), scripts/compare.mjs, scripts/compare/mab/T14.js~T16.js, scripts/compare/ego/T14.js~T16.js(새 파일), scripts/intranet-sim/server.mjs(긴 목록 쪽 자리만), tests/m10-2-*.test.mjs, docs/scenes/S12-baseline.md. 제품 코드(src/)는 고치지 않는다.

## 시험 앱 띄우는 꼴
임시 폴더 둘을 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron . > $MAB_HOME/app.log 2>&1 &` (pid 적기, "준비됨"·"키체인: 흉내" 확인). 과제·비교는 같은 환경 변수로. 끝나면 그 pid 만 SIGTERM 으로 끄고 임시 폴더를 지운다. 내가 띄운 엔진 데몬만 pid 로 닫는다. pkill·killall 금지. 앞 앱 이름을 시작 전·중·뒤에 적는다.

## 하지 말 것
원격 푸시. 주인 앱 자리(`~/Library/Application Support/my-agent-browser`)·기본 엔진 소켓 폴더(`/tmp/mab-ab-<uid>`)·주인 Chrome 프로필·남의 Electron 건드리기. HOME 바꾸기. 인터넷 사이트 로그인·양식 제출. 운영체제 창이 뜨면 단추를 누르지 말고 내 pid 를 닫고 보고. 사진은 찍지 않는다.

## 보고 (worker_done)
더한 과제와 판정 방식, 기준 숫자(과제마다), ego 쪽 숫자, 커밋 해시, 전체 node --test 수, 앞 앱 이름(ego 앞뒤 포함), 남은 앱·데몬·ego 작업 공간 수.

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
