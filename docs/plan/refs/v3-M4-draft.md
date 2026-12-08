# M4 로그인 사이트 안전 + 사내 흉내 사이트 — step 표 초안 (시작 승인 전)

> 2판 합침 신호 뒤 브랜치를 main 위로 옮기고 `docs/plan/M4.md` 로 옮겨 레일에 올린다. 그 전에는 코드를 고치지 않고, 이 표를 끝났다고 적지 않는다.
> 장면 S7, 결정 D-10(C, 덧붙임 포함). 리뷰는 Codex 기본, 한도에 걸리면 Fable(주인 결정 2026-12-08). 옮긴 뒤 `.rail/config.json` 의 `final-review` 도 그에 맞춘다. 근거: `docs/plan/refs/v3-plan-draft.md`.

| step | 맡는 쪽 | 할 일 | 고쳐도 되는 파일 | 기다리는 step | 완료 기준 | 상태 |
|---|---|---|---|---|---|---|
| M4-1 | 기능 | 사내 흉내 사이트: 127.0.0.1 포트 둘(로그인 출처·업무 출처), 가짜 계정(시험 값)으로 로그인하면 업무 쪽, `--session-sec` 로 세션을 짧게, 쿠키는 서버 세션 쿠키(만료 없음). 뒤 마일스톤이 풀림 꼴·frameset·느린 쪽을 더할 자리만 둔다. 시험 도우미 `scripts/helper.mjs`(사람 몫: 로그인 치기) | scripts/intranet-sim/*, scripts/helper.mjs, tests/intranet-sim.test.mjs | 없음 | `node --test` 통과(tests/intranet-sim.test.mjs: 127.0.0.1 에만 열림, 로그인 → 업무 쪽, 세션 시간 뒤 로그인 쪽으로 튕김, 계정 글자는 시험 값 파일 하나에만) | 대기 |
| M4-2 | 기능 | 비밀번호 가림과 채우기 거절(D-10 C, G14): 답을 내보내기 직전 그 탭(모든 프레임)의 비밀번호 칸 값을 읽어 스냅숏·get·eval·영수증·오류·기록에서 가림, 비밀번호 칸 `get value` 거절, 비밀번호 칸 `fill`·`type`·`keyboard` 거절(한 줄 명령과 `mab js` 둘 다, "사람 차례" 안내). 시험 모드(앱을 시험 도우미가 띄울 때만)에서만 도우미의 채우기 허용, 에이전트 명령줄·`mab skill` 에는 안 보임. 과제 T12a | src/main/commands.mjs, src/main/tabs.mjs, src/cli/script.mjs, src/cli/mab.mjs, scripts/tasks.mjs, tests/secret-mask.test.mjs | M4-1 | `node --test` 통과(tests/secret-mask.test.mjs: 흉내 사이트에서 도우미가 채운 비밀번호가 모든 출구에서 0회, 시험 모드 아닌 앱에서는 도우미 길도 거절, 잠긴 시험 그대로). 앱을 띄워 `run-tasks --only T12a` 성공, 출력에 비밀번호 0회 | 대기 |
| M4-3 | 기능 | 작은 안전 셋: 모든 탭 로그인을 지우는 명령(`cookies clear`, `storage local clear`, `storage session clear`) 막기와 대신 할 길 한 줄(G38), 없는 파일 `upload` 를 엔진 부르기 전에 거절(G8), `mab js --timeout-ms` 전체 한도 넘으면 한 줄과 종료 코드 1(G40) | src/main/commands.mjs, src/cli/script.mjs, src/cli/mab.mjs, src/cli/skill.mjs, tests/clear-guard.test.mjs | 없음 | `node --test` 통과(tests/clear-guard.test.mjs: 막힌 명령은 엔진에 닿지 않음, 없는 파일 거절, 1초 한도에 3초 스크립트 → 2초 안 종료 코드 1). `mab skill` 8KB 이하 그대로 | 대기 |
| M4-4 | 마지막 리뷰 | M4 전체 리뷰(Codex, 한도에 걸리면 기다리지 않고 Fable claude-fable-5-2 로) | .rail/review/ | M4-2, M4-3 | `.rail/review/M4-4.json`, must 마다 고침 또는 미룸. 앱을 띄워 `run-tasks --runs 3` 기존 33/33 + T12a 3/3, 섞임 0, 남은 데몬 0, 출력·기록에 비밀번호·토큰 0 | 대기 |
