# 물러난 재현 (이번 판)

아래 재현 파일은 그때 찾은 결함의 기록이라 지우지 않고 둔다(조정자 판정 2026-12-10, msg_6ea6fe43800f). 지금 코드에서는 돌리지 않는다(돌리면 실패하는 것이 맞다). 같은 뜻은 오른쪽 `tests/` 파일:줄이 검사 명령(`node --test`)에서 지금 본다.

- 레일이 `.rail/check` 를 통째로 돌리는 곳은 없다: 검사 명령 `node --test` 는 점 폴더를 돌지 않고, verify(T-03~T-07)·훅(guard-tests·stop-check)도 `.rail/check` 를 돌리지 않는다. 고침 지시서가 step 폴더를 `node --test '.rail/check/<step>/*.test.mjs'` 로 돌릴 때만 들므로, 그때는 아래 파일을 빼고 파일 이름을 적어 돌린다.

## 상주 실행 꺼짐 (주인 결정 2026-12-10, `mab js --keep` 은 `feature_off`, 설계는 docs/NEXT.md)

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-4/resident-edge.test.mjs` | 상주 실행의 어긴 경우(로그인한 탭 묶기 등) | 상주 실행이 아예 안 뜸: `tests/m12-audit2-resident-off.test.mjs:29-30`(`--keep`·`--list`·`--stop` 앱 없이도 종료 2·`[feature_off]`), `:41`(resident.mjs 없음), `:44`(아무 파일도 띄우지 않음), `tests/m12-4-parse.test.mjs:7`(해석 단계 거절) |
| `M12-8/a-resident-recheck.test.mjs` | 묶인 요청의 엄격·공간 재검사, `--label` 대조 | 묶인 요청은 무엇이든 엔진 0·탭 쓰기 0·`feature_off`: `tests/m12-audit2-resident-off.test.mjs:70-71`, 대조 `:81`. `--label` 단언(상주와 무관, 감사3 #7 로 되살림): 자물쇠 기다리는 사이 엄격·사람 차례로 바뀌면 엔진 0·label 0 `tests/m12-audit3-label-recheck.test.mjs:40`, 표시 직전 관문 기다리는 사이 바뀌면 label 0 `:62`, 대조 `:35`. 찾기 꼴 엄격: `tests/m12-audit-label-find-strict.test.mjs:31`·`:35` |
| `M12-8/b-resident-app-restart.test.mjs` | 앱이 다시 떠도 상주가 옛 변수로 이어짐 | 상주 프로세스가 없음: `tests/m12-audit2-resident-off.test.mjs:29-30`·`:41`·`:44` |
| `M12-8/b-resident-var-hoist.test.mjs` | 변환기의 `var` 놓침 | 변환기가 없음(resident.mjs 지움): `tests/m12-audit2-resident-off.test.mjs:41`·`:44` |
| `M12-audit/a-resident-bind-direct.test.mjs` | 묶인 요청의 prompt 글·pick 넣기 직전 재검사 | 묶인 요청은 입구에서 `feature_off`: `tests/m12-audit2-resident-off.test.mjs:70-71`, prompt 글(대화 상자 accept)·pick·space-finish 각각 엔진 0·탭 쓰기 0·`feature_off` `tests/m12-audit3-bind-ops.test.mjs:37`, 대조 `:47` (감사3 #7 로 더함) |
| `M12-audit/b-resident-swap-midcall.test.mjs` | 호출 도중 앱이 바뀌면 새 앱에 걸음 | 상주 프로세스가 없음: `tests/m12-audit2-resident-off.test.mjs:29-30`·`:44` |
| `M12-audit/b-resident-var-scope.test.mjs` | 블록 `var`·`let` 범위 | 변환기가 없음: `tests/m12-audit2-resident-off.test.mjs:41`·`:44` |

## s14 설계 변경 (주인 결정 2026-12-10 두 번: stop 은 신호 대신 제어 소켓·표지 주고받기, 셈은 mab 기록·끝나지 않은 호출은 셈 못 함, 감싸개·도우미는 자기 프로세스 묶음만 닫고 남의 것은 찾지 않음)

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-6/s14-orphan.test.mjs` | 감독 중단 뒤 띄운 앱이 남지 않음(정리 대상은 이 시험 것만) | `tests/m12-6-fix-orphan.test.mjs:23`(감독 묶음을 closeOwned 로 닫으면 감독이 띄운 앱도 남지 않음), `:69`(시작 실패 길도 묶음이 빈 뒤에만 임시 자리 지움). 남의 것: `tests/m12-audit2-orphan-marker.test.mjs:40`(정확한 표지를 가진 묶음 밖은 안 닫힘), `tests/m12-audit-orphan-late-owned.test.mjs:54`(표지·MAB_HOME 이 같아도 묶음 밖은 안 닫힘). 이 거울은 옛 표지 고르기(`processMentions`)로 정리하므로 돌리지 않는다 |
| `M12-8/b-stop-pid-verify.test.mjs` | 시작 시각 null 이면 신호 없음, 대조 "다 맞으면 신호" | 신호는 어떤 경우에도 0: `tests/m12-8-stop-pid-verify.test.mjs:17`(state pid 가 같은 표지·MAB_HOME 의 남의 프로세스여도 신호 0·남의 것 생존·통로 없으면 종료 1), 대조 `:34`(제어 소켓에 `{op:"stop",runId}` 1회·신호 0), `tests/m12-audit2-s14-stop-no-signal.test.mjs:22`·`:37` |
| `M12-8/b-s14-count-script.test.mjs` | js 대본 안 걸음을 못 세면 통과로 내지 않음 | `tests/m12-8-s14-count-script.test.mjs:28`, 대조 `:35` (기록 기준으로 바뀜, 이 거울은 아직 통과하나 옛 입력 꼴). 끝나지 않은 호출: `tests/m12-audit2-s14-cmd-record.test.mjs:85`, 대조 `:89` |
| `M12-8/b-orphan-only-descendants.test.mjs` | 자손도 처음 목록도 아닌 남의 Electron 은 정리 대상 아님 | `tests/m12-8-orphan-only-descendants.test.mjs:14`(넘긴 묶음만 닫고 같은 표지의 묶음 밖 대역은 생존), 대조 `:28`(우두머리·손자 모두 닫힘). 이 거울은 옛 `orphanTargets` 를 써서 이제 실패 |
| `M12-audit/b-stop-identity.test.mjs` | 명령 줄·실행 자리가 다르면 신호 없음, 대조 "다 맞으면 신호" | `tests/m12-audit-s14-resident-stop-identity.test.mjs:17`(같은 표지·MAB_HOME 의 남의 프로세스 둘이 pid 자리에 있어도 신호 0·생존·종료 1), 대조 `:28`(요청 1회·신호 0), `:35`(다른 s14 폴더 소켓이면 요청 0), `:47`(표지가 다른 감독의 ok 는 끝난 것 아님) |
| `M12-audit/b-s14-js-anywhere.test.mjs` | 성공한 js 줄이 있으면 통과 아님, 대조 "js 없으면 통과" | `tests/m12-audit-s14-js-anywhere.test.mjs:21`·`:26`(인자를 다시 읽지 않고 mab 기록 name 으로), `:32`(맞는 기록이 없는 줄은 셈 못 함), 대조 `:41`. `tests/m12-audit2-s14-cmd-record.test.mjs:35`·`:66`·`:71`·`:85` |
| `M12-audit/b-orphan-late-owned.test.mjs` | 늦게 뜬 이 시험 소유 앱은 들고 남의 앱은 빠짐 | `tests/m12-audit-orphan-late-owned.test.mjs:23`(부모를 잃은 손자도 같은 묶음이라 닫힘, 묶음 밖은 그대로), `:44`(숫자 pid·빈 목록은 아무것도 안 닫음), `:54`(환경·MAB_HOME·표지가 같아도 묶음 밖은 안 닫힘) |
| `M12-audit2/b-s14-stop-no-signal.test.mjs` | stop 은 신호 대신 제어 소켓 `{op:"stop"}` | 요청에 runId 를 실음: `tests/m12-audit2-s14-stop-no-signal.test.mjs:22`(신호·ps 0), `:28`(`{op:"stop",runId}` 1회), `:37`(통로 없음 → 종료 1), `:44`(감독 답에 남은 묶음 수 없음·1 이상이면 통과 아님) |
| `M12-audit2/c-orphan-marker.test.mjs` | 고아 정리는 정확한 실행 표지로만 | 표지로 고르지 않고 묶음만: `tests/m12-audit2-orphan-marker.test.mjs:21`(옛 표지 고르기 이름 없음), `:25`·`:29`(controlReply runId 정확 일치), `:34`(비슷한 runId 의 ok 는 끝난 것 아님), `:40`(정확한 표지의 묶음 밖은 안 닫힘) |

- 앞서 적었던 "`M12-audit2/c-orphan-marker.test.mjs:56` 거울 반쪽" 은 그 파일 전체가 위 줄로 물러나 따로 두지 않는다.

## 주인 없음 되찾기 꺼짐 (주인 결정 2026-12-10, 끝냄 되찾기만 남음, 설계는 docs/NEXT.md)

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-audit2/b-reclaim-human-activity.test.mjs` | 사람 차례가 어떻게 끝나도 공간의 마지막 사람 활동 시각이 적힘 | 시각 기록 자체가 없고 어떤 길로도 목록에 안 오름: `tests/m12-audit2-reclaim-human-activity.test.mjs:19`, (가)~(라) `:25`·`:33`·`:38`·`:45`, 대조 `:51`. 재현 `.rail/check/M12-audit3b/f-reclaim-idle-off.test.mjs` |
| `M12-8/a-reclaim-dialog-unsampled.test.mjs` | 대화 상자·사람 차례가 조회 없이 닫혀도 곧바로 만료되지 않음 | `tests/m12-8-reclaim-dialog-unsampled.test.mjs:11`·`:17`(곧바로도 한도 뒤에도 목록에 없음) |
| `M12-audit/a-reclaim-closed-waiter.test.mjs` | 막 닫힌 탭이 있으면 남은 탭은 곧바로 안 나옴 | `tests/m12-audit-reclaim-closed-waiter.test.mjs:16`·`:21`·`:30`(나오지 않음) |
| `M12-audit/a-reclaim-ownerless-kept.test.mjs` | 되찾은 탭이 다시 주인 없이 남으면 또 되찾음 | 끝냄 길로: `tests/m12-audit-reclaim-ownerless-kept.test.mjs:11`(다시 finish --keep 하면 또 "끝냄", 오래 남아도 주인 없음으로는 안 나옴), 사람 탭 제외 대조 `:23` |
| `M12-8/a-gate-raw-marker.test.mjs` | 앱이 싼 긴 글만 80자로 잘리고 쪽 원본의 표지 글은 안 잘림 | 대조(80자 자르기)만 주인 없음 목록 제목을 써서 실패, 같은 단언은 끝냄 목록 제목으로 `tests/m12-8-gate-raw-marker.test.mjs:19`. 나머지 관문·가림 단언은 그대로 `:28`·`:33`·`:38`·`:43`·`:48` |

- 주인 없음 끄기로 고친 tests 의 "옛 기대 → 새 기대" 와 옮긴 단언 목록: 작업자 보고(감사4 지시서에 붙임).
