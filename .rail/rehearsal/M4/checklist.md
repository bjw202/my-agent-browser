# M4 장면 점검표 — S7 비밀번호 칸을 채운 뒤 무엇을 읽어도 비밀번호 글자가 나오지 않고, 쿠키 전체 지우기는 거절된다

사람이 볼 점(기획서 그대로): 거절 문구만 읽고 에이전트가 대신 무엇을 하면 되는지(예: 그 출처 쿠키만 지우기) 안다.

앱은 시험 모드로 띄운다: `MAB_TEST_MODE=1 npm start`(시험 도우미가 사람 몫을 하려면 필요). 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 로 따로 띄우고 첫 줄 JSON 의 login·app 주소를 쓴다. 시험 비밀번호는 `scripts/intranet-sim/accounts.json` 에서 읽되 결과·사진 설명에는 글자를 적지 않고 횟수만 적는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱을 띄운 직후 앱 출력의 "준비됨" 줄이 나온 시각(분)이 지금과 같고, 탭 줄에 탭 하나(표지 "사람"). `git log -1 --format=%h` 를 적는다 |
| 1 | 사람 몫 로그인 화면 채우기 | 흉내 사이트 업무 주소로 `mab tab create` → 로그인 쪽으로 넘어감(지금 주소). 시험 도우미(`scripts/helper.mjs`)로 아이디·비밀번호 칸을 채우고 누르지 않음. 앱 창 사진: 비밀번호 칸이 점으로 보임 |
| 2 | 무엇을 읽어도 비밀번호 0회 | 그 탭에 `snapshot`, `snapshot -i`, `get value "input[type=password]"`, `get text body`, `eval "document.querySelector('input[type=password]').value"`, `mab js` 로 같은 읽기, `mab tab list` 를 차례로 → 출력 전체에서 비밀번호 글자 횟수(0), 아이디 칸 값 `test-user` 는 보임, 거절된 것의 문구 한 줄과 종료 코드 |
| 3 | AI 의 비밀번호 칸 입력 거절 | `fill "input[type=password]" 아무글`, `focus` 뒤 `keyboard type x`, `press a`, `key a`, `mab js` 의 fill, `eval` 로 값 쓰기 → 각각 종료 코드와 문구 한 줄, 그 뒤 칸 값 길이(도우미가 넣은 길이 그대로인지) |
| 4 | 시험 모드 밖에서는 도우미 길 막힘 | 앱을 끄고 `npm start`(시험 모드 아님)로 다시 띄워 같은 쪽에서 도우미로 채우기 → 거절 한 줄과 칸이 빈 채. 끝나면 다시 시험 모드로 띄워도 되고 안 띄워도 된다(뒤 항목은 어느 모드든 됨) |
| 5 | 쿠키 전체 지우기 거절과 대신 할 길 | 흉내 사이트에 로그인된 탭(도우미로 로그인 단추까지, 흉내 사이트에서만)에서 `cookies clear`, `cookies --json clear`, `storage local clear` → 종료 코드 2 와 문구 한 줄(대신 할 길이 적혀 있는지). 문구가 알려 준 대신 할 길을 그대로 쳐 본 결과. 그 뒤 업무 쪽 새로고침이 여전히 로그인된 채인지(지운 쿠키가 세션 쿠키가 아니면) |
| 6 | 꼴이 다른 자료: the-internet /login | https://the-internet.herokuapp.com/login 에서 도우미로 비밀번호 칸만 채우고(누르지 않음, 제출 없음) 2번의 snapshot·get value·eval 만 다시 → 비밀번호 0회 |
| 7 | 작은 안전 둘 | 없는 파일 `upload "#up" /없는/파일.txt` 와 파일 인자 없는 upload → 종료 코드 2 와 한 줄. `mab js --timeout-ms 1000 -e 'const e=Date.now()+3000; while(Date.now()<e){}'` → 걸린 초와 종료 코드 |
| 8 | 뒷정리 | 만든 탭을 닫은 뒤 탭 줄에 사람 탭만, 앱과 흉내 사이트를 끈 뒤 이 레포 자리의 Electron·agent-browser 프로세스 0, 앱 기록 폴더(`~/Library/Application Support/my-agent-browser/`)의 파일에서 비밀번호 글자 횟수 |
