---
paths:
  - "src/main/spaces.mjs"
  - "src/cli/script.mjs"
  - "src/cli/skill.mjs"
  - "scripts/s14-run.mjs"
  - "tests/helpers/orphan-targets.mjs"
---
# 작업 공간 되찾기·탭 한도·사이트 안내·긴 일 감싸개 규칙, 상주 실행은 꺼짐 (M12, D-17)

- 되찾기(`space reclaim`): 까닭은 "끝냄"(finish --keep 한 에이전트 탭) 하나뿐이다. 오래 조용한 작업 공간을 되찾는 길은 이번 판에서 꺼짐(주인 결정 2026-12-10, 다음 판 설계는 docs/NEXT.md). 되찾은 에이전트 탭은 다시 남기면 또 되찾을 수 있다(spaces 가 기억). 사람이 직접 연 탭은 목록에 없다. 시험: tests/m12-2-*, m12-8-reclaim-*, m12-audit-reclaim-*
- 탭 수 한도(`MAB_SPACE_MAX_TABS`): 넘으면 `tab_limit` 한 줄과 닫을 만한 탭 id·제목(제목은 clipMark→관문→resolveClips). 시험: tests/m12-2-*
- 상주 실행은 이번 판에서 꺼짐(`mab js --keep·--stop·--list` 는 앱에 닿기 전 `feature_off` 종료 2, 앱도 `bind` 붙은 요청은 입구에서 `feature_off`, 주인 결정 2026-12-10), 다음 판 설계는 docs/NEXT.md. 시험: .rail/check/M12-audit2/a-resident-off, tests/m12-4-parse
- 사이트 안내(D-17): 파일은 앱 자리 `sites/` 에만, `mab skill` 의 이름 목록·안내 글은 앱 관문을 지나서만 나온다(앱이 꺼지면 목록 줄 없음). `mab skill` 은 8192바이트 이하. 시험: tests/m12-5-site-guide, m12-8-*
- 긴 일 감싸개(s14-run): 남의 프로세스는 찾지 않는다(ps·글자나 표지로 고르기·pid 신호 없음, 주인 결정 2026-12-10). 띄우는 것은 `spawnGroup`(새 프로세스 그룹), 닫는 것은 `closeGroup`(그룹 전체 SIGTERM → 유예 → 남으면 그룹 전체 SIGKILL → 비었음 확인)뿐이고 앱 우두머리에게는 먼저 손잡이로 SIGTERM. `stop` 은 s14 폴더 바로 안 제어 소켓(state.json `control`)에 `{"op":"stop","runId":<state.json runId>}` 를 보내 답의 runId 가 정확히 같을 때만 끝난 것으로 보고(감독 쪽 판단 `controlReply`), 감독은 자기 묶음이 비었는지로 남은 앱 수(apps)를 답에 담는다(없으면 셈 통과 아님, 감독이 스스로 끝났으면 `final.json` 의 같은 runId·apps 0). 통로가 없거나 답이 없거나 표지가 다르면 신호 0·"감독이 끝나지 않음" 한 줄·종료 1. 실행 표지 `MAB_S14_RUN=<runId>` 는 stop↔감독 정체 확인에만 쓴다. 고아 시험 정리는 `tests/helpers/orphan-targets.mjs` 의 `closeOwned`(spawnGroup 손잡이만, 숫자 pid 는 아무것도 안 닫음). 셈은 `MAB_CMD_RECORD` 로 mab 가 남긴 `{name,code,exit}` 기록으로(name·code 는 고정 낱말만, 모르면 `other`): js 이거나 맞는 기록이 없는 줄, 시작 표시(`rec/<rec>.start`)만 있고 감싸개 줄이 없는 호출이 하나라도 있으면 "셈 못 함". 시험: tests/m12-6-*, m12-8-s14-*, m12-8-stop-pid-verify, m12-8-orphan-only-descendants, m12-audit-s14-*·orphan-*, m12-audit2-*, .rail/check/M12-audit3b
