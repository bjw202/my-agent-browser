# M8 장면 점검표 — S10 느린 화면 살리기

장면(기획서 그대로): S10 느린 쪽으로의 이동이 시간을 넘겨도 탭은 앞 쪽 그대로 쓸 수 있고, 답만 보고 다음 수를 안다.
사람이 볼 점: 60초 넘게 멈춘 명령이 없다(과제마다 걸린 시간이 찍힘).
진짜 자료: httpbin `/delay/n`, the-internet `/dynamic_loading/1`·`/entry_ad`, 사내 흉내 사이트의 느린 쪽. 조정자 조건(2026-12-09): 장면 증거는 기획서대로 httpbin `/delay/3`(공개 연습 사이트, 읽기만, 제출 없음)으로 재고 흉내 사이트의 머리 늦음·본문 늦음도 함께 잰다. the-internet 은 읽기·누르기·eval 만, 아무것도 제출하지 않는다.

앱은 임시 자리·시험 모드(조용함)로: 임시 폴더 둘을 만들어 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로(pid 를 적고 앱 출력은 임시 자리 파일로, 출력에 "키체인: 흉내"). HOME 은 바꾸지 않는다. `mab`(`node bin/mab.mjs`)도 같은 환경 변수로. 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 를 따로 띄워 첫 줄 JSON 의 app 주소를 쓴다(느린 쪽 `/slow/fast`·`/slow/head?ms=`·`/slow/body?ms=`·`/slow/late?ms=`·`/slow/busy`·`/slow/leave`, 로그인 없음). 명령마다 걸린 밀리초를 재어 적는다(`/usr/bin/time` 이나 node 의 Date.now 앞뒤). 사진은 창 번호로 앱 창만(`screencapture -l 창번호 -o`). 앞 앱 이름을 시작 전·항목 5 뒤·끝에 적는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱 출력 "준비됨" 줄이 나온 시각(분)이 지금과 같음, `git log -1 --format=%h`, 탭 줄에 탭 하나, 시작 전 앞 앱 이름 |
| 1 | (S10 T19 가, 진짜 자료) 늦은 쪽을 1초 한도로 열면 멈추고 앞 쪽에 남음 | 흉내 사이트 `/slow/fast` 를 연 탭에서 `open https://httpbin.org/delay/3 --timeout 1000` → 답 밀리초(1500 안), 답의 code·`committed`·`stopped`·`url`(앞 쪽 주소) 그대로, 곧바로 `get title` 밀리초(1000 안)와 제목. 앱 창 사진(앞 쪽이 그대로 보임) |
| 2 | (S10, 꼴이 다른 자료) 흉내 사이트 머리 늦음·본문 늦음 | 같은 탭에서 `open <app>/slow/head?ms=8000 --timeout 1000` 과 `open <app>/slow/body?ms=8000 --timeout 1000` 각각: 답 밀리초, `committed`(머리 늦음 false, 본문 늦음 true), `stopped`, `url`, 다음 `get title` 밀리초 |
| 3 | (G21) 이동 중인 탭에 온 명령은 한도 뒤 한 줄 | 셸 뒤(&)로 `open <app>/slow/head?ms=12000` 을 걸어 둔 채 같은 탭에 `get title` → 답 밀리초(약 5000)와 code·한 줄 글 그대로("이동 중 … 기다리거나 다시 불러오기" 꼴인지), `click '#b' --timeout 1000` → 답 밀리초와 code. 이동이 끝난 뒤 같은 `get title` 성공과 밀리초 |
| 4 | (G16) 조용하면 일찍 끊고, 늦게 생기면 기다림 | `/slow/fast` 에서 `click '#nope'` → 답 밀리초(3000 안)와 code·한 줄 글. `/slow/late?ms=2000` 을 연 곧바로 `click '#late'` → 성공과 밀리초. `/slow/busy` 에서 `click '#nope'` 는 3초에 끊기지 않음(답 밀리초 그대로 적기, 60000 안). 진짜 자료: the-internet `/dynamic_loading/1` 에서 `click 'button'`(Start) 뒤 `get text '#finish'` → "Hello World!" 와 밀리초 |
| 5 | (G22) 끝나지 않는 쪽 코드는 정한 시간 뒤 끊고 다음 eval 은 됨 | `/slow/fast` 에서 `eval 'while(true){}'` → 답 밀리초(약 10000)와 code·`late` 표시·한 줄 글, 곧바로 `eval '1+1'` → 2 와 밀리초. `eval 'new Promise(()=>{})'` 도 같은 꼴. 앞 앱 이름 |
| 6 | (M8-5) 나가기 전 확인 쪽에서 이동은 곧바로 실패하고 쪽에 남음 | `/slow/leave` 에서 칸에 합성 글자를 넣어 확인을 건 뒤 `open <app>/slow/fast` → 답 밀리초(1000 안), code·`url`·한 줄 글, 이어서 `get url`(옛 주소)·칸 값이 그대로인지(`get value '#f'` 가 넣은 합성 글자). `reload` 도 같은 code 와 밀리초 |
| 7 | (진짜 자료, 꼴이 다른 쪽) the-internet `/entry_ad` | 열자마자 뜨는 광고 창이 있는 쪽에서 `get title`·`snapshot -i` 가 멈추지 않고 답함(밀리초), 광고 창 닫기 단추 `click` 뒤 `get url`. 아무것도 제출하지 않는다 |
| 8 | (마지막 리뷰 고침 ①) 사람에게 넘긴 탭에서 기다리던 누르기는 실행되지 않음 | `/slow/late?ms=1750` 탭에 `click '#late'` 를 셸 뒤로 걸고 0.35초 뒤 `handoff "확인 부탁"` → click 답의 code(`human_turn`)와 `get title`(바뀌지 않음, LATE-clicked 아님). 띠에 메모가 보이는 앱 창 사진. 그다음 `takeover` |
| 9 | (사람이 볼 점) 60초 넘게 멈춘 명령 0 | 같은 앱에서 `node scripts/run-tasks.mjs --only T19,T20,T19s,T20s --runs 3` 의 과제마다 걸린 시간과 마지막 줄 "성공 a/b, 건너뜀 c", 이번 리허설 모든 명령 가운데 가장 긴 밀리초 |
| 10 | 사진 장수 | 이번 리허설에서 찍은 앱 창 사진 장수와 사진 없는 항목 번호(글 출력으로 대신한 까닭) |
| 11 | 뒷정리와 주인 키보드 | 이 레포 자리의 Electron·agent-browser·intranet-sim 프로세스 0, 이 앱 엔진 데몬 0, 앞 앱 이름 시작 전·항목 5 뒤·끝이 같음, 주인 앱 자리(`~/Library/Application Support/my-agent-browser/`)를 건드리지 않음, 운영체제 창 0, 임시 자리 지움 |
