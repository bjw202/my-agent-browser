# M11 장면 점검표 — S13 오류 하나만 보고 고쳐 다시 낸다

장면(기획서 그대로): S13 오류 하나만 보고 에이전트가 고쳐 다시 낸다: 오류에 코드와 상태가 붙고, 단축키·파일 고르기·목록 고르기가 운영체제와 상관없이 된다.
사람이 볼 점: 오류 문구가 한 줄로 읽히고, 다음에 칠 명령이 그대로 적혀 있다.
진짜 자료: the-internet `/javascript_alerts`·`/upload`(고르기만, 올리기 단추·제출 누르지 않음), 사내 흉내 사이트 `/m11/pick`(숨은 올리기)·`/m11/search`(옛 검색 화면)·`/m9/form`·`/m9/cellpw`(비밀번호 칸 쪽). 공개 사이트에 양식을 보내거나 파일을 올리지 않는다.

앱은 임시 자리·시험 모드(조용함)로: 임시 폴더 둘을 만들어 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로(pid 를 적고 앱 출력은 임시 자리 파일로, 출력에 "키체인: 흉내"). HOME 은 바꾸지 않는다. `mab`(`node bin/mab.mjs`)도 같은 환경 변수로. 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 를 따로 띄워 첫 줄 JSON 의 app 주소를 쓴다(로그인 쪽은 쓰지 않음). 파일 고르기에 넣을 파일은 임시 자리에 만든 작은 글 파일. 사진은 창 번호로 앱 창만(`screencapture -l 창번호 -o`) 또는 글 출력(.txt). 앞 앱 이름을 시작 전·항목 6 뒤·끝에 적는다. 운영체제 창 수는 JXA CGWindowList(tests/m11-4-*.test.mjs 꼴)로만 세고, System Events 창 세기는 쓰지 않는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱 출력 "준비됨" 줄이 나온 시각(분)이 지금과 같음, `git log -1 --format=%h`, 탭 줄에 탭 하나, 시작 전 앞 앱 이름 |
| 1 | (G47, 사람이 볼 점) 잘못된 인자 오류가 한 줄이고 다음에 칠 명령이 적혀 있음 | `mab --tab t1 click`(선택자 빠짐), `mab --tab t1 click "#b" --timeout --new-tab`(값 빠짐), `mab --tab t1 get text`(선택자 빠짐), `mab --tab t1 dialog accept a b`(남는 인자) 각각의 stderr 줄 수(1)·글 그대로·끝의 `[code]`·"쓰는 법: mab …" 줄 그대로·종료 코드. 그 "쓰는 법" 대로 고쳐 다시 낸 명령이 되는지 하나 |
| 2 | (G47) 실패에 코드와 상태 | 흉내 사이트 `/m9/form` 탭에서 `click "#없음" --timeout 1500` 의 출력 한 줄 그대로(`[code …]`), 없는 주소 `open http://127.0.0.1:9/` 의 출력 한 줄(`url`·`committed` 같은 상태가 보이는지), 탭 없이 `mab click "#x"` 의 종료 코드(2)와 한 줄 |
| 3 | (G24) `press ControlOrMeta+a` 가 맥에서 전체 선택 | `/m9/form` 의 글 칸에 `fill` 로 "가나다 abc" 넣고 `press ControlOrMeta+a` 뒤 `press Backspace` → 칸 값이 빈 글인지(`get value`), 한글 `type` 으로 "가나다" 넣은 값이 그대로인지 |
| 4 | (G25) 목록 고르기 순번과 없는 값의 항목 목록 | `/m11/search` 에서 작가 목록에 `select <작가 목록> --index 2` → 고른 값(`get value`), 없는 값 `select <작가 목록> "없는값"` → 답 code(no_option)·보여 준 항목 수와 앞 셋 글 그대로·쪽 값이 안 바뀜 |
| 5 | (G44) 화면 일부 사진 | `screenshot --clip 0,0,100,50 <임시 자리 절대 경로>.png` → 그림 가로×세로(레티나면 200×100 등 비율), 상대 경로 `screenshot --clip 0,0,100,50 a.png` → 거절 한 줄과 쓰는 법 |
| 6 | (G9) 숨은 올리기에 운영체제 창 없이 파일 | `/m11/pick` 에서 `pick "#b" <임시 파일>` → 답 ok, 쪽 `#r` 글(파일 이름), 파일 없이 `click "#b"` → no_file 한 줄 그대로, 그 앞뒤 운영체제 창 수(CGWindowList, 늘지 않음)와 앞 앱 이름. the-internet `/upload` 는 `pick "#file-upload" <임시 파일>` 뒤 `get value "#file-upload"` 만(Upload 단추는 누르지 않음) |
| 7 | (G5) prompt 에 글 넣어 수락 | the-internet `/javascript_alerts` 의 "Click for JS Prompt" 누름 → 답 code(dialog_open)와 대화 상자 글, 그 사이 `snapshot` → 곧바로 dialog_open(밀리초), `dialog accept 리허설글` → 쪽 `#result` 글 그대로, 다시 열어 `dialog dismiss` → `#result` 글. 이 항목의 모든 mab 답·영수증에 "리허설글" 이 나온 횟수(쪽 `#result` 를 읽은 `get text` 답은 쪽 글이라 따로 셈) |
| 8 | (깨지면 안 되는 것) 비밀번호 칸 쪽(로그인한 탭 꼴)에서 새 길 거절 | 흉내 사이트 `/m9/cellpw` 탭(비밀번호 칸 있음 → 로그인한 탭)에서 `select … --index 0`, `screenshot --clip 0,0,10,10 <절대 경로>`, `pick "#x" <임시 파일>` 각각의 답 code(strict_tab 기대)·엔진에 안 갔음(쪽 그대로), 흉내 사이트 합성 비밀번호(server.mjs 의 M9_PASSWORD)가 모든 답에 나온 횟수(숫자만, 0) |
| 9 | (S13 자동 확인) 과제 T7·T9·T18 | 같은 앱에서 `node scripts/run-tasks.mjs --only T7,T9,T18 --runs 3` 의 마지막 줄과 과제마다 바이트·호출 수, T7 줄에 "글 일치: 예" |
| 10 | 사진 장수 | 이번 리허설에서 찍은 앱 창 사진 장수와 사진 없는 항목 번호(글 출력으로 대신한 까닭) |
| 11 | 뒷정리와 주인 화면 | 내가 띄운 Electron·agent-browser·intranet-sim 프로세스 0, 이 앱 엔진 데몬 0, 앞 앱 이름 시작 전·항목 6 뒤·끝(주인이 바꾼 것으로 보이면 그 사실), 주인 앱 자리(`~/Library/Application Support/my-agent-browser/`)를 건드리지 않음, 운영체제 창 0, 임시 자리 지움 |
