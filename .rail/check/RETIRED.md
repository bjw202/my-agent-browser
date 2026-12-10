# 물러난 재현 (이번 판)

아래 재현 파일은 그때 찾은 결함의 기록이라 지우지 않고 둔다(조정자 판정 2026-12-10, msg_6ea6fe43800f). 지금 코드에서는 돌리지 않는다(돌리면 실패하는 것이 맞다). 같은 뜻은 오른쪽 `tests/` 파일:줄이 검사 명령(`node --test`)에서 지금 본다.

- 레일이 `.rail/check` 를 통째로 돌리는 곳은 없다: 검사 명령 `node --test` 는 점 폴더를 돌지 않고, verify(T-03~T-07)·훅(guard-tests·stop-check)도 `.rail/check` 를 돌리지 않는다. 고침 지시서가 step 폴더를 `node --test '.rail/check/<step>/*.test.mjs'` 로 돌릴 때만 들므로, 그때는 아래 파일을 빼고 파일 이름을 적어 돌린다.

## 상주 실행 꺼짐 (주인 결정 2026-12-10, `mab js --keep` 은 `feature_off`, 설계는 docs/NEXT.md)

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-4/resident-edge.test.mjs` | 상주 실행의 어긴 경우(로그인한 탭 묶기 등) | 상주 실행이 아예 안 뜸: `tests/m12-audit2-resident-off.test.mjs:29-30`(`--keep`·`--list`·`--stop` 앱 없이도 종료 2·`[feature_off]`), `:41`(resident.mjs 없음), `:44`(아무 파일도 띄우지 않음), `tests/m12-4-parse.test.mjs:7`(해석 단계 거절) |
| `M12-8/a-resident-recheck.test.mjs` | 묶인 요청의 엄격·공간 재검사, `--label` 대조 | 묶인 요청은 무엇이든 엔진 0·탭 쓰기 0·`feature_off`: `tests/m12-audit2-resident-off.test.mjs:70-71`, 대조 `:81`. `--label` 이 기다리는 사이 엄격해지면 엔진 0: `tests/m12-audit-label-find-strict.test.mjs:31`·`:35` |
| `M12-8/b-resident-app-restart.test.mjs` | 앱이 다시 떠도 상주가 옛 변수로 이어짐 | 상주 프로세스가 없음: `tests/m12-audit2-resident-off.test.mjs:29-30`·`:41`·`:44` |
| `M12-8/b-resident-var-hoist.test.mjs` | 변환기의 `var` 놓침 | 변환기가 없음(resident.mjs 지움): `tests/m12-audit2-resident-off.test.mjs:41`·`:44` |
| `M12-audit/a-resident-bind-direct.test.mjs` | 묶인 요청의 prompt 글·pick 넣기 직전 재검사 | 묶인 요청은 입구에서 `feature_off`(prompt·pick 포함 무엇이든): `tests/m12-audit2-resident-off.test.mjs:70-71` |
| `M12-audit/b-resident-swap-midcall.test.mjs` | 호출 도중 앱이 바뀌면 새 앱에 걸음 | 상주 프로세스가 없음: `tests/m12-audit2-resident-off.test.mjs:29-30`·`:44` |
| `M12-audit/b-resident-var-scope.test.mjs` | 블록 `var`·`let` 범위 | 변환기가 없음: `tests/m12-audit2-resident-off.test.mjs:41`·`:44` |

## s14 설계 변경 (주인 결정 2026-12-10: stop 은 신호 대신 제어 소켓, 셈은 mab 기록, 고아 소유는 실행 표지)

| 물러난 재현 | 그때 본 것 | 같은 뜻을 지금 보는 곳 |
|---|---|---|
| `M12-6/s14-orphan.test.mjs` | 감독 중단 뒤 띄운 앱이 남지 않음(정리 대상은 이 시험 것만) | `tests/m12-6-fix-orphan.test.mjs:18`(같은 시험, 정리 소유는 `:35` ownedBy `processHasRunMarker(pid, runId)` — 표지가 정확히 같을 때만). 표지 판정: `tests/m12-audit2-orphan-marker.test.mjs:27`·`:31`·`:48`. 이 거울은 옛 접두사 꼴(`processMentions`)로 정리하므로 돌리지 않는다 |
| `M12-8/b-stop-pid-verify.test.mjs` | 시작 시각 null 이면 신호 없음, 대조 "다 맞으면 신호" | 신호는 어떤 경우에도 0: `tests/m12-8-stop-pid-verify.test.mjs:58`(시작 시각 null·통로 없음 → 신호 0·아무것도 안 끝냄·종료 1), `:65`(대조: 제어 소켓에 요청 1회·신호 0), `tests/m12-audit2-s14-stop-no-signal.test.mjs:74`·`:89` |
| `M12-8/b-s14-count-script.test.mjs` | js 대본 안 걸음을 못 세면 통과로 내지 않음 | `tests/m12-8-s14-count-script.test.mjs:28`, 대조 `:35` (기록 기준으로 바뀜, 이 거울은 아직 통과하나 옛 입력 꼴) |
| `M12-8/b-orphan-only-descendants.test.mjs` | 자손도 처음 목록도 아닌 남의 Electron 은 정리 대상 아님 | `tests/m12-8-orphan-only-descendants.test.mjs:32`, 대조 `:39` (이 거울은 아직 통과) |
| `M12-audit/b-stop-identity.test.mjs` | 명령 줄·실행 자리가 다르면 신호 없음, 대조 "다 맞으면 신호" | `tests/m12-audit-s14-resident-stop-identity.test.mjs:61`(역할 다른 pid 신호 0·통로 없으면 아무것도 안 끝냄), `:67`(다 맞아도 신호 0·이 폴더 소켓에 요청 1회), `:74`(다른 s14 폴더의 소켓이면 요청 0·신호 0·종료 1) |
| `M12-audit/b-s14-js-anywhere.test.mjs` | 성공한 js 줄이 있으면 통과 아님, 대조 "js 없으면 통과" | `tests/m12-audit-s14-js-anywhere.test.mjs:21`·`:26`(인자를 다시 읽지 않고 mab 기록 name 으로), `:32`(맞는 기록이 없는 줄은 셈 못 함), 대조 `:41`(줄마다 기록이 있어야 통과). `tests/m12-audit2-s14-cmd-record.test.mjs:34`·`:65`·`:70` |
| `M12-audit/b-orphan-late-owned.test.mjs` | 늦게 뜬 이 시험 소유 앱은 들고 남의 앱은 빠짐 | `tests/m12-audit-orphan-late-owned.test.mjs:22`·`:29`, 대조 `:39`, 새 꼴 `:45`(MAB_HOME 이 같아도 표지가 없거나 다르면 정리 대상 아님, 실제 자식) |

### 잠긴 재현 한 단언의 거울 반쪽
- `.rail/check/M12-audit2/c-orphan-marker.test.mjs:56` 은 두 고아 시험(`tests/m12-6-fix-orphan.test.mjs` 와 위의 물러난 `M12-6/s14-orphan.test.mjs`)이 `processHasRunMarker` 를 쓰는지 본다. 거울 쪽은 물러나 고치지 않으므로 그 단언은 실패가 맞다. tests 쪽 반쪽은 `tests/m12-audit2-orphan-marker.test.mjs:56` 이 보고 통과한다.
