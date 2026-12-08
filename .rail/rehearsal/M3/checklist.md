# M3 장면 점검표 — S4 ego-lite 와 견줌 · S5 처음 보는 에이전트가 mab skill 만으로 · S6 작업 공간 끝내면 결과 탭만, 사람 탭은 안 닫힘

사람이 볼 점(기획서 그대로): S4 표의 두 도구 스크립트가 같은 일을 하는지 `scripts/compare/` 에서 나란히 읽힌다. S5 `mab skill` 이 한 쪽에 읽히고, 예시를 그대로 따라 쳐도 된다. S6 탭 줄의 탭마다 주인(작업 공간 이름 / 사람)이 보인다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱을 띄운 직후 로그 파일 수정 시각이 지금 시각(분)과 같고, 탭 줄에 탭 하나(표지 "사람"). `git log -1 --format=%h` 를 적는다 |
| 1 | S6 작업 공간 한 바퀴 | `mab space create 일` → 답의 space·tab id → 그 탭에서 https://the-internet.herokuapp.com/windows 를 열고 `click "text=Click Here"`(영수증 popups 의 새 탭 id) → `mab tab create --url https://quotes.toscrape.com/ --space <s>` 로 탭 하나 더 → 탭 줄 사진(세 탭 모두 표지 "일") → `mab space finish <s> --keep <새 창 탭>` 의 답(closed·kept) → `mab tab list` 에 남은 탭과 그 탭의 openedBy("human"), 탭 줄 사진(표지 "사람") |
| 2 | 사람 탭 보호 | 처음 탭 t1(사람)에 `mab tab close t1` 와 `mab space create 둘` 뒤 `mab space finish <둘> --keep t1` → 각각 출력 한 줄과 종료 코드(2, "사람 탭입니다 … mab tab adopt") |
| 3 | 받아 쓰기·돌려주기 | `mab tab adopt t1 --space <둘>` → `mab space finish <둘>` 의 답에 returned [t1], t1 이 남음. 꼴이 다른 자료: `mab space finish s99` (없는 작업 공간) 출력 한 줄 |
| 4 | 스스로 닫히는 창 | 작업 공간 하나에서 windows 쪽 새 창을 열고 그 새 탭에 `eval "setTimeout(() => window.close(), 50); 1"` → 1초 뒤 `mab tab list` 가 오류 없이 나오고 그 탭이 없음 → `space finish` 정상 |
| 5 | S5 안내 | `mab skill | wc -c`(8KB 이하), 안내의 한 줄 명령 예시 하나를 골라 그대로 쳐 본 결과(종료 코드), `.rail/check/M3-4.json` 의 성공 수·재시도 합 |
| 6 | S4 비교 | `docs/plan/refs/compare-v2.md` 의 마지막 줄을 그대로 적고, `scripts/compare/mab/T7.js` 와 `scripts/compare/ego/T7.js` 를 나란히 읽어 같은 일을 하는지 한 줄. 무거운 비교는 다시 돌리지 않는다 |
| 7 | 뒷정리 | 만든 탭을 닫은 뒤 탭 줄에 사람 탭만, 앱을 끈 뒤 이 자리 Electron·agent-browser 프로세스 0 |
