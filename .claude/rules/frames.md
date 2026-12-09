---
paths:
  - "src/main/frames.mjs"
  - "src/main/commands.mjs"
  - "src/main/tabs.mjs"
  - "src/vendor/orca/cdp-debugger-channel.mjs"
  - "tests/m9-*"
  - "tests/m10-*"
  - "tests/m11-*"
  - "src/main/tab-preload.cjs"
---
# 칸(프레임) 잇기·화면 안 자르기·엔진 직전 확인 규칙 (M9·M10, D-15·D-16·D-19)

결정·한계는 `docs/decisions/D-16-snapshot-scope.md`, `D-19-human-turn-gate.md`. 여기는 코드를 만질 때 지킬 것만.

- `snapshot`(옵션 `-s`·`--delta` 없음)은 칸마다 엔진 스냅숏을 떠 `- frame "이름" (출처) [ref=eN]:` 머리 줄 아래 들여 이어 붙인다. 이은 글은 응답 관문을 빠짐없이 지나고, 칸이 관문 호출을 더하지 않는다. 시험: tests/m9-2-*, .rail/check/M9-6/must2-gate-once.test.mjs
- 화면 안만(M10, D-16): 기본 스냅숏은 탭의 `viewInfoOf`(가로·세로, 기기 px ÷ CSS 비율, 칸은 frameId 로 찾음)로 화면 밖 줄을 `viewKeep` 이 빼고 `moreHint` 로 "더 있음" 한 줄, 남은 ref 만 `pruneRefs`. 칸 안도 그 칸의 보이는 영역으로 자른다. 칸이 없는 쪽도 자른다. 쪽 전체는 앱의 `snapshot --full`(엔진 `--full` 은 `--delta` 와 함께일 때만 엔진 뜻). 머리말(탭·작업 공간)은 기본 인증 기다림 답에도 붙는다. 시험: tests/m10-3-*, m10-7-1-*, m10-7-2-*, m10-7-7-*
- 자르기는 가림 뒤: 글을 자를 때는 `clipMark` 로 표만 하고 응답 관문이 가린 다음 `resolveClips` 가 자른다(가림 글자가 반쯤 잘려 새지 않게). 머리말·안내 줄·후보 글·`loc=` 도 같다. 시험: tests/m10-7-6-*
- `loc=`(M10): 쪽 전체에서 하나로 정해지는 줄에만, href·id·name·역할·이름으로 만든다. 칸 값·비밀번호 칸·`<input>` value·로그인 표 꼴 href 는 쓰지 않고, 로그인한 탭에서는 href 를 싣지 않는다. 칸을 고른 상태(`frame @eN`)의 `loc=` 는 거절. 시험: tests/m10-4-*, m10-7-5-*
- 여러 개 걸림(M10): CSS·`find role|text|label` 선택자가 둘 이상에 걸리면 commands 의 `multiGuard` 가 아무것도 하지 않고 후보(nth)를 보인다. 칸 안은 `tabs.frameCountOf` 로 세고, 셀 수 없으면 거절. 시험: tests/m10-5-*, m10-7-3-4-*
- 칸 안 ref 는 앱이 칸 사슬과 칸 요소의 엔진 ref(수명 표지)를 기억했다가 들어가 누르고 나온다. 칸 구성이 바뀌거나 쪽이 다시 불렸으면 아무것도 누르지 않고 "snapshot 다시". 시험: tests/m9-2-fix-*, m9-6-frame-identity, m9-7-stale-ref
- 칸만 보기: 엄격이 아닌 탭 `snapshot --frame @eN`, 엄격 탭은 `frame @eN` → `snapshot` → `frame main`. 시험: tests/m9-3-*
- 탭별 읽기·쓰기 자물쇠. 명령 하나 55초 마감(자물쇠 기다림·초점 탐침 포함, 넘으면 `command_timeout`). 시험: tests/m9-6-command-limit, m10-7-9-*
- 엔진에 보내기 직전 한 자리(D-19): 모든 엔진 호출은 `rawRun` 을 지나고 commands 가 넘긴 `gateFor`(사람 차례·대화 상자)로 늘 다시 본다. 엔진을 직접 부르지 않는다. 칸에서 나오는 정리 `frame main` 만 확인 없이. 시험: tests/m9-8-*, .rail/check/M9-6/must5-*
- 넣기 한 자리(M10, 주인 결정): 글자를 넣는 모든 명령(commands 의 `inputKind` 가 null 이 아닌 것)은 탭 독점 자물쇠 안에서 rawRun 의 `verifyInput` 이 세대와 상관없이 대상·초점 칸을 확인하고, 모르면 보내지 않는다. 넣기 명령을 더하면 `inputKind` 와 `INPUT_COMMAND_SAMPLES` 를 같이 고친다. 확인과 엔진 입력 사이 몇 ms 의 쪽 스크립트 움직임은 알려진 한계. 판정 B: 세대는 본 문서(`mainDocGenOf`)만 견준다. 시험: tests/m10-7-input-single-place, m10-1-gen-*, m10-7-8-*
- M11-7: 탭 독점은 frames 의 `exclusive`·`tryExclusive(id, fn, ms)` 로, AsyncLocalStorage 로 같은 일 안 재진입을 허용한다(pick 의 click~chooserFill 을 한 구간으로). prompt 글 넣기(`dialog accept <글>`)는 inputKind 밖이지만 같은 원칙(모르면 거절)으로 commands 에서 dialogProbeOf·독점 재확인을 거친다(엔진 규칙 engine.md 의 M11 줄). 관문 앞 자르기 금지는 새 출력(prompt 문구·기본값·select 항목 글·clip 오류 경로)에도: 탭은 원본(상한 5000·2000·100000)을 들고 commands 가 `clipMark`→관문→`resolveClips`.
- 다른 출처 칸은 다리가 `Target.setAutoAttach` 답보다 앞선 자식 세션 알림을 엔진의 다음 명령 뒤로 미뤄(연결 세대별 셈) 엔진에 잇는다. 쥔 알림 순서 둘은 아직 nice(`.rail/check/M9-1/hold-order.test.mjs`). 시험: tests/m9-1-*, m9-6-bridge-epoch
- 엄격 탭 감지 줄(tabs 의 passwordInfo·#pierceCount·markStrict, strict.mjs)은 이 모듈이 부르기만 한다. 다른 출처 칸이 있는 쪽은 탐침이 못 읽어 엄격이 된다(그대로).
