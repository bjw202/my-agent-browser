# M11 장면 점검표 — S13 오류 하나만 보고 고쳐 다시 낸다 (다시 리허설: 조정자 판정으로 1번 ②·2·8·9 만, 0·10·11 은 늘)

장면(기획서 그대로): S13 오류 하나만 보고 에이전트가 고쳐 다시 낸다: 오류에 코드와 상태가 붙고, 단축키·파일 고르기·목록 고르기가 운영체제와 상관없이 된다.
사람이 볼 점: 오류 문구가 한 줄로 읽히고, 다음에 칠 명령이 그대로 적혀 있다.
진짜 자료: the-internet `/javascript_alerts`·`/upload`(고르기만, 올리기 단추·제출 누르지 않음), 사내 흉내 사이트 `/m11/pick`(숨은 올리기)·`/m11/search`(옛 검색 화면)·`/m9/form`·`/m9/cellpw`(비밀번호 칸 쪽). 공개 사이트에 양식을 보내거나 파일을 올리지 않는다.

앱은 임시 자리·시험 모드(조용함)로: 임시 폴더 둘을 만들어 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로(pid 를 적고 앱 출력은 임시 자리 파일로, 출력에 "키체인: 흉내"). HOME 은 바꾸지 않는다. `mab`(`node bin/mab.mjs`)도 같은 환경 변수로. 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 를 따로 띄워 첫 줄 JSON 의 app 주소를 쓴다(로그인 쪽은 쓰지 않음). 파일 고르기에 넣을 파일은 임시 자리에 만든 작은 글 파일. 사진은 창 번호로 앱 창만(`screencapture -l 창번호 -o`) 또는 글 출력(.txt). 앞 앱 이름을 시작 전·항목 6 뒤·끝에 적는다. 운영체제 창 수는 JXA CGWindowList(tests/m11-4-*.test.mjs 꼴)로만 세고, System Events 창 세기는 쓰지 않는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱 출력 "준비됨" 줄이 나온 시각(분)이 지금과 같음, `git log -1 --format=%h`(627fd71 이후), 탭 줄에 탭 하나, 시작 전 앞 앱 이름 |
| 1 | (G47 ②) 옵션 값이 빠지면 빠진 것을 짚음 | `mab --tab t1 click "#b" --timeout --new-tab` 와 `mab --tab t1 click --timeout --new-tab "#b"` 의 stderr 줄 수(1)·글 그대로(`--timeout` 과 "값이 없" 이 들어 있는지)·끝의 `[usage]`·쓰는 법·종료 코드 2. 대조: `mab --tab t1 click` 은 선택자 빠짐 글 |
| 2 | (G47) 실패에 코드와 상태 | 흉내 사이트 `/m9/form` 탭에서 `click "#없음" --timeout 1500` 의 출력 한 줄 그대로(`[not_found` 와 지금 url), 연결 거부 주소 `open http://127.0.0.1:65500/` 의 출력 한 줄(`[nav_failed` 와 url·committed), 막힌 포트 `open http://127.0.0.1:9/` 도 한 줄 그대로, 탭 없이 `mab click "#x"` 의 종료 코드(2)와 한 줄 |
| 8 | (깨지면 안 되는 것) 로그인한 탭에서 새 길 거절 | 흉내 사이트 `/m9/cellpw` 탭(비밀번호 칸 있음)에서 `select … --index 0`, `screenshot --clip 0,0,10,10 <절대 경로>`, `pick "#x" <임시 파일>` 각각의 답 code — 사람 차례면 `human_turn`, 아니면 `strict_tab`, 둘 다 엔진 전 거절이면 통과(조정자 판정). 이어서 시험 도우미로 사람 차례를 끝낸 뒤(로그인은 하지 않음, 쓰는 길은 tests/m11-8-strict-after-done.test.mjs 를 읽어 같은 꼴로) 같은 호스트 비밀번호 칸 없는 엄격 탭에서 `select … --index 0`·`pick`·(prompt 가 뜨는 쪽이 있으면) `dialog accept <합성 글>` 이 `[strict_tab]` 인지. 흉내 사이트 합성 비밀번호(server.mjs 의 M9_PASSWORD)가 모든 답에 나온 횟수(숫자만, 0) |
| 9 | (S13 자동 확인, 로그인한 사이트 안) 과제 T7·T9·T18 | 항목 8 을 한 같은 앱 그대로(비밀번호 칸 쪽 탭을 열어 둔 채) `node scripts/run-tasks.mjs --only T7,T9,T18 --runs 3` 의 마지막 줄(9/9 기대)과 과제마다 바이트·호출 수, T7 줄에 "글 일치: 예", T18 이 돈 탭이 엄격이었다는 근거(같은 호스트 탭의 `tab list` strict 표지 등) |
| 10 | 사진 장수 | 이번 리허설에서 찍은 앱 창 사진 장수와 사진 없는 항목 번호(글 출력으로 대신한 까닭) |
| 11 | 뒷정리와 주인 화면 | 내가 띄운 Electron·agent-browser·intranet-sim 프로세스 0, 이 앱 엔진 데몬 0, 앞 앱 이름 시작 전·항목 6 뒤·끝(주인이 바꾼 것으로 보이면 그 사실), 주인 앱 자리(`~/Library/Application Support/my-agent-browser/`)를 건드리지 않음, 운영체제 창 0, 임시 자리 지움 |
