---
paths:
  - "src/main/strict.mjs"
  - "src/main/commands.mjs"
  - "src/main/tabs.mjs"
  - "src/main/login-keep.mjs"
  - "src/cli/script.mjs"
  - "src/cli/skill.mjs"
  - "tests/m7-*.test.mjs"
---
# 로그인한 탭 엄격 모드 규칙 (D-18)

결정·한계·다시 볼 조건은 `docs/decisions/D-18-strict-login-tab.md`. 여기는 코드를 만질 때 지킬 것만.

- 로그인한 탭 정의 넷(닫힐 때까지 고정, `tabs.strictOf`/`markStrict`): 비밀번호 칸이 있었던 적(닫힌 shadow 는 DOMSnapshot 으로 셈), 로그인 꼴 사람 차례, 로그인 사이트(앱 자리 호스트 목록 0600, `setLoginSites`), 탐침 실패. 탐침이 실패하면 엄격으로 본다(느슨하게 넘기지 않음).
- 분류표 `strict.mjs`(명령·하위 명령·옵션)에 없는 것은 기본 거절. 엔진에 새 명령·옵션이 생기거나 mab 에 명령을 더하면 표에 넣고 시험(tests/m7-8-strict-tab)을 같이 고친다. `connect` 줄(`--remote-debugging-port` 포함)은 한 덩어리 그대로 둔다(tests/bridge 가 봄).
- 거절은 엔진 전, 코드 `strict_tab`. 차례는 옛 거절이 먼저: secret_input → human_turn → secret_script → secret_unreadable → strict_tab. 모든 탭에서 거절: state·HAR 내보내기, 엔진 auth·자격 증명, `wait <선택자> --state`.
- 출력 가림은 관문 하나(commands 의 마지막 출력 길)로만. 새 출력 길을 따로 만들지 않는다. `mab js` 는 걸음마다 같은 관문을 지난다.
- 앱은 `createAppHandler`(realTabs: true)를 쓴다. 시험의 가짜 탭은 탐침 함수가 없을 때만 예외(D-18 문서의 "가짜 탭 예외").
- 읽는 사이 문서가 바뀌면(`docGenOf`) `doc_changed` 로 거절한다. 늦게 적재되는 프레임 쪽에서 날 수 있다.
- `mab login forget` 은 디스크 목록만 지우고 열린 탭 표지는 그대로.
- 주인 결정(2026-12-09): 이 울타리를 더 넓히지 않는다. 리뷰 미룸 목록은 `.rail/review/M7-12.json` 의 deferred.
- 3판 M9(D-15): 칸 글도 같은 응답 관문을 지난다(칸 잇기는 `frames.mjs`, `.claude/rules/frames.md`). 엄격 탭의 `snapshot --frame` 은 분류표대로 `strict_tab`, 칸만 보려면 `frame @eN` → `snapshot` → `frame main`. 시험: tests/m9-3-*, .rail/check/M9-6/must2-gate-once.test.mjs
