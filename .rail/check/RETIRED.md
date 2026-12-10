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

(M12-audit2-fix-b 가 끝나면 채운다)
