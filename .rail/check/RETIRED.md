# 물러난 재현 (이번 판)

아래 재현 파일은 그때 찾은 결함의 기록이라 지우지 않고 둔다(조정자 판정 2026-12-10, msg_6ea6fe43800f). 지금 코드에서는 돌리지 않는다(돌리면 실패하는 것이 맞다). 같은 뜻은 오른쪽 `tests/` 파일:줄이 검사 명령(`node --test`)에서 지금 본다.

- 레일이 `.rail/check` 를 통째로 돌리는 곳은 없다: 검사 명령 `node --test` 는 점 폴더를 돌지 않고, verify(T-03~T-07)·훅(guard-tests·stop-check)도 `.rail/check` 를 돌리지 않는다. 고침 지시서가 step 폴더를 `node --test '.rail/check/<step>/*.test.mjs'` 로 돌릴 때만 들므로, 그때는 아래 파일을 빼고 파일 이름을 적어 돌린다.

## 상주 실행 꺼짐 (주인 결정 2026-12-10, `mab js --keep` 은 `feature_off`, 설계는 docs/NEXT.md)

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-4/resident-edge.test.mjs` **지움** | 상주 실행의 어긴 경우(로그인한 탭 묶기 등) | 상주 실행이 아예 안 뜸: `tests/m12-audit2-resident-off.test.mjs:29-30`(`--keep`·`--list`·`--stop` 앱 없이도 종료 2·`[feature_off]`), `:41`(resident.mjs 없음), `:44`(아무 파일도 띄우지 않음), `tests/m12-4-parse.test.mjs:7`(해석 단계 거절) |
| `M12-8/a-resident-recheck.test.mjs` | 묶인 요청의 엄격·공간 재검사, `--label` 대조 | 묶인 요청은 무엇이든 엔진 0·탭 쓰기 0·`feature_off`: `tests/m12-audit2-resident-off.test.mjs:70-71`, 대조 `:81`. `--label` 단언(상주와 무관, 감사3 #7 로 되살림): 자물쇠 기다리는 사이 엄격·사람 차례로 바뀌면 엔진 0·label 0 `tests/m12-audit3-label-recheck.test.mjs:40`, 표시 직전 관문 기다리는 사이 바뀌면 label 0 `:62`, 대조 `:35`. 찾기 꼴 엄격: `tests/m12-audit-label-find-strict.test.mjs:31`·`:35` |
| `M12-8/b-resident-app-restart.test.mjs` **지움** | 앱이 다시 떠도 상주가 옛 변수로 이어짐 | 상주 프로세스가 없음: `tests/m12-audit2-resident-off.test.mjs:29-30`·`:41`·`:44` |
| `M12-8/b-resident-var-hoist.test.mjs` **지움** | 변환기의 `var` 놓침 | 변환기가 없음(resident.mjs 지움): `tests/m12-audit2-resident-off.test.mjs:41`·`:44` |
| `M12-audit/a-resident-bind-direct.test.mjs` | 묶인 요청의 prompt 글·pick 넣기 직전 재검사 | 묶인 요청은 입구에서 `feature_off`: `tests/m12-audit2-resident-off.test.mjs:70-71`, prompt 글(대화 상자 accept)·pick·space-finish 각각 엔진 0·탭 쓰기 0·`feature_off` `tests/m12-audit3-bind-ops.test.mjs:37`, 대조 `:47` (감사3 #7 로 더함) |
| `M12-audit/b-resident-swap-midcall.test.mjs` **지움** | 호출 도중 앱이 바뀌면 새 앱에 걸음 | 상주 프로세스가 없음: `tests/m12-audit2-resident-off.test.mjs:29-30`·`:44` |
| `M12-audit/b-resident-var-scope.test.mjs` **지움** | 블록 `var`·`let` 범위 | 변환기가 없음: `tests/m12-audit2-resident-off.test.mjs:41`·`:44` |

## 긴 일 감싸개 꺼짐 (주인 결정 2026-12-10 항목 102: start·stop·_supervise·_wrap 은 `feature_off`, 셈 순수 함수만 남음, 다음 판 설계는 docs/NEXT.md)

앞서 두 번 바꾼 설계(제어 소켓·실행 표지·묶음 닫기)는 감사3·감사4 must 로 끝내 꺼졌다. 지운 tests 파일의 옮긴 단언 목록은 `.orchestration/M12-audit4b-fix-report.md`(리더 보관)와 커밋 메시지에 있다.

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-6/s14-orphan.test.mjs` **지움** | 감독 중단 뒤 띄운 앱이 남지 않음(정리 대상은 이 시험 것만) | 앱을 띄우는 길이 없음 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-8/b-stop-pid-verify.test.mjs` | 시작 시각 null 이면 신호 없음 | stop 이 아무것도 하지 않음, 신호 0 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-8/b-s14-count-script.test.mjs` | js 대본 안 걸음을 못 세면 통과로 내지 않음 | 셈 순수 함수는 남음: `tests/m12-8-s14-count-script.test.mjs:28`, 대조 `:35` (이 거울은 아직 통과하나 옛 입력 꼴) |
| `M12-8/b-orphan-only-descendants.test.mjs` | 자손도 처음 목록도 아닌 남의 Electron 은 정리 대상 아님 | 정리할 것을 띄우지 않고 남의 것을 찾지 않음 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음). 시험 마무리는 자기 손잡이만: `tests/helpers/own-procs.mjs` `cleanupOwn`, `.rail/check/M12-audit4/b-teardown-no-signal-after-close.test.mjs` |
| `M12-audit/b-stop-identity.test.mjs` | 명령 줄·실행 자리가 다르면 신호 없음 | stop 이 아무것도 끝내지 않음, 신호 0 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-audit/b-s14-js-anywhere.test.mjs` | 성공한 js 줄이 있으면 통과 아님 | 셈 순수 함수는 남음: `tests/m12-audit-s14-js-anywhere.test.mjs:21`·`:26`·`:32`, 대조 `:41`, mab 기록 `tests/m12-audit2-s14-cmd-record.test.mjs:35`·`:46` |
| `M12-audit/b-orphan-late-owned.test.mjs` | 늦게 뜬 이 시험 소유 앱은 들고 남의 앱은 빠짐 | 앱을 띄우지 않음 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-audit2/b-s14-stop-no-signal.test.mjs` | stop 은 신호 대신 제어 소켓 | stop 은 소켓도 신호도 쓰지 않음 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-audit2/c-orphan-marker.test.mjs` | 고아 정리는 정확한 실행 표지로만 | 표지로 고를 것이 없음 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-audit3b/a-no-scan.test.mjs` **지움** | stop 이 ps·신호를 안 씀, 도우미가 ps 를 안 씀, 묶음 밖 대역 생존 | 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음). 도우미 `tests/helpers/orphan-targets.mjs` 지움(`.rail/check/M12-audit4b/a-s14-off.test.mjs:110`) |
| `M12-audit3b/b-group-close.test.mjs` **지움** | spawnGroup·closeGroup 이 묶음 전체를 닫음 | 묶음을 띄우는 길이 없음 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-audit3b/c-stop-runid.test.mjs` **지움** | 표지가 다른 감독은 끝내지 않음 | stop 이 아무것도 끝내지 않음 — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음) |
| `M12-audit3b/d-pending-uncounted.test.mjs` **지움** | 끝나지 않은 호출은 셈 못 함 | 감싸개가 호출을 대신하지 않음(`_wrap` 꺼짐) — 감싸개 꺼짐: `tests/m12-6-s14-pure.test.mjs:132`(start·stop·_supervise·_wrap 이 종료 2·`[feature_off]`·자식 0·신호 0·소켓 0) · `.rail/check/M12-audit4b/a-s14-off.test.mjs:60`·`:66`·`:72`(띄우지도 신호도 소켓도 파일도 없음)·`:86`(프로세스를 띄우거나 닫는 이름을 내보내지 않음). 셈 함수 `missingStarted` 는 남음 |
| `M12-audit3b/e-orphan-helper-group.test.mjs` **지움** | 시험 도우미도 자기 묶음만 닫음 | 도우미 지움, 마무리는 `tests/helpers/own-procs.mjs` `cleanupOwn`(이미 끝난 손잡이에 신호 없음): `.rail/check/M12-audit4/b-teardown-no-signal-after-close.test.mjs` |

## 주인 없음 되찾기 꺼짐 (주인 결정 2026-12-10, 끝냄 되찾기만 남음, 설계는 docs/NEXT.md)

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-audit2/b-reclaim-human-activity.test.mjs` | 사람 차례가 어떻게 끝나도 공간의 마지막 사람 활동 시각이 적힘 | 시각 기록 자체가 없고 어떤 길로도 목록에 안 오름: `tests/m12-audit2-reclaim-human-activity.test.mjs:19`, (가)~(라) `:25`·`:33`·`:38`·`:45`, 대조 `:51`. 재현 `.rail/check/M12-audit3b/f-reclaim-idle-off.test.mjs` |
| `M12-8/a-reclaim-dialog-unsampled.test.mjs` | 대화 상자·사람 차례가 조회 없이 닫혀도 곧바로 만료되지 않음 | `tests/m12-8-reclaim-dialog-unsampled.test.mjs:11`·`:17`(곧바로도 한도 뒤에도 목록에 없음) |
| `M12-audit/a-reclaim-closed-waiter.test.mjs` | 막 닫힌 탭이 있으면 남은 탭은 곧바로 안 나옴 | `tests/m12-audit-reclaim-closed-waiter.test.mjs:16`·`:21`·`:30`(나오지 않음) |
| `M12-audit/a-reclaim-ownerless-kept.test.mjs` | 되찾은 탭이 다시 주인 없이 남으면 또 되찾음 | 끝냄 길로: `tests/m12-audit-reclaim-ownerless-kept.test.mjs:11`(다시 finish --keep 하면 또 "끝냄", 오래 남아도 주인 없음으로는 안 나옴), 사람 탭 제외 대조 `:23` |
| `M12-8/a-gate-raw-marker.test.mjs` | 앱이 싼 긴 글만 80자로 잘리고 쪽 원본의 표지 글은 안 잘림 | 대조(80자 자르기)만 주인 없음 목록 제목을 써서 실패, 같은 단언은 끝냄 목록 제목으로 `tests/m12-8-gate-raw-marker.test.mjs:19`. 나머지 관문·가림 단언은 그대로 `:28`·`:33`·`:38`·`:43`·`:48` |

- 주인 없음 끄기로 고친 tests 의 "옛 기대 → 새 기대" 와 옮긴 단언 목록: 작업자 보고(감사4 지시서에 붙임).

## 지운 재현 (감사5 must 3, 주인 손 2026-12-10)

- 위 줄에 **지움** 이 붙은 파일은 이름·ps·pgrep·기록 파일로 찾은 뒤 숫자 pid·그룹에 신호를 보내는 마무리가 있어(또는 그런 도우미 `M12-audit3b/lib.mjs` killOwn 에 기대어) 지웠다. 기록은 git 이력에 남는다. `M12-audit3b/audit3b-preload.mjs` 도 함께 지웠고, `M12-audit3b/lib.mjs` 는 살아 있는 `f-reclaim-idle-off` 가 쓰는 root·tmp 만 남겼다.

## 엔진 실행 폴더 설계로 뜻이 옮겨 간 재현 (감사7, 주인 결정 2026-12-10 항목 102)

앱이 시작할 때마다 바탕 폴더(`MAB_ENGINE_SOCKET_DIR`) 아래 새 실행 폴더를 만들어 데몬을 거기 두므로, 앱 뒤 바탕 폴더에서 남은 데몬·`.pid` 를 세거나 치우던 아래 재현은 늘 0 을 보거나 아무것도 치우지 않는다(신호는 보내지 않아 지우지 않음). 같은 뜻은 실행 폴더 기록(`<MAB_HOME>/engine-run-dir`)으로 세는 시험 도우미 `tests/helpers/engine-run.mjs` 를 쓰는 tests 가 본다(옛→새 목록 `.orchestration/M12-audit7-fix-report.md`).

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M11-8/app.mjs:42` | 앱 뒤 남은 `.pid` 0 | `tests/m11-8-app.mjs:42` |
| `M5-1/sigterm-twice.test.mjs:18,37` | 끄기 신호 두 번 뒤 남은 데몬 0·정리 | `tests/m5-1-sigterm-twice.test.mjs` |
| `M5-2/real-app.mjs:93` | 실제 앱 뒤 남은 데몬 세기·정리 | `checks/T-04.mjs:77` |
| `M6-2/probe.test.mjs:23` | 정리 sweep | `tests/logout-detect.test.mjs:111` |
| `M6-3/probe.test.mjs:24` | 정리 sweep | `tests/human-turn.test.mjs:188` |
| `M6-4/read-during-basic-auth.test.mjs:23` | 정리 sweep | `tests/m6-4-read-basic-auth.test.mjs:23` |
| `M7-1/state-save.test.mjs:20` | 정리 sweep | `tests/m7-1-fix.test.mjs:20` |
| `M7-12/m11-verifier-strength.test.mjs:58` | 남은 데몬 세기 검증기 세기 | `tests/m11-8-app.mjs` |
