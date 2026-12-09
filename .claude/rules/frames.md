---
paths:
  - "src/main/frames.mjs"
  - "src/main/commands.mjs"
  - "src/vendor/orca/cdp-debugger-channel.mjs"
  - "tests/m9-*"
---
# 칸(프레임) 잇기 규칙 (M9, D-15·D-19)

- `snapshot`(옵션 `-s`·`--delta` 없음)은 칸마다 엔진 스냅숏을 떠 `- frame "이름" (출처) [ref=eN]:` 머리 줄 아래 들여 이어 붙인다. 칸이 없는 쪽은 엔진 답 그대로(이음 일을 하지 않음). 이은 글은 응답 관문을 빠짐없이 지난다 — 모든 명령 공통 두 겹 거름은 받아들였고, 칸이 관문 호출을 더하지 않는다. 시험: tests/m9-2-*, .rail/check/M9-6/must2-gate-once.test.mjs
- 칸 안 ref 는 앱이 칸 사슬과 칸 요소의 엔진 ref(수명 표지)를 기억했다가 들어가 누르고 나온다. 칸 구성이 바뀌거나(이름 맞바꿈·순서·갈아 끼움) 쪽이 다시 불렸으면 아무것도 누르지 않고 한국어 한 줄 "snapshot 다시". 이름·src 는 머리 줄 글에만 쓴다. 시험: tests/m9-2-fix-*, m9-6-frame-identity, m9-7-stale-ref
- 칸만 보기: 엄격이 아닌 탭 `snapshot --frame @eN`(엔진엔 그 옵션이 없어 앱이 들어가 뜸), 엄격 탭은 분류표 그대로 거절하고 `frame @eN` → `snapshot`, 돌아오기 `frame main`. 시험: tests/m9-3-*
- 탭별 읽기·쓰기 자물쇠. 명령 하나 55초 마감(자물쇠 기다림 포함, 넘으면 `command_timeout`, 칸 안에 남지 않음). 시험: tests/m9-6-command-limit
- 엔진에 보내기 직전 한 자리(D-19): 모든 엔진 호출은 `rawRun` 을 지나고, 거기서 commands 가 넘긴 `gateFor`(사람 차례·대화 상자, 읽기 허용은 지금 판정)로 늘 다시 본다. 새 엔진 호출 길은 `rawRun` 을 거쳐야 한다(엔진을 직접 부르지 않는다). 칸에서 나오는 정리 `frame main` 만 확인 없이. 시험: tests/m9-8-*, .rail/check/M9-6/must5-*, .rail/check/M8-6/handoff-wait
- 다른 출처 칸은 다리가 `Target.setAutoAttach` 답보다 앞선 자식 세션 알림을 엔진의 다음 명령 뒤로 미뤄(연결 세대별 셈) 엔진에 잇는다. 쥔 알림 순서 둘은 아직 nice(`.rail/check/M9-1/hold-order.test.mjs` 첫째·둘째). 시험: tests/m9-1-*, m9-6-bridge-epoch
- 엄격 탭 감지 줄(tabs 의 passwordInfo·#pierceCount·markStrict, strict.mjs)은 이 모듈이 부르기만 한다. 다른 출처 칸이 있는 쪽은 탐침이 못 읽어 엄격이 된다(그대로).
