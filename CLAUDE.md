# my-agent-browser (`mab`) — 개발 메모

- 무엇: 에이전트가 명령줄 `mab` 로 조종하는 맥용 작은 Electron 브라우저. 엔진은 agent-browser 0.43.0, 탭 다리는 Orca(MIT)에서 잘라 옴
- 진행은 레일로 한다(`node .rail/bin/rail.mjs status`). 기획서 `docs/PLAN.md`, 지금 마일스톤 step 표 `docs/plan/`, 사용법 `docs/RAIL.md`. 기획서 내용을 여기에 옮겨 적지 않는다.
- 실행 `npm start` · 시험 `node --test` · 배포 없음(나 혼자 씀, 서명 미룸). 앱을 띄우는 시험은 주인 화면에 창이 뜨니 짧게 하고 끝나면 반드시 닫는다
- 가져온 코드는 `src/vendor/` 에만, 파일 머리에 출처 주석, 라이선스는 `THIRD_PARTY_NOTICES.md`. Orca 소스는 `~/orca/orca-src/v1.4.291/` 에서 읽기만 한다
- 조종 주소(CDP)는 토큰 붙은 127.0.0.1 주소를 환경 변수 `AGENT_BROWSER_CDP` 로만 넘긴다. 명령 인자·로그에 쓰지 않고 `--remote-debugging-port` 는 쓰지 않는다
- 사진(리허설·확인·시험)은 앱 창만 찍는다. 화면 전체 찍기 금지(주인 화면이 공개 레포에 샌 적 있음). 창만 못 찍으면 글 출력으로 대신한다
- 시험·확인·리허설은 주인 키보드 포커스를 뺏지 않는다: 앱은 `MAB_QUIET=1` 또는 시험 모드로(창 앞으로·독 튕기기·알림 끔), 사진은 창 번호로만, 앞 앱 이름이 앞뒤로 같음을 적는다
- 시험·확인·리허설은 운영체제 창(키체인·권한·알림 허락)을 띄우지 않는다: HOME 을 바꾸지 않고, 시험 앱은 임시 `MAB_HOME` 과 `MAB_TEST_MODE=1`·`MAB_QUIET=1` 로(그때만 흉내 키체인, 기본 앱 자리면 안 켬). 창이 뜨면 단추를 누르지 말고 내 pid 를 닫고 보고
- 비밀 키는 `.env` 에만 둔다. 커밋하지 않고, 값을 출력이나 다른 파일에 남기지 않는다.
- 되돌리기 어려운 일(하기 전에 사람에게 묻는다): 원격 푸시, 웹 양식 제출·로그인, 주인의 Chrome 프로필이나 쿠키 건드리기
- 이 파일은 모든 세션에 통째로 들어가니 늘 읽힐 것만 짧게(한도 `.rail/config.json` 의 `sizeKB`, 넘으면 닫기가 막힘). 특정 파일을 만질 때만 필요한 규칙은 `.claude/rules/<이름>.md`(머리말 `paths:` glob)에. `@` 가져오기는 쓰지 않는다.

## 코드 지도
- `src/main/` 앱: 창·탭 줄·사람 차례 띠(main, tabbar.*), 탭·다리·대화 상자·비밀번호 칸·풀림·엄격 표지·이동 멈춤(tabs), 소켓(server), 요청 나누기·거절·가림·영수증·사람 차례·이동 한도(commands, `createAppHandler`), 칸 잇기·ref 기억(frames), 엄격 분류표(strict), 엔진·데몬(engine), 내려받기(downloads), 작업 공간(spaces), 로그인 유지(login-keep), 맥 자리(paths) — `.claude/rules/engine.md`, `app.md`, `human-turn.md`, `strict.md`
- `src/vendor/orca/` Orca 다리 11파일(토큰 127.0.0.1 웹소켓 ↔ 탭 디버거) — `.claude/rules/bridge.md`
- `src/cli/` 명령줄 `mab`(소켓에 JSON 한 줄), `mab js`(script.mjs), 에이전트 안내 `mab skill`(skill.mjs, 8KB 이하)
- `scripts/` 과제(`run-tasks`+`tasks`), 섞임(`mix-test`), ego 비교(`compare`), 긴 시험(`long-run`), 사내 흉내 사이트(`intranet-sim/`, 가짜 계정은 `accounts.json` 에만), 도우미(`helper`, 시험 모드만), 비밀 훑기(`secret-scan`)
- 흐름: 에이전트 `mab --tab t2 click …` → 앱 자리(paths)의 `mab.sock` → commands(분류표·가림) → engine(agent-browser, 환경 변수로 다리 주소) → 탭 다리 → 페이지
- 약속: 다리는 127.0.0.1+64자 토큰, 없으면 404, Origin 403, 다리 주소는 엔진 인자·mab 답에 없다 (tests/bridge, cli, run-guard)
- 약속: 소켓 폴더 0700·소켓 0600, 앱 꺼짐 종료 코드 3, 탭 없는 탭 명령은 종료 코드 2 한 줄(D-03), 탭 닫기·앱 끄기 뒤 데몬 0, 엔진 화면 송출 끔 (tests/cli, need-tab, stray-daemon, tasks-leak)
- 약속: 엔진 batch 막음, 대화 상자 뜬 탭은 곧바로 거절·풀기는 앱이, text= 는 find text 로 바꾼 뒤 검사, mab js 걸음도 같은 검사, 사람 탭은 adopt 전에 닫지 않음 (tests/v2-guard, m2-4-dialog-review, m2-text-selector, space, skill)
- 약속(D-10): 비밀번호 칸 값은 어떤 답·영수증·오류·탭 목록·mab js 반환에도 없고, AI 의 비밀번호 칸 입력은 엔진 전 거절, 쿠키·저장소 전체 지우기 막음 (tests/secret-mask, m4-2-key-alias, m4-4-review, clear-guard, m7-1-mask)
- 약속(D-11): 사람이 한 로그인은 safeStorage 암호화로 앱 자리 0700/0600 에만, 쿠키 이름·값은 출력에 없음, `login forget` 은 열린 탭 안 건드림, 끄기 신호 두 번에도 정리 끝까지 (tests/login-keep, login-forget, m5-1-sigterm-twice, m5-4-review, checks/T-04.mjs)
- 약속(D-12·D-13): 동작 뒤 보이는 비밀번호 칸이 새로 생기거나 401·기본 인증이면 `loggedOut` 과 사람 차례, 그 탭은 읽기만(그 밖은 엔진 전 `human_turn`), 손으로 넘긴 차례만 `takeover`, 시험·조용한 모드는 창을 안 올림 (tests/logout-detect, human-turn, basic-auth-turn, m7-5-handoff, long-run, checks/T-05.mjs)
- 약속(D-18): 로그인한 탭(`strict`)에서는 mab 통로로 비밀번호·쿠키·저장소 값·토큰이 나가지 않는다: 분류표 밖 명령은 엔진 전 `strict_tab`, 출력은 관문 하나로 가림. 셸·파일 직접 쓰기는 약속 밖 (tests/m7-8-strict-tab, m7-9-closed-shadow, m7-13-review)
- 약속(D-14): 60초 넘게 멈춘 명령 없음: 이동은 한도에 멈추고 `nav_timeout`(committed·stopped·지금 주소), 이동 중 탭은 `navigating`, 없는 요소는 조용 2초·바쁨 25초, eval 은 끊고 `eval_timeout`, 나가기 전 확인은 `leave_blocked` (tests/m8-*, checks/T-06.mjs)
- 새 층은 운영체제를 모르게 둔다. 맥 가정은 paths.mjs 와 engine.mjs 엔진 패키지 이름에만. 결정은 docs/PLAN.md

## 이 레포에서 배운 규칙
마일스톤을 닫을 때 레일이 제안하고 사람이 승인한 규칙만 한 줄씩 더한다.
