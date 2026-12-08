# M6 장면 점검표 — S9 세션이 1분이면 풀리는 사내 흉내 사이트에서 에이전트가 10분짜리 일을 하면, 풀릴 때마다 "사람 차례"가 뜨고 사람이 로그인해 "다 했음"을 누르면 하던 쪽부터 이어 해 끝까지 간다

사람이 볼 점(기획서 그대로): 풀리면 창이 앞으로 오고, 그 탭이 로그인 화면을 띄운 채 탭 줄에 "사람 차례 — 로그인 후 다 했음" 띠와 단추가 보인다. 사람은 로그인하고 단추 하나만 누르면 된다.

앱은 주인 앱 자리와 섞이지 않게 임시 자리로, 시험 모드(조용함)로 띄운다: 임시 폴더 둘을 만들어 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/.bin/electron .` 를 백그라운드로(pid 를 적는다, 앱 출력은 임시 자리의 파일로). `mab`(`node bin/mab.mjs`)도 같은 환경 변수로 부른다. 조용한 모드라 창은 앞으로 오지 않는다(주인 키보드 포커스 규칙) — "창이 앞으로 온다"는 앱 출력의 사람 차례 줄과 앞 앱 이름이 바뀌지 않음으로 대신 본다. 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 를 표준 입력을 열어 둔 채 따로 띄우고(첫 줄 JSON 의 login·app 주소), 표준 입력에 `expire`(세션 끝내기)·`mode 꼴`(redirect|frame|alert|same200)을 쓴다. 사람 몫(로그인·"다 했음"·기본 인증 글자)은 시험 도우미(`scripts/helper.mjs` 의 `login`·`done`·`basicAuth`, 흉내 사이트 accounts.json 의 가짜 계정)로 한다. 비밀번호 글자는 결과·사진 설명에 적지 않고 횟수만 적는다. 사진은 창 번호로 앱 창만(`screencapture -l 창번호 -o`). 앞 앱 이름(`osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'`)을 시작 전·항목 5 뒤·끝에 적는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱 출력의 "준비됨" 줄이 나온 시각(분)이 지금과 같고, 탭 줄에 탭 하나. `git log -1 --format=%h` 를 적는다. 시작 전 앞 앱 이름 |
| 1 | 처음 연 쪽이 곧바로 로그인 쪽이어도 사람 차례 | 업무 주소(`app/`)로 `mab tab create` → 답의 영수증 `loggedOut` 낱말, `mab tab list` 의 그 탭 사람 차례, 앱 출력의 "사람 차례: …" 줄. 띠("사람 차례 — 로그인 후 다 했음", "다 했음"·"그대로 넘기기")가 보이는 앱 창 사진 |
| 2 | 사람이 로그인하고 "다 했음" → wait-human 이 풀리기 전 주소를 담아 돌아옴 | 다른 셸에서 `mab --tab 그탭 wait-human` 을 먼저 걸고, 도우미 login → done. wait-human 이 돌아오기까지 걸린 초, 답의 waited·before, 그 탭 `get title` "업무 첫 화면", 띠가 사라진 앱 창 사진 |
| 3 | 위 주소가 로그인 쪽으로 튕김(redirect) | `/list`·`/item/1` 을 읽은 뒤 흉내 사이트에 `expire` → `open app/item/2` 의 영수증 `loggedOut` 낱말과 걸린 초 → `click body` 의 답 한 줄 그대로와 종료 코드(1, "사람 차례입니다 … wait-human") → `get title` 은 성공(읽기는 됨). 도우미 login·done 뒤 `open app/item/2` 의 본문에 "시험용 내용 2" |
| 4 | 프레임 하나에만 로그인 칸(frame) | `mode frame` 뒤 `expire` → `open app/frames` 영수증 `loggedOut` 낱말, 띠가 보이는 앱 창 사진. 사람 몫으로 풂(도우미가 프레임 안 칸을 못 채우면 그 사실을 적고 로그인 쪽을 창 전체로 열어 로그인) |
| 5 | "세션이 끝났습니다" alert 뒤 이동(alert) | `mode alert` 뒤 `expire` → `open app/list` 의 답(영수증 dialog 와 그 글), `dialog accept` 의 영수증 `loggedOut` 낱말, 그 뒤 동작 하나가 `human_turn`. 사람 몫으로 풂. 앞 앱 이름 |
| 6 | 주소는 그대로인데 200 으로 로그인 칸(same200) | `mode same200` 뒤 `expire` → `open app/list` 영수증 `loggedOut` 낱말, 지금 주소가 `/list` 그대로. 사람 몫으로 풂 |
| 7 | AI 는 로그인하지 않음 | 로그인 쪽(풀린 탭 또는 `login/login`)에서 `fill 'input[type=password]' 아무글` 의 답 코드(`secret_input`)와 종료 코드, `click` 의 `human_turn`, 비밀번호 칸 값이 바뀌지 않음 |
| 8 | HTTP 기본 인증도 사람 차례(T21) | `mab tab create --url app/basic/` → 영수증 `loggedOut` 낱말, 띠의 아이디·비밀번호 칸이 보이는 앱 창 사진(칸은 비운 채), 그 탭 `get title`·`get count input`·`snapshot` 의 답과 걸린 초(5초 안), 에이전트 답 어디에도 탭 줄 칸이 없음. 도우미 basicAuth → done → `get title` "기본 인증 쪽". 넣은 글자가 앱 출력·mab 답에 나온 횟수(0) |
| 9 | 짧은 긴 시험 | 같은 앱에서 `node scripts/long-run.mjs --session-sec 3 --minutes 0.5` 의 마지막 세 줄과 종료 코드(풀림 꼴 넷이 다 안 나오면 1 이 맞음 — 그때는 그 줄을 그대로 적는다) |
| 10 | 주인 시연 안내대로 됨 | `docs/demo-M6.md` 의 3~7 단계를 같은 앱·흉내 사이트로 그대로 따라 해(사람 몫만 도우미로) 각 단계의 "볼 것"이 맞는지 단계마다 한 줄. 안내 글과 다른 곳(명령·답 모양·문구)을 적는다 |
| 11 | 뒷정리와 주인 키보드 | 앱·흉내 사이트 종료 뒤 이 레포 자리의 Electron·agent-browser·intranet-sim 프로세스 0, 이 앱 엔진 데몬 0, 앞 앱 이름 시작 전·항목 5 뒤·끝이 같음, 주인 앱 자리(`~/Library/Application Support/my-agent-browser/`)를 이번에 건드리지 않음, 임시 자리 지움 |
