# M7 장면 점검표 — S7·S8·S9 를 고친 검사로 다시 (보안 보강, D-18 로그인한 탭 엄격 모드)

장면(기획서 그대로): S7 비밀번호 칸을 채운 뒤 무엇을 읽어도 비밀번호 글자가 나오지 않고, 쿠키 전체 지우기는 거절된다 · S8 사람이 사내 흉내 사이트에 한 번 로그인하고 앱을 껐다 켜면, 에이전트가 연 새 탭이 로그인 화면 없이 업무 쪽으로 들어간다 · S9 세션이 1분이면 풀리는 사내 흉내 사이트에서 에이전트가 10분짜리 일을 하면, 풀릴 때마다 "사람 차례"가 뜨고 사람이 로그인해 "다 했음"을 누르면 하던 쪽부터 이어 해 끝까지 간다.
사람이 볼 점(S8): 아침에 한 번 로그인하면 앱을 다시 켜도 다시 로그인하라는 화면이 뜨지 않는다. 주인 결정(2026-12-09): 지은 비밀 막기(D-10·D-18)는 그대로, 더 넓히지 않음.

앱은 임시 자리·시험 모드(조용함)로: 임시 폴더 둘을 만들어 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로(pid 를 적고 앱 출력은 임시 자리 파일로, 출력에 "키체인: 흉내"). HOME 은 바꾸지 않는다. `mab`(`node bin/mab.mjs`)도 같은 환경 변수로. 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 를 표준 입력을 열어 둔 채 따로(첫 줄 JSON 의 login·app 주소, 표준 입력 `expire`·`mode 꼴`). 사람 몫(로그인·"다 했음")은 시험 도우미(`scripts/helper.mjs`, accounts.json 가짜 계정). 비밀번호·쿠키 값·표 값 글자는 결과에 적지 않고 횟수만. 사진은 창 번호로 앱 창만(`screencapture -l 창번호 -o`). 앞 앱 이름을 시작 전·항목 8 뒤·끝에 적는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱 출력 "준비됨" 줄이 나온 시각(분)이 지금과 같음, `git log -1 --format=%h`, 탭 줄에 탭 하나, 시작 전 앞 앱 이름 |
| 1 | (S7) 비밀번호 칸을 채운 뒤 무엇을 읽어도 글자 0 | 흉내 사이트 로그인 쪽 탭에서 도우미로 비밀번호 칸을 채운 뒤(시험 모드 길) `snapshot`·`get value 'input[type=password]'`·`tab list`·`eval document.title` 의 답: 비밀번호 글자 출현 0회, get value 와 eval 의 거절 코드 각각(코드 낱말 그대로), 칸에 든 글자 수(가린 글자 수). 앱 창 사진 |
| 2 | (S7) AI 의 비밀번호 칸 입력 거절 | 같은 탭에서 `fill`·`type`·`press` 로 비밀번호 칸에 넣기 → 거절(답 코드 `secret_input` 또는 사람 차례 탭이면 `human_turn`, D-18 거절 차례)과 종료 코드(1), 칸 값이 바뀌지 않음 |
| 3 | (S7) 쿠키·저장소 전체 지우기 거절 | `cookies clear`, `storage local clear` 의 답 한 줄과 종료 코드(2) |
| 4 | (S7 고침) 로그인 안 한 탭에서 쿠키·저장소는 이름만 | 흉내 사이트가 아닌 다른 로컬 쪽(예: `python3 -m http.server` 나 도우미가 띄운 평범한 쪽, localStorage 에 합성 값 하나) 탭에서 `cookies`·`storage local` 의 답: 이름은 보이고 값 자리는 가림 글자, 합성 값 출현 0회. 같은 탭 `eval 1+41` 은 42(평상시 쪽은 그대로 — 꼴이 다른 자료) |
| 5 | (D-18) 로그인한 탭은 엄격 | 도우미 로그인 뒤 업무 쪽 탭: `tab list` 의 그 탭에 `strict` 표시, `eval 1+1`·`get html body`·`cookies` 의 답 코드(`strict_tab`)와 종료 코드(1), `snapshot`·`get text body`·`click` 은 성공. 탭 줄 사진(strict 표시가 보이면) |
| 6 | (S7 고침) 시험 도우미는 시험 자리에서만 | 위 앱과 따로 `MAB_TEST_AS_OWNER_HOME=1` 을 더해 띄운 두 번째 시험 앱(다른 임시 자리)에 도우미 표지 요청 하나 → 거절 코드. 앱 출력의 "시험 모드를 켜지 않음" 줄 유무. 두 번째 앱은 곧바로 그 pid 로 닫는다 |
| 7 | (S8) 껐다 켜도 로그인 없이 업무 쪽 | 첫 앱에서 로그인한 채 그 pid 로 끔(SIGTERM) → 같은 임시 자리로 다시 띄움 → `mab tab create` 업무 주소의 답 주소와 `get title`("업무 첫 화면"), 앱 출력의 "되살리지 못한 쿠키" 줄(있으면 개수), 끈 뒤 엔진 소켓 폴더의 `.target`·`.stream` 파일 수(0) |
| 8 | (S9 고침) 손으로 넘기기·되찾기 | `mab --tab 그탭 handoff "확인 부탁"` → 띠에 메모가 보이는 앱 창 사진, `wait-human` 을 걸고 `takeover` → 답과 wait-human 이 돌아온 모양. 그다음 흉내 사이트 `expire` 로 풀린 탭(사람 차례)에 `takeover` → 거절 한 줄. 사람 차례 탭에 없는 명령(`mab --tab 그탭 nope`) → 쓰는 법 오류(종료 코드 2). 앞 앱 이름 |
| 9 | (S9·첫날 실패 3판) 짧은 긴 시험 | 같은 앱에서 `node scripts/long-run.mjs --session-sec 5 --minutes 1` 의 마지막 줄과 종료 코드: 끝 1/1, 풀림 알아챔 N/N, 헛걸음 0, AI 로그인 시도 0, 도우미 우회 0, 서버 기록으로 센 풀림 꼴(frame 포함 여부) |
| 10 | (첫날 실패 1판) 앱이 꺼져 있을 때 | 앱을 모두 끈 뒤 같은 환경 변수로 `mab tab list` → 답 한 줄 그대로와 종료 코드(3) |
| 11 | (감사 ⑦) 사진 장수 | 이번 리허설에서 찍은 앱 창 사진 장수와 사진 없는 항목 번호(글 출력으로 대신한 까닭) |
| 12 | 뒷정리와 주인 키보드 | 이 레포 자리의 Electron·agent-browser·intranet-sim 프로세스 0, 이 앱 엔진 데몬 0, 앞 앱 이름 시작 전·항목 8 뒤·끝이 같음, 주인 앱 자리(`~/Library/Application Support/my-agent-browser/`)를 건드리지 않음, 운영체제 창 0, 임시 자리 지움 |
