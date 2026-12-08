---
paths:
  - "src/main/engine.mjs"
  - "src/main/commands.mjs"
  - "src/main/server.mjs"
  - "src/cli/**"
  - "scripts/**"
---
# 엔진·명령 규칙

- 엔진은 agent-browser 0.43.0 판 고정. 다리 주소는 명령마다 환경 변수 `AGENT_BROWSER_CDP` 로만 넘기고, 주소 없는 탭은 엔진을 부르지 않는다(부르면 그 이름의 데몬만 생김). 시험: tests/cli.test.mjs, tests/stray-daemon.test.mjs
- 엔진 환경: 사용자의 `AGENT_BROWSER_*` 를 빼고 SOCKET_DIR(`/tmp/mab-ab-<uid>`), 빈 CONFIG, IDLE_TIMEOUT_MS=600000, NO_AUTO_DIALOG, NO_VERSION_CHECK 만 넣는다.
- 엔진 데몬은 뜰 때마다 토큰 없는 화면 송출 포트를 연다. 명령 뒤 `<세션>.stream` 이 보이면 `stream disable`. (시험 없음)
- `run` 은 세션·연결·브라우저 띄우기를 바꾸는 옵션(`--session`, `--cdp`, `--profile` …)과 명령(`connect`, `stream`, `get cdp-url` …)을 거절하고, 답·오류의 토큰을 가린다. 시험: tests/run-guard.test.mjs
- 탭을 적지 않은 `run`·`tab-close`·`tab-show` 는 `need_tab`(종료 코드 2, 문구는 `NEED_TAB` 하나). 엔진의 `tab` 명령도 거절. 시험: tests/need-tab.test.mjs, tests/tab-ambiguity.test.mjs
- 데몬 정리: 탭 닫기 때 close, 앱 시작·끝 때 소켓 폴더 세션을 이름과 상관없이 sweep.
- mab 종료 코드: 0 성공, 1 실패, 2 쓰는 법(거절 포함), 3 앱 꺼짐. mab 자기 옵션(`--tab`, `--session`)은 명령 앞과 맨 끝 꼬리에서만 읽는다. 시험: tests/cli-args.test.mjs
