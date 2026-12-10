---
paths:
  - "src/main/spaces.mjs"
  - "src/cli/script.mjs"
  - "src/cli/mab.mjs"
  - "src/cli/skill.mjs"
  - "scripts/s14-run.mjs"
---
# 작업 공간 되찾기·탭 한도·사이트 안내·긴 일 감싸개 규칙, 상주 실행은 꺼짐 (M12, D-17)

- 되찾기(`space reclaim`): 까닭은 "끝냄"(finish --keep 한 에이전트 탭) 하나뿐이다. 오래 조용한 작업 공간을 되찾는 길은 이번 판에서 꺼짐(주인 결정 2026-12-10, 다음 판 설계는 docs/NEXT.md). 되찾은 에이전트 탭은 다시 남기면 또 되찾을 수 있다(spaces 가 기억). 사람이 직접 연 탭은 목록에 없다. 시험: tests/m12-2-*, m12-8-reclaim-*, m12-audit-reclaim-*
- 탭 수 한도(`MAB_SPACE_MAX_TABS`): 넘으면 `tab_limit` 한 줄과 닫을 만한 탭 id·제목(제목은 clipMark→관문→resolveClips). 시험: tests/m12-2-*
- 상주 실행은 이번 판에서 꺼짐(`mab js --keep·--stop·--list` 는 앱에 닿기 전 `feature_off` 종료 2, 앱도 `bind` 붙은 요청은 입구에서 `feature_off`, 주인 결정 2026-12-10), 다음 판 설계는 docs/NEXT.md. 시험: .rail/check/M12-audit2/a-resident-off, tests/m12-4-parse
- 사이트 안내(D-17): 파일은 앱 자리 `sites/` 에만, `mab skill` 의 이름 목록·안내 글은 앱 관문을 지나서만 나온다(앱이 꺼지면 목록 줄 없음). `mab skill` 은 8192바이트 이하. 시험: tests/m12-5-site-guide, m12-8-*
- 긴 일 감싸개(s14-run): 이번 판에서 꺼짐(start·stop·_supervise·_wrap 은 feature_off 종료 2, 셈 순수 함수만 남음), 다음 판 설계는 docs/NEXT.md. 셈은 `MAB_CMD_RECORD` 로 mab 가 남긴 `{name,code,exit}` 기록으로(name·code 는 고정 낱말만, 모르면 `other`, 낱말 목록은 mab.mjs 안에서 얼려 내보내지 않음). 시험 마무리 도우미는 `tests/helpers/own-procs.mjs` 의 `cleanupOwn`(안 거둬진 손잡이로만 닫음). 시험: .rail/check/M12-audit4b, .rail/check/M12-audit4, tests/m12-6-s14-pure, m12-8-s14-count-script, m12-audit-s14-js-anywhere, m12-audit2-s14-cmd-record

- mab js 스크립트가 자기 프로세스 안(프로토타입·전역·모듈)을 바꿔 mab 자신을 속이는 것을 막는 일은 약속 밖이다(D-18 의 '셸·파일 직접은 약속 밖'과 같은 선). 그래서 스크립트 실행 중 예외의 기록 code 는 종료 코드에서만(app_down·usage·other), 해석·읽기 실패는 mab 자신의 고정 낱말(feature_off·script_unreadable·usage 등) — 스크립트가 만든 글은 어느 쪽에도 들어가지 않는다. 꺼진 `--keep`·`--stop`·`--list` 는 원래 인자에서 자리와 상관없이 먼저 거절. 시험: .rail/check/M12-audit5/b·c
