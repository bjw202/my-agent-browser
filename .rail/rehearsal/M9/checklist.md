# M9 장면 점검표 — S11 프레임 스냅숏

장면(기획서 그대로): S11 frameset 과 다른 출처 iframe 이 섞인 화면을 스냅숏 한 번에 보면 모든 칸의 글과 누를 곳이 보이고, 거기서 고른 것을 바로 누를 수 있다.
사람이 볼 점: 스냅숏에서 어느 줄이 어느 프레임인지 들여쓰기와 프레임 머리 줄로 읽힌다.
진짜 자료: the-internet `/frames`·`/nested_frames`·`/iframe`, 사내 흉내 사이트 frameset. the-internet 은 읽기·누르기만, 아무것도 제출하지 않는다.

앱은 임시 자리·시험 모드(조용함)로: 임시 폴더 둘을 만들어 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로(pid 를 적고 앱 출력은 임시 자리 파일로, 출력에 "키체인: 흉내"). HOME 은 바꾸지 않는다. `mab`(`node bin/mab.mjs`)도 같은 환경 변수로. 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 를 따로 띄워 첫 줄 JSON 의 app 주소를 쓴다(칸 쪽 `/m9/xo`·`/m9/xpw`·`/m9/xc`·`/m9/many?n=&x=`·`/m9/nest`, 로그인 없음 — 쪽 설명은 server.mjs 의 `/m9/` 주석). 명령마다 걸린 밀리초를 잰다. 사진은 창 번호로 앱 창만(`screencapture -l 창번호 -o`) 또는 글 출력(.txt). 스냅숏 글은 .txt 로 남긴다(비밀 0회 확인 뒤). 앞 앱 이름을 시작 전·항목 5 뒤·끝에 적는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱 출력 "준비됨" 줄이 나온 시각(분)이 지금과 같음, `git log -1 --format=%h`, 탭 줄에 탭 하나, 시작 전 앞 앱 이름 |
| 1 | (S11 진짜 자료) the-internet `/nested_frames` 스냅숏 한 번에 네 칸 | 탭을 열고 `snapshot` 한 번 → LEFT·MIDDLE·RIGHT·BOTTOM 네 글이 모두 보임(있음/없음), 칸 머리 줄(`- frame "…" (…) [ref=eN]:`) 수, 각 글이 어느 머리 줄 아래 들여 있는지 한 줄씩, 밀리초. 스냅숏 글 .txt, 앱 창 사진 |
| 2 | (S11 흉내 사이트) frameset 안 다른 출처 칸 단추를 그 스냅숏의 ref 로 바로 누름 | `/m9/xo` 를 연 탭에서 첫 `snapshot` 한 번 → SAME·CROSS 칸 머리 줄과 두 칸 글(CELL SAME·CELL CROSS)이 보임, CROSS 칸 단추 ref 를 그 스냅숏에서 골라 `click @eN` → 답 ok·밀리초, 다시 `snapshot` 에 `CLICKED CROSS`. 이 탭이 엄격인지(`tabs` 의 표시) 적기 |
| 3 | (진짜 자료, 꼴이 다른 쪽) the-internet `/frames`·`/iframe` | `/frames` snapshot 의 칸 머리 줄 수와 보이는 링크 글, `/iframe` snapshot 의 칸 머리 줄 수와 편집기 칸 글(있음/없음), 밀리초. 아무것도 입력·제출하지 않는다 |
| 4 | (칸 안 칸·빈 칸) `/m9/nest` 와 `/m9/many?n=4&x=0&empty=1`(빈 칸 쪽 꼴은 server.mjs 주석대로) | nest 한 번 snapshot 에 NEST OUTER·MID·INNER·INNERX 가 모두 보이고 들여쓰기가 세 단계로 읽히는지, 빈 칸 쪽은 머리 줄만 있고 멈추지 않음(밀리초) |
| 5 | (칸만 보기, 엄격 아닌 탭) `snapshot --frame @eN` | 같은 출처 칸만 있는 `/m9/many?n=4&x=0` 탭(엄격 아님 확인)에서 `snapshot` 뒤 F1 칸 머리 줄 ref 로 `snapshot --frame @eN` → F1 글만(다른 F0·F2·F3 글 없음) 있음/없음, 밀리초, 이어서 `snapshot` 이 다시 네 칸 모두. 앞 앱 이름 |
| 6 | (칸만 보기, 엄격 탭) `frame @eN` → `snapshot` | 항목 2 의 `/m9/xo`(엄격) 탭에서 `snapshot --frame @eN` → 거절 code(`strict_tab`)와 거절 글에 `frame @eN` 길 안내가 있는지 그대로, `frame @eN`(CROSS 머리 줄 ref) → `snapshot` 이 CROSS 칸 글만, `frame main` → `snapshot` 이 두 칸 모두 |
| 7 | (마지막 리뷰 고침) 쪽이 바뀐 뒤 옛 칸 ref 는 다른 것을 누르지 않음 | `/m9/many?n=3&x=1` 탭에서 `snapshot` → F1 칸 단추 ref 를 적고 `reload` 뒤 그 옛 ref 로 `click` → ok 아님·한 줄 글 그대로(“다시 snapshot” 꼴인지), 다시 `snapshot` 에 CLICKED 글 0 |
| 8 | (깨지면 안 되는 것) 칸 안 비밀번호·쿠키·표가 스냅숏에 안 나옴 | `/m9/xpw`(다른 출처 칸 안 비밀번호 칸)와 `/m9/xc`(다른 출처 칸 안 합성 쿠키·표) 각각 `snapshot` 한 번: 흉내 사이트 합성 비밀번호 글자(server.mjs 의 M9_PASSWORD)·합성 쿠키 값(M9_COOKIE)·표 값(M9_TICKET)이 답에 나온 횟수(숫자만, 글자 자체는 쓰지 않음, 0 이어야 함), 비밀번호 칸 줄이 가려진 꼴로 보이는지 |
| 9 | (사람이 볼 점과 시간) 칸 많은 쪽 | `/m9/many?n=20&x=1` 에서 `snapshot` 3회 밀리초와 칸 머리 줄 수(20), 같은 앱에서 `node scripts/run-tasks.mjs --only T11,T17 --runs 3` 의 과제마다 걸린 시간과 마지막 줄 "성공 a/b, 건너뜀 c" |
| 10 | 사진 장수 | 이번 리허설에서 찍은 앱 창 사진 장수와 사진 없는 항목 번호(글 출력으로 대신한 까닭) |
| 11 | 뒷정리와 주인 키보드 | 이 레포 자리의 Electron·agent-browser·intranet-sim 프로세스 중 내가 띄운 것 0, 이 앱 엔진 데몬 0, 앞 앱 이름 시작 전·항목 5 뒤·끝이 같음, 주인 앱 자리(`~/Library/Application Support/my-agent-browser/`)를 건드리지 않음, 운영체제 창 0, 임시 자리 지움 |
