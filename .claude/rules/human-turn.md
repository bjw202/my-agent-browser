---
paths:
  - "src/main/tabs.mjs"
  - "src/main/commands.mjs"
  - "src/main/frames.mjs"
  - "src/main/main.mjs"
  - "src/main/tabbar.*"
  - "src/main/tabbar-preload.cjs"
  - "scripts/helper.mjs"
  - "scripts/long-run.mjs"
  - "scripts/tasks.mjs"
  - "scripts/intranet-sim/**"
  - "checks/T-05*.mjs"
---
# 풀림 알아채기와 사람 차례 규칙 (M6, D-12·D-13 — 상세 docs/decisions/D-12-logout-detect.md, D-13-human-turn.md)

- 셈: commands 의 `LOGIN_WATCH`(= ACTIONS, hover·scroll·focus 포함) 동작 앞뒤로 `tabs.loginBegin`·`tabs.loginCheck` 가 모든 프레임의 보이는 비밀번호 칸을 센다. 동작 뒤 0.5초 동안 50ms 마다 + 적재·이동 신호마다(T-05 A+B), 적재가 끝나 조용하면 일찍 멈춤. 늘 때만 풀림. 숨은 칸(0×0, display·visibility, 불투명도 0 조상 포함, 부모 쪽에서 숨긴 iframe)은 세지 않는다. 까닭 하나: basicAuth > 401 > newPasswordField. 시험: tests/logout-detect.test.mjs, tests/m6-7-review.test.mjs, 검증기 checks/T-05.mjs
- 풀림·사람 차례 함수는 탭 관리 쪽의 "있으면 쓰는" 함수다(`loginBegin`·`loginCheck`·`humanTurnOf`·`basicAuthOf`·`countOf`·`captureOf`). 가짜 탭으로 도는 잠긴 시험(secret-mask, m4-2-key-alias, m4-4-review, clear-guard)은 이 함수가 없어도 그대로 통과해야 한다.
- 늦은 풀림: 이동이 있으면 늦은 훑기가 사람 차례를 연다. 같은 문서에 칸이 늦게 생기면 탭의 `judged`(마지막 판정 뒤 셈)보다 다음 동작 앞 셈이 커서 엔진 전 `human_turn`. 다 했음·이동·적재에서 기준을 새로 잡는다.
- 사람 차례 탭: 읽기(snapshot, get, screenshot, tab list)는 가림을 거쳐 되고 나머지는 엔진 전 `human_turn`. 거절 순서는 `secret_input` 먼저. 시험 도우미 표지 요청(`helper: true`)은 시험 모드에서만 지나간다.
- 기본 인증: `login` 신호의 콜백을 잡아 둔다(취소 안 함). 그동안 엔진은 그 탭에 붙지 못하므로 읽기(get url·title·text·count, snapshot, screenshot)는 앱이 곧바로 답하고, 엔진 명령 도중 오면 `runUntilDialog` 가 기다리지 않고 `loggedOut: basicAuth` 로 돌아온다. 글자는 탭 줄 칸 → `login` 응답으로만, 저장·기록·답에 없음. 크로미움은 넣은 인증을 그 실행 동안 기억한다. 시험: tests/basic-auth-turn.test.mjs, tests/m6-4-read-basic-auth.test.mjs
- 창 앞으로·알림은 main 이 주입하는 함수. `MAB_QUIET=1` 또는 `MAB_TEST_MODE=1` 이면 창을 show:false 로 만들고 showInactive, 앞으로·독 튕기기·알림을 하지 않는다(주인 키보드 포커스). Electron 알림은 맥 개발판에서 실패 → 앱 기록 한 줄과 독 튕기기.
- `wait-human`: 기본 30분, 타이머 한도(2^31-1ms) 안으로 자름. 풀리면 `{waited:true, before, now}`(before 는 튕기기 전 주소).
- 흉내 사이트(`scripts/intranet-sim/server.mjs`): 풀림 꼴 redirect·frame·alert·same200(`--expire-mode`, 표준 입력 `expire`·`mode 꼴`), 기본 인증 `/basic/`. 긴 시험 `scripts/long-run.mjs` 셈은 순수 함수(countRun·finalLine·missingModes), alert 꼴은 대화 상자 닫은 답에서 알아채면 알아챔(docs/plan/M6.md "셈의 뜻"). 시험: tests/long-run.test.mjs
- 넘긴(handoff) 탭(M8-8): 요소를 기다리던 동작은 기다리는 동안과 엔진 직전에 사람 차례를 다시 봐 `human_turn` 으로 멈춘다(넘긴 뒤 엔진 click 0회). 시험: tests/m8-8-handoff-wait.test.mjs, .rail/check/M8-6/handoff-wait.test.mjs
- 3판 M9(D-19): 기다린 뒤(자물쇠·요소·칸 옮기기) 사람 차례·대화 상자 확인은 엔진에 보내기 직전 한 자리(`frames.mjs` 의 `rawRun` + commands 의 `gateFor`)에서 한다. 자리마다 따로 더하지 않는다. 시험: tests/m9-8-*, .rail/check/M8-6/handoff-wait.test.mjs
