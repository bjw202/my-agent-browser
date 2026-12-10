# my-agent-browser (`mab`) — 개발 메모

- 무엇: 에이전트가 명령줄 `mab` 로 조종하는 맥용 작은 Electron 브라우저. 엔진은 agent-browser 0.43.0, 탭 다리는 Orca(MIT)에서 잘라 옴
- 진행은 레일로 한다(`node .rail/bin/rail.mjs status`). 기획서 `docs/PLAN.md`, 지금 마일스톤 step 표 `docs/plan/`, 사용법 `docs/RAIL.md`. 기획서 내용을 여기에 옮겨 적지 않는다.
- 실행 `npm start` · 시험 `node --test` · 배포 없음(나 혼자 씀, 서명 미룸). 앱 띄우는 시험은 짧게, 끝나면 반드시 닫는다
- 가져온 코드는 `src/vendor/` 에만, 파일 머리에 출처 주석, 라이선스는 `THIRD_PARTY_NOTICES.md`. Orca 소스는 `~/orca/orca-src/v1.4.291/` 에서 읽기만 한다
- 조종 주소(CDP)는 토큰 붙은 127.0.0.1 주소를 환경 변수 `AGENT_BROWSER_CDP` 로만 넘긴다. 명령 인자·로그에 쓰지 않고 `--remote-debugging-port` 는 쓰지 않는다
- 주인 화면 보호는 `.claude/rules/workers-owner-safety.md` 그대로: 사진은 앱 창만, 앱은 `MAB_QUIET=1`·시험 모드로 포커스를 뺏지 않고 앞 앱 이름을 앞뒤로 적음, 운영체제 창을 띄우지 않음(HOME 안 바꿈, 임시 `MAB_HOME`·`MAB_TEST_MODE=1`, 모든 `mab` 호출도 그 자리로). 창이 뜨면 단추를 누르지 말고 내 pid 를 닫고 보고
- 비밀 키는 `.env` 에만 둔다. 커밋하지 않고, 값을 출력이나 다른 파일에 남기지 않는다.
- 되돌리기 어려운 일(하기 전에 사람에게 묻는다): 원격 푸시, 웹 양식 제출·로그인, 주인의 Chrome 프로필이나 쿠키 건드리기
- 이 파일은 모든 세션에 통째로 들어가니 늘 읽힐 것만 짧게(한도 `.rail/config.json` `sizeKB`). 특정 파일을 만질 때만 필요한 규칙은 `.claude/rules/<이름>.md`(머리말 `paths:` glob)에. `@` 가져오기는 쓰지 않는다.

## 코드 지도
- `src/main/` 앱: 창·탭 줄·사람 차례 띠(main, tabbar.*), 탭·다리·대화 상자·풀림·엄격 표지(tabs·tab-preload), 소켓(server), 요청·거절·가림·한도(commands), 칸 잇기·화면 안 자르기·엔진 직전 확인(frames), 엄격 분류표(strict), 엔진·데몬(engine), 내려받기·작업 공간·되찾기·로그인 유지(downloads·spaces·login-keep), 맥 자리(paths) — `.claude/rules/`
- `src/vendor/orca/` Orca 다리 11파일(토큰 127.0.0.1 웹소켓 ↔ 탭 디버거) — `.claude/rules/bridge.md`
- `src/cli/` `mab`, `mab js`(script, 상주 실행 `--keep` 은 꺼짐), `mab skill`(skill, 8KB 이하) — rules/spaces-resident
- `scripts/` 과제(`run-tasks`+`tasks`)·ego 비교(`compare`)·긴 일 감싸개(`s14-run`, 이번 판 꺼짐: 셈 순수 함수만)·흉내 사이트(`intranet-sim/`, 가짜 계정은 `accounts.json` 에만)·비밀 훑기
- 흐름: `mab --tab t2 click …` → `mab.sock` → commands(분류표·가림) → frames(rawRun 확인) → engine(환경 변수로 다리 주소) → 탭 다리 → 페이지
- 약속: 다리는 127.0.0.1+64자 토큰, 없으면 404, Origin 403, 다리 주소는 엔진 인자·mab 답에 없다 (tests/bridge, cli, run-guard)
- 약속: 소켓 폴더 0700·소켓 0600, 앱 꺼짐 종료 코드 3, 탭 없는 탭 명령은 종료 코드 2 한 줄(D-03), 탭 닫기·앱 끄기 뒤 데몬 0, 엔진 화면 송출 끔 (tests/cli, need-tab, stray-daemon, tasks-leak)
- 약속: 엔진 batch 막음, 대화 상자 뜬 탭은 곧바로 거절, text=·loc= 는 바꾼 뒤 검사, mab js 도 같은 검사, 사람 탭은 adopt 전에 닫지 않음 (tests/v2-guard, m2-4-dialog-review, m2-text-selector, space, skill)
- 약속(D-10): 비밀번호 칸 값은 어떤 출력에도 없고, AI 의 비밀번호 칸 입력은 엔진 전 거절, 쿠키·저장소 전체 지우기 막음 (tests/secret-mask, m4-2-key-alias, m4-4-review, clear-guard, m7-1-mask)
- 약속(D-11): 사람이 한 로그인은 safeStorage 암호화로 앱 자리 0700/0600 에만, 쿠키 이름·값은 출력에 없음, `login forget` 은 열린 탭 안 건드림, 끄기 신호 두 번에도 정리 (tests/login-keep, login-forget, m5-1-sigterm-twice, m5-4-review, checks/T-04.mjs)
- 약속(D-12·D-13): 동작 뒤 보이는 비밀번호 칸이 새로 생기거나 401·기본 인증이면 `loggedOut` 과 사람 차례, 그 탭은 읽기만(그 밖은 엔진 전 `human_turn`), 손으로 넘긴 차례만 takeover (tests/logout-detect, human-turn, basic-auth-turn, m7-5-handoff, long-run, checks/T-05.mjs)
- 약속(D-18): 로그인한 탭(`strict`)에서는 mab 통로로 비밀번호·쿠키·저장소 값·토큰이 나가지 않는다: 분류표 밖 명령은 엔진 전 `strict_tab`, 출력은 관문 하나. 셸·파일 직접·mab js 스크립트 자신에 맞선 막음은 약속 밖 (tests/m7-8-strict-tab, m7-9-closed-shadow, m7-13-review)
- 약속(D-14): 60초 넘게 멈춘 명령 없음(`nav_timeout`·`navigating`·`eval_timeout`·`leave_blocked`·`command_timeout`) (tests/m8-*, checks/T-06.mjs)
- 약속(D-15·D-16·D-19): 칸 글·머리말·안내 줄·`loc=`·후보도 관문으로 가린 뒤 자르고, 칸이 바뀐 ref·여러 개 걸린 선택자는 아무것도 안 누름, 사람 차례·대화 상자·값 넣는 대상 칸은 엔진 직전 rawRun 한 자리(넣기는 탭 독점)에서 다시 봄 (tests/m9-*, m10-*, checks/T-07.mjs)
- 약속(S13): 실패는 한 줄+`[code]`·바른 꼴, 명령 중 파일 고르기는 가로챔, 로그인한 탭은 `--index`·`--clip`·pick·prompt 글 거절, prompt 글도 한 자리 (tests/m11-*)
- 약속(S14·D-17): 사이트 안내는 앱 자리에만·관문 지나서, 로그인한 탭은 `--label` 거절(엔진 직전 다시 봄), 상주 실행·긴 일 감싸개는 `feature_off` (tests/m12-*, .rail/check/M12-audit4b)
- 새 층은 운영체제를 모르게. 맥 가정은 paths.mjs·engine.mjs 엔진 패키지 이름에만. 결정은 docs/PLAN.md

## 이 레포에서 배운 규칙
마일스톤을 닫을 때 레일이 제안하고 사람이 승인한 규칙만 한 줄씩 더한다.
