---
paths:
  - "src/main/spaces.mjs"
  - "src/cli/script.mjs"
  - "src/cli/skill.mjs"
  - "scripts/s14-run.mjs"
  - "tests/helpers/orphan-targets.mjs"
---
# 작업 공간 되찾기·탭 한도·사이트 안내·긴 일 감싸개 규칙, 상주 실행은 꺼짐 (M12, D-17)

- 되찾기(`space reclaim`): 까닭은 "끝냄"(finish --keep 한 에이전트 탭)과 "주인 없음"(조용한 시간 `MAB_SPACE_IDLE_MS` 넘김). 사람 차례·대화 상자가 열린 동안은 살아 있고, 닫힌 뒤는 탭 목록 줄의 `waitEndedAt`(tabs 가 닫힐 때 채움)부터 다시 센다. 공간마다 "마지막 사람 활동" 시각을 tabs 가 들고(`lastWaitEndedOf`), 사람 차례가 열릴 때·풀림/다 했음/되받음·탭 닫기(drop)로 끝날 때 모두 적는다(조회 없이 닫아도 곧바로 만료되지 않음, 감사2 #8). 되찾은 에이전트 탭은 다시 남기거나 받은 공간이 주인 없이 남아도 또 되찾을 수 있다(spaces 가 기억). 사람이 직접 연 탭은 목록에 없다. 시험: tests/m12-2-*, m12-8-reclaim-*, m12-audit-reclaim-*
- 탭 수 한도(`MAB_SPACE_MAX_TABS`): 넘으면 `tab_limit` 한 줄과 닫을 만한 탭 id·제목(제목은 clipMark→관문→resolveClips). 시험: tests/m12-2-*
- 상주 실행은 이번 판에서 꺼짐(`mab js --keep·--stop·--list` 는 앱에 닿기 전 `feature_off` 종료 2, 앱도 `bind` 붙은 요청은 입구에서 `feature_off`, 주인 결정 2026-12-10), 다음 판 설계는 docs/NEXT.md. 시험: .rail/check/M12-audit2/a-resident-off, tests/m12-4-parse
- 사이트 안내(D-17): 파일은 앱 자리 `sites/` 에만, `mab skill` 의 이름 목록·안내 글은 앱 관문을 지나서만 나온다(앱이 꺼지면 목록 줄 없음). `mab skill` 은 8192바이트 이하. 시험: tests/m12-5-site-guide, m12-8-*
- 긴 일 감싸개(s14-run): 시작 시각(lstart)과 명령 줄(감독 `_supervise <dir>`, 앱 `MAB_HOME=<dir>/home`)이 기록과 같을 때만 신호, `mab js` 줄이 하나라도 있으면 안 걸음을 못 세므로 "셈 못 함"으로 판정을 통과로 내지 않는다. 시험 정리는 `tests/helpers/orphan-targets.mjs` 로 이 시험이 띄운 것만. 시험: tests/m12-6-*, m12-8-s14-*, m12-audit-s14-*·orphan-*
