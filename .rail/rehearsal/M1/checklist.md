# M1 장면 점검표 — S2 작업자 둘이 동시에 각자 탭을 쓰면 서로의 탭을 읽거나 누르지 않는다

사람이 볼 점(기획서 그대로): 오류 문구만 보고 에이전트가 무엇을 고쳐 다시 내야 하는지 알 수 있다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | `npm start` 직후 로그 파일 수정 시각이 지금 시각(분)과 같고, 창 탭 줄에 탭이 하나(빈 탭 t1)만 있다. `git log -1 --format=%h` 를 적는다 |
| 1 | 자동 확인 | `node scripts/mix-test.mjs` 마지막 두 줄("작업자 2 × 20회 … 실패 0, 남은 데몬 0", "섞임 0") |
| 2 | 판정 보고 재현: 탭 없이 읽기 | 터미널 둘에서 `mab --session A tab create --url https://quotes.toscrape.com/`, `mab --session B tab create --url https://books.toscrape.com/` 를 연 뒤(탭 줄 사진: 두 탭과 표지 A·B), `mab get title` → 출력 글자 그대로와 종료 코드(2) |
| 3 | 오류 문구만 보고 고치기 | 2번 문구에 적힌 대로 `mab tab list` 를 쳐서 A 탭 id 를 찾고 `mab --tab <A id> get title` → "Quotes to Scrape". B 도 → "All products \| Books to Scrape - Sandbox" |
| 4 | 사람이 B 탭을 앞에 둬도 A 명령은 A 탭에서 | 탭 줄에서 B 탭을 마우스로 눌러 앞에 둔 뒤 `mab --tab <A id> click "li.next a"` 와 `get url` → ".../page/2/". 창 사진에는 B 가 앞에, A 탭 제목은 그대로 |
| 5 | 꼴이 다른 자료: 빈 --tab | `mab --tab "" get title` 와 `mab get title --tab` → 각각 출력 한 줄과 종료 코드(2) |
| 6 | 탭 없이 되는 명령 | `mab tab list` 종료 0, `mab tab create --url https://httpbin.org/forms/post` 종료 0(제출 안 함) |
| 7 | 뒷정리 | 2·6번에서 만든 탭을 `mab tab close` 로 닫은 뒤 탭 줄에 t1 만, `ps` 의 agent-browser 프로세스 수 |
