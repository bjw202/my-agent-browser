# my-agent-browser (`mab`) — 개발 메모

- 무엇: 에이전트가 명령줄 `mab` 로 조종하는 맥용 작은 Electron 브라우저. 엔진은 agent-browser 0.43.0, 탭 다리는 Orca(MIT)에서 잘라 옴
- 진행은 레일로 한다(`node .rail/bin/rail.mjs status`). 기획서 `docs/PLAN.md`, 지금 마일스톤 step 표 `docs/plan/`, 사용법 `docs/RAIL.md`. 기획서 내용을 여기에 옮겨 적지 않는다.
- 실행 `npm start` · 시험 `node --test` · 배포 없음(나 혼자 씀, 서명 미룸). 앱을 띄우는 시험은 주인 화면에 창이 뜨니 짧게 하고 끝나면 반드시 닫는다
- 가져온 코드는 `src/vendor/` 에만, 파일 머리에 출처 주석, 라이선스는 `THIRD_PARTY_NOTICES.md`. Orca 소스는 `~/orca/orca-src/v1.4.291/` 에서 읽기만 한다
- 조종 주소(CDP)는 토큰 붙은 127.0.0.1 주소를 환경 변수 `AGENT_BROWSER_CDP` 로만 넘긴다. 명령 인자·로그에 쓰지 않고 `--remote-debugging-port` 는 쓰지 않는다
- 사진(리허설·확인·시험)은 앱 창만 찍는다. 화면 전체 찍기 금지(주인 화면이 공개 레포에 샌 적 있음). 창만 못 찍으면 글 출력으로 대신한다
- 시험·확인·리허설은 주인 키보드 포커스를 뺏지 않는다: 앱은 `MAB_QUIET=1` 또는 시험 모드로(창 앞으로·독 튕기기·알림 끔), 사진은 창 번호로만, 앞 앱 이름이 앞뒤로 같음을 적는다
- 비밀 키는 `.env` 에만 둔다. 커밋하지 않고, 값을 출력이나 다른 파일에 남기지 않는다.
- 되돌리기 어려운 일(하기 전에 사람에게 묻는다): 원격 푸시, 웹 양식 제출·로그인, 주인의 Chrome 프로필이나 쿠키 건드리기
- 이 파일은 모든 세션에 통째로 들어가므로 늘 읽힐 것(무엇·코드 지도·꼭 지킬 몇 줄)만 짧게 둔다(한도 `.rail/config.json` 의 `sizeKB`, 넘으면 닫기가 막힌다). 특정 파일을 만질 때만 필요한 규칙은 `.claude/rules/<이름>.md` 에 머리말 `paths:`(glob 목록)로 두거나 그 폴더의 `CLAUDE.md` 에 둔다(그 파일을 읽고 쓸 때만 읽힌다). `@` 가져오기는 시작 때 다 읽히므로 쓰지 않는다.

## 코드 지도
- `src/main/` 앱: 창·탭 줄(main, tabbar.*), 탭마다 WebContentsView+다리+대화 상자·새 창·비밀번호 칸 신호(tabs), 소켓 서버(server), 요청 나누기·거절·가림·영수증(commands), 엔진 부르기·데몬 정리(engine), 내려받기(downloads), 작업 공간(spaces), 로그인 유지(login-keep), 맥 전용 자리(paths) — `.claude/rules/engine.md`, `.claude/rules/app.md`
- `src/vendor/orca/` Orca 에서 잘라 온 다리 11파일(토큰 127.0.0.1 웹소켓 ↔ 탭 디버거) — `.claude/rules/bridge.md`
- `src/cli/mab.mjs`, `bin/mab.mjs` 명령줄: 소켓에 JSON 한 줄. `mab js` 실행기(script.mjs, 걸음마다 소켓 요청, `--timeout-ms`), 에이전트 안내 `mab skill`(skill.mjs, 8KB 이하) — `.claude/rules/engine.md`
- `scripts/` 과제 실행기(`run-tasks.mjs`+`tasks.mjs`, T1~T12a), 섞임 시험(`mix-test.mjs`), ego-lite 비교(`compare.mjs`), 사내 흉내 사이트(`intranet-sim/`, 127.0.0.1 로그인·업무 두 출처, 가짜 계정은 `accounts.json` 에만), 시험 도우미(`helper.mjs`, 사람 몫 — 앱이 `MAB_TEST_MODE=1` 일 때만)
- 흐름: 에이전트 `mab --tab t2 click …` → `~/Library/Application Support/my-agent-browser/mab.sock` → commands → engine(agent-browser, 환경 변수로 다리 주소) → 탭 다리 → 페이지
- 약속: 다리는 127.0.0.1+64자 토큰, 없으면 404, Origin 403, 다리 주소는 엔진 인자·mab 답에 없다 (tests/bridge.test.mjs, tests/cli.test.mjs, tests/run-guard.test.mjs)
- 약속: 소켓 폴더 0700·소켓 0600, 앱 꺼짐 종료 코드 3, 탭을 적지 않은 탭 명령은 종료 코드 2 한 줄(D-03) (tests/cli.test.mjs, tests/need-tab.test.mjs)
- 약속: 탭 닫기·앱 끄기 뒤 이 앱 데몬 0, 엔진의 토큰 없는 화면 송출은 끈다 (tests/stray-daemon.test.mjs, tests/tasks-leak.test.mjs, 송출은 시험 없음)
- 약속: 엔진 batch 막음, 대화 상자 뜬 탭은 곧바로 거절·풀기는 앱이 탭 디버거로, text= 는 find text 로 바꾼 뒤 검사, mab js 걸음도 같은 검사 (tests/v2-guard.test.mjs, tests/m2-4-dialog-review.test.mjs, tests/m2-text-selector.test.mjs)
- 약속: 사람 탭은 adopt 전에는 닫지 않음 · mab skill 8KB 이하 (tests/space.test.mjs, tests/skill.test.mjs)
- 약속(D-10): 비밀번호 칸 값은 어떤 답·영수증·오류·탭 목록·mab js 반환에도 안 나오고, AI 의 비밀번호 칸 입력은 한 줄 명령·mab js 둘 다 엔진에 닿기 전 거절, 도우미 길은 시험 모드에서만 (tests/secret-mask.test.mjs, tests/m4-2-key-alias.test.mjs, tests/m4-4-review.test.mjs)
- 약속(D-11): 사람이 한 로그인(만료 없는 세션 쿠키)은 safeStorage 로 암호화해 앱 자리 0700/0600 에만, 못 쓰면 안 남기고 한 줄, 쿠키 이름·값은 어떤 출력에도 없음, `mab login forget` 은 열린 탭 로그인을 건드리지 않음, 끄기 신호를 두 번 받아도 정리 끝까지 (tests/login-keep.test.mjs, tests/login-forget.test.mjs, tests/m5-1-sigterm-twice.test.mjs, tests/m5-4-review.test.mjs, 검증기 checks/T-04.mjs)
- 약속: 모든 탭의 로그인을 지우는 명령(쿠키·저장소 전체 지우기)은 막는다, 엔진 옵션을 끼워도 같은 판정 (tests/clear-guard.test.mjs, tests/m4-4-review.test.mjs)
- 새 층(mab js·영수증·작업 공간·skill·가림·로그인 유지)은 운영체제를 모르게 둔다. 맥 가정은 paths.mjs 와 engine.mjs 엔진 패키지 이름에만(기획서 "Windows로 옮길 때 바꿀 곳")
- 결정: D-01 엔진, D-02 다리, D-03 섞임 막기, D-04 잘라 오기, D-05~D-09 2판, D-10 비밀번호, D-11 로그인 유지(docs/PLAN.md)

## 이 레포에서 배운 규칙
마일스톤을 닫을 때 레일이 제안하고 사람이 승인한 규칙만 한 줄씩 더한다.
