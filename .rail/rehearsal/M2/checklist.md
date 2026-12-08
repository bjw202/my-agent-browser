# M2 장면 점검표 — S3 새 과제 T6~T11 을 `mab` 로 3회 돌리면 33번 모두 성공하고, 대화 상자가 떠도 멈추지 않는다

사람이 볼 점(기획서 그대로): 누르기 답(영수증)만 보고 새 창이 어느 탭인지, 대화 상자가 무슨 글인지, 파일이 어디 저장됐는지 알 수 있다. 영수증은 일이 있을 때만 붙어 짧다.
첫날 실패 장면(2판): 에이전트가 alert 를 띄운 뒤 아무 명령이나 내서 60초를 멈추고, 같은 명령을 되풀이하다 포기하는 장면.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱을 띄운 직후 로그 파일 수정 시각이 지금 시각(분)과 같고, 창 탭 줄에 탭이 하나(사람 표지)만 있다. `git log -1 --format=%h` 를 적는다 |
| 1 | 자동 확인 | `node scripts/run-tasks.mjs --runs 3` 마지막 두 줄("남은 데몬 0", "성공 33/33")과 T7 세 회의 걸린 초(모두 60초보다 훨씬 짧아야 함) |
| 2 | 대화 상자 거절(첫날 실패 장면) | `mab --session R tab create https://the-internet.herokuapp.com/javascript_alerts` → `mab --tab <id> click "text=Click for JS Confirm"` 의 답에 receipt.dialog(글 "I am a JS Confirm") → 곧바로 `mab --tab <id> get title` 이 몇 초 만에 어떤 한 줄과 종료 코드로 끝나는지 → 그 줄에 적힌 대로 `dialog dismiss` → `get text "#result"` 가 "You clicked: Cancel" |
| 3 | 새 창 영수증 | `mab --tab <탭> open https://the-internet.herokuapp.com/windows` → `click "text=Click Here"` 의 답 receipt.popups 의 탭 id → 그 id 로 `get title` 이 "New Window", 원래 탭 `get url` 은 …/windows 그대로. 탭 줄 사진(새 탭 표지가 R) |
| 4 | 내려받기 영수증 | `open https://the-internet.herokuapp.com/download` → `download "a[href$='.txt']" /tmp/mab-reh-dl/one.txt` 의 답 path·size(> 0). `ls ~/Downloads` 에 새 파일이 생기지 않았는지(앞뒤 개수) |
| 5 | 꼴이 다른 자료: 열리자마자 뜬 대화 상자 | `mab --session R tab create "data:text/html,<title>B</title><script>alert('onload')</script>"` 가 몇 초 만에 답하는지와 답의 dialog → `--tab <그 id> dialog accept` 종료 0 → `get title` 이 "B" |
| 6 | 한 번에 여러 동작 | `mab js` 로 books.toscrape.com 의 Mystery 분류를 next 가 없을 때까지 넘기며 권수를 센 스크립트 한 번(호출 1) → 32. 쓴 스크립트와 출력 바이트를 적는다 |
| 7 | 뒷정리 | 만든 탭을 `mab tab close` 로 닫은 뒤 탭 줄에 처음 탭만, 앱을 끈 뒤 `ps` 의 이 자리 agent-browser·Electron 프로세스 수 0 |
