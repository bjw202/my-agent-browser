# 다음에 할 일 후보

이번 범위(맥 최소판 + 섞임 막기)는 2026-12-08 에 끝났습니다. 아래는 다음 판 후보이고, 아직 아무것도 정하지 않았습니다. 하나를 고르면 기획서(`docs/PLAN.md`)에 새 장면으로 적고 시작합니다.

| 후보 | 무엇이 좋아지나 | 먼저 볼 것 |
|---|---|---|
| Windows 판 | 회사·집 Windows PC 에서도 같은 `mab` | 엔진의 Windows 실행 파일, 소켓 대신 이름 있는 파이프, Electron 스위치 |
| 로그인 유지·프로필 | 한 번 로그인한 사이트를 다음에도 그대로 | 탭 묶음마다 따로 쿠키 칸(partition), 주인 Chrome 프로필은 건드리지 않음 |
| 서명된 앱 만들기 | 더블클릭으로 여는 `.app`, 맥 보안 경고 없음 | Apple 개발자 인증서, 공증(notarize), 자동 업데이트 여부 |
| 다듬기 | 비밀번호 칸 가리기 화면 표시, 내려받기 폴더, 사람 클릭과 에이전트 명령 충돌 막기, `pdf` 저장 | Orca 의 해당 코드(`cdp/input/`, `cdp-print-to-pdf`) |
| 탭 주인 검사 | 남의 탭 id 를 적는 실수까지 막기 | 탭 owner 와 요청 세션 견주기, 앞·꼬리 `--tab` 충돌 거절(M0 시험 고치기는 주인 승인) |
| 대화 상자 안내 | alert 가 떠 있으면 60초 멈추는 대신 `dialog accept` 를 안내 | 엔진 시간 제한 줄이기 |
| 칸 많은 쪽의 스냅숏 줄이기 | 칸이 많은 쪽에서도 기본 snapshot 이 `--full` 보다 작게(M10 리허설: 칸 20개 쪽은 칸마다 안내 줄이 붙어 기본 7298B > --full 5398B, 조정자 2026-12-09 후보로 남김) | 칸 안 안내 줄을 쪽 끝 한 줄로 모으기, 화면 밖 칸은 머리 줄만 |
| 풀림을 종료 코드로도 알리기 | 셸 반복문이 답의 `receipt.loggedOut` 을 안 읽어도 멈춤(M12-6 긴 일: 마지막 풀림 뒤 확인 읽기 헛걸음 1, 조정자 2026-12-10 후보로 남김) | 성공한 동작인데 종료 코드가 0 이 아니게 되는 약속 변경 — `set -e` 로 쓰는 에이전트의 동작이 바뀜, 잠긴 시험의 종료 코드 단언 |
| 상주 실행: 다음 판에 설계부터 다시 | 호출 사이 변수가 이어지는 `mab js --keep` 을 안전하게 되살림(이번 판은 주인 결정 2026-12-10 으로 끔, `feature_off`). 같은 약속이 세 번 깨져 고쳐 쓰기가 아니라 설계부터 | 코드 글자 훑기 대신 파서 또는 명시 객체로 변수 이어짐 처리, 탭에 쓰는 모든 길(엔진·대화 상자·finish·prompt·pick·내려받기 저장)이 지나는 한 자리 검사, 실행마다 난수 정체(앱 교체 감지, 첫 읽기 실패면 멈춤). 기록: `.rail/review/M12-audit2.json`(#2~#5)·`.rail/review/M12-audit.json`·`.rail/review/M12-7.json` |
| 주인 없음 되찾기: 다음 판에 설계부터(사람 활동 시각을 한 자리에서) | 오래 조용한 작업 공간의 에이전트 탭을 되찾기 목록에 올리는 길(`MAB_SPACE_IDLE_MS`). 이번 판은 주인 결정 2026-12-10 으로 끔, 남은 길은 `finish --keep` 의 "끝냄" | 시간이 지났다는 까닭의 판정이 길마다 시각이 빠져 세 번 어긋남(사람 차례·대화 상자·탭 닫기·명령 중). 사람 활동 시각을 한 자리에서 쓰는 설계부터. 기록: `.rail/review/M12-audit2.json`·`.rail/review/M12-audit3.json` |
| 긴 일 감싸개: 다음 판에 설계부터 — 앞에서 한 프로세스로 돌고, 자기 손잡이로 닫고, 끝난 뒤 셈(따로 도는 stop·state 파일·소켓 없음), 그룹 신호는 우두머리를 거두기 전까지만 | `scripts/s14-run.mjs` 의 `start`·`stop`·`_supervise`·`_wrap` 은 이번 판에서 꺼짐(`feature_off` 종료 2, 주인 결정 2026-12-10). 셈 순수 함수만 남음. 사내 흉내 사이트 긴 일을 앞에서 한 프로세스로 돌려 끝난 뒤 셈 | 감사를 세 번 고쳐도 같은 약속(남의 프로세스에 신호 안 보냄·정체 확인)이 깨져 설계부터. 기록: `.rail/review/M12-audit3.json`·`.rail/review/M12-audit4.json` |
| 긴 일 감싸개 다음 판의 시험 보강 | 진짜 Electron 시험에서 앱이 살아 있을 때 앱 묶음이 생겼다는 양성 단언과, 신호를 무시하는 앱을 대조해 실제로 닫히는지 보는 시험 | 감싸개와 함께 다시 설계. 기록: `.rail/review/M12-audit4.json` nice |
| 되찾기 오류 안내의 작업 공간 id 꼴 | `space reclaim` 의 오류·쓰는 법 글에 남은 작업 공간 id 꼴이 실제 동작과 맞는지 정리 | `src/cli/mab.mjs`(space 해석)·`src/main/spaces.mjs`. 기록: `.rail/review/M12-audit4.json` nice |
| 앱 엔진 오류·시간 초과 정리의 pid 조회 뒤 신호 길 다시 보기 | 시험 앱의 일반 엔진 오류·시간 초과 정리에 이전부터 있는 개별 pid 조회와 글자 비교 뒤 신호 경로가 남의 프로세스에 가지 않는지 다시 확인 | `src/main/commands.mjs:810–846`, `src/main/engine.mjs:118–141`. 이번 변경의 회귀는 아님. 같은 뿌리: 아래 "엔진 데몬 강제 끄기의 pid 재사용 틈". 기록: `.rail/review/M12-audit4.json` nice |
| mab js 스크립트 자신에 맞선 막음은 약속 밖(D-18 선) | mab js 스크립트가 자기 프로세스 안(프로토타입·전역·모듈)을 바꿔 mab 자신을 속이는 것을 막는 일은 약속 밖이다(D-18 의 '셸·파일 직접은 약속 밖'과 같은 선). 그래서 스크립트 실행 중 예외의 기록 code 는 종료 코드에서만(app_down·usage·other), 해석·읽기 실패는 mab 자신의 고정 낱말(feature_off·script_unreadable·usage 등) — 스크립트가 만든 글은 어느 쪽에도 들어가지 않는다 | 조정자 판정 2026-12-10. `src/cli/mab.mjs`. 기록: `.rail/review/M12-audit5.json` must 4 |
| 꺼짐 시험의 파일 검사와 skill sim 음성 대조 | 꺼짐 시험의 파일 검사가 빈 폴더의 새 이름만 봄(기존 파일 수정·삭제·생성 직후 삭제는 못 잡음). 앱 꺼진 skill sim 음성 대조가 살아 있는 사이트 안내 관문 검증을 대신하지 못함. 다른 명령·인자·내보낸 함수의 회귀는 코드 대조에 의존함 | 기록: `.rail/review/M12-audit5.json` nice |
| 지운 앱 통합 시험의 로그 비밀 대조 | 앱 로그·흉내 서버 로그·도우미 결과를 계정 표본과 대조하는 일이 남은 순수 단언과 범위가 다름 → 감싸개 다음 판에 실제 실행 대조로 | 기록: `.rail/review/M12-audit5.json` nice |
| 시험 마무리의 끝난 ChildProcess kill | 일부 시험 마무리가 이미 끝난 ChildProcess 에 kill 을 부름(Node 손잡이라 실제 신호는 없지만 cleanupOwn 규약을 모든 마무리에 맞추기) | 기록: `.rail/review/M12-audit5.json` nice |
| 엔진 데몬 강제 끄기의 pid 재사용 틈 | 멈춘 이동 뒤 엔진 데몬을 강제로 끌 때 pid 를 두 번 확인하지만(시작 시각 포함 글이 같을 때만 신호), 확인과 신호 사이에 번호가 다시 쓰이는 짧은 틈이 남는다. 다음 판에 엔진 쪽 정리 방식부터 설계한다. 두 확인 사이에 같은 초에 같은 명령·환경으로 뜬 프로세스가 번호를 이어 쓰면 가리지 못하고, pid 파일에 데몬 시작 시각이 없어 첫 확인 전 바뀐 경우도 가리지 못한다. 위 '앱 엔진 오류·시간 초과 정리의 pid 조회 뒤 신호 길 다시 보기' 줄과 같은 뿌리 | `src/main/engine.mjs` killDaemon. 기록: `.rail/review/M12-audit5.json` must 1 |
| 엔진 소켓 폴더 시험의 보강 | 감사5 a 시험은 함수 반환값만 보고 폴더 모드·실제 소켓 경로 길이(104바이트)·별칭·sweep 은 실행하지 않음. 엔진 규칙 첫 환경 줄의 고정 폴더 표기는 정리함(감사6) | `.rail/check/M12-audit5/a-*`, `src/main/engine.mjs`. 기록: `.rail/review/M12-audit6.json` nice 1 |
| mab js 기록 시험의 대조 보강 | b 의 code 단언이 정규식뿐이고 종료별 값 대조 없음, c 에 앞 `--tab`·`--session` 을 함께 붙인 성공 대조 없음 | `.rail/check/M12-audit5/b-*`·`c-*`. 기록: `.rail/review/M12-audit6.json` nice 2 |
| 신호 길 정적 시험의 사각 | d 는 같은 .mjs/.js 파일에서 조회·신호 정규식이 함께 맞을 때만 봄(.cjs·셸·다른 파일·기본 SIGTERM·별칭·동적 pid 는 놓침). 위 'pid 조회 뒤 신호 길 다시 보기' 줄과 같은 뿌리 | `.rail/check/M12-audit5/d-*`. 기록: `.rail/review/M12-audit6.json` nice 3 |
| 강제 끄기 시험은 합성 문자열 | e 는 commandOf 를 합성 글로 바꾸므로 실제 pid 재사용·환경 표시·조회 실패는 못 봄. 이동·eval·나가기 확인·앞 이동 교체는 조회 한 번 더 기다림, frames 마감 응답은 정리를 안 기다림 | `.rail/check/M12-audit5/e-*`, `src/main/commands.mjs`. 기록: `.rail/review/M12-audit6.json` nice 4 |
| NEXT 옮김의 세부 빠짐 | 감사5 nice 첫 후보(꺼짐 시험의 파일 검사·skill sim 음성 대조) 줄에 다른 명령·인자·내보낸 함수의 회귀는 코드 대조에 의존한다는 세부가 빠짐(위 같은 줄에 합침) | 기록: `.rail/review/M12-audit6.json` nice 5 |
| 앱 자리 경로의 대소문자 합치기 | 맥에서 앱 자리 경로를 대소문자 없이 견준다. 대소문자를 구별하는 볼륨에서 대소문자만 다른 두 자리는 같은 자리로 본다(기본 맥 볼륨은 구별하지 않음) | `src/main/paths.mjs` canonPath. 기록: `.rail/review/M12-audit6.json` must 2 |
| tests/m7-3-test-mode 임시 폴더 잔존 | tests/m7-3-test-mode 의 임시 폴더(/tmp/m73r-*)가 시험 뒤 남는 일이 있음 — 마무리에서 지우기 | `tests/m7-3-test-mode.test.mjs` |
| 엔진 실행 폴더 설계 | 앱이 시작할 때마다 바탕 폴더 아래 새 실행 폴더(`r-…`)를 만들어 그 폴더만 쓰고 정리한다. 기록(`engine-run-dir`, 0600)의 dev·ino 가 맞을 때만 다음 시작이 그 폴더를 치우고, 끝날 때는 데몬 흔적(.pid·.sock)이 없을 때만 폴더·기록을 지운다. 임시 앱은 바탕 폴더를 훑지 않고 기본 앱 자리만 옛 데몬을 한 번 정리. 같은 사용자의 다른 프로그램이 일부러 폴더를 바꿔치기하는 것은 약속 밖(셸 직접 접근과 같은 선) | `src/main/paths.mjs`·`main.mjs`. 기록: `.rail/review/M12-audit7.json` must 1·2·3, 주인 결정 2026-12-10 |
| 감사6 정적·함수 시험의 사각(감사7 nice 1) | A⑧ 과 B③ 은 이름·정규식으로 배선을 확인. 타 UID·중간 링크·교체와 실제 Electron 잠금은 확인하지 않음 | `.rail/check/M12-audit6/a-*`·`b-*`. 기록: `.rail/review/M12-audit7.json` nice 1 |
| 실행기와 앱의 바탕 폴더 관계(감사7 nice 2) | runner-guard 는 명시값 유무만 본다(이번에 세 스크립트가 바탕 판정을 미리 부르고 기록으로 실행 폴더를 잡게 함). 앱과 실행기가 서로 다른 유효한 명시값으로 시작하는 관계를 검증하는 시험은 없음 | `scripts/runner-guard.mjs`·`scripts/run-tasks.mjs`·`mix-test.mjs`·`long-run.mjs`. 기록: `.rail/review/M12-audit7.json` nice 2 |
| 임시 자리 electron 폴더의 별칭(감사7 nice 3) | 임시 앱 자리의 하위 electron 폴더가 다른 프로필의 별칭인 경우는 검사하지 않음. 다른 프로필에 닿는지 Electron 으로 재현하지 않음 | `src/main/paths.mjs` electronUserDataDir, `src/main/main.mjs`. 기록: `.rail/review/M12-audit7.json` nice 3 |
| 시작 때 sweep 실패에도 지난 실행 폴더를 지움(감사8 nice 1) | 시작 때 바탕 폴더 sweep 이 실패해도 지난 실행 폴더 삭제로 이어짐. 데몬이 남았을 수 있는데 폴더만 지워질 가능한 틈 | `src/main/main.mjs`. 기록: `.rail/review/M12-audit8.json` nice |
| b-static 이 글자만 봄(감사8 nice 2) | 감사8 b-static 은 소스 글자만 확인하고 실제 호출 길은 실행하지 않음 | `.rail/check/M12-audit8/b-*`. 기록: `.rail/review/M12-audit8.json` nice |
| 시작 실패에도 종료 코드 0(감사8 nice 3) | 앱 시작이 `engine_dir_unsafe` 등으로 실패해도 종료 코드가 0 으로 끝남 | `src/main/main.mjs`. 기록: `.rail/review/M12-audit8.json` nice |
| 빈 해시 바탕 폴더가 남음(감사8 nice 4) | 임시 앱 자리별 해시 바탕 폴더가 실행 폴더를 지운 뒤에도 빈 채로 남음 | `src/main/main.mjs`·`paths.mjs`. 기록: `.rail/review/M12-audit8.json` nice |
| RETIRED 줄 번호 어긋남(감사8 nice 5) | `.rail/check/RETIRED.md` 의 줄 번호가 한두 줄 어긋남(이번 작업에서는 손대지 않음) | `.rail/check/RETIRED.md`. 기록: `.rail/review/M12-audit8.json` nice |
