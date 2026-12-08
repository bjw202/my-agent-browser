# M0 장면 점검표 — S1 `mab` 로 T1~T5 를 3회 돌리면 15번 모두 성공이 보인다

사람이 볼 점(기획서 그대로): 창의 탭 줄에 에이전트가 연 탭이 보이고, 사람이 그 탭을 눌러 봐도 에이전트 명령이 계속 그 탭에서 돈다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | `npm start` 직후 로그의 "[mab] 준비됨" 시각이 지금 시각(분)과 같고, 창 탭 줄에 탭이 하나(빈 탭 t1)만 있다. `git log -1 --format=%h` 를 적는다 |
| 1 | 자동 확인 | `node scripts/run-tasks.mjs --runs 3` 마지막 두 줄 "남은 데몬 0", "성공 15/15" |
| 2 | 탭 줄에 에이전트 탭이 보인다 | `node bin/mab.mjs --session rehearsal tab create --url https://quotes.toscrape.com/` 의 id. 탭 줄에 제목 "Quotes to Scrape" 와 표지 "rehearsal" 이 보이는 창 사진 |
| 3 | 사람이 다른 탭을 눌러도 명령은 그 탭에서 | 탭 줄에서 t1(빈 탭)을 마우스로 눌러 앞으로 가져온 뒤 `mab --tab <2번 id> get title` → "Quotes to Scrape", `click "li.next a"` 뒤 `get url` → ".../page/2/". 창 사진에는 t1 이 앞에 있다 |
| 4 | 꼴이 다른 자료: 없는 탭 | `mab --tab t99 get title` → 한 줄 오류("탭 t99 가 없습니다 …"), 종료 코드 1 |
| 5 | 안전: 주소를 내보내지 않음 | `mab --tab <2번 id> get cdp-url` → "조종 주소는 mab 밖으로 내보내지 않습니다", 종료 코드 2 |
| 6 | 탭 줄의 × 로 닫으면 데몬도 닫힘 | 2번 탭을 탭 줄 × 로 닫은 뒤 `mab tab list` 에 그 id 가 없고, `ps` 에 agent-browser 프로세스 수(닫기 전 → 뒤) |
| 7 | 빈 상태: 앱이 꺼져 있을 때 | 앱을 끈 뒤 `mab tab list` → "앱이 꺼져 있습니다 … npm start …" 한 줄, 종료 코드 3. `ps` 의 agent-browser 0 |
