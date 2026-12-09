# M10 장면 점검표 — S12 적게 읽는 스냅숏

장면(기획서 그대로): S12 같은 과제를 하며 읽는 글자가 줄어든다: 스냅숏은 화면 안만, 다음 호출에도 쓸 선택자는 유일할 때만, 여러 개 걸리면 후보 셋.
사람이 볼 점: 스냅숏 한 장이 한 화면에 읽힌다.
진짜 자료: books.toscrape.com, the-internet `/tables`·`/challenging_dom`(읽기·누르기만, 입력·제출·로그인 없음), 사내 흉내 사이트 긴 목록 `/m10/list`·칸 쪽 `/m9/*`.

앱은 임시 자리·시험 모드(조용함)로: 임시 폴더 둘을 만들어 `MAB_HOME` 과 `MAB_ENGINE_SOCKET_DIR`(짧은 /tmp 아래)로 내보낸 셸에서 `MAB_TEST_MODE=1 MAB_QUIET=1 node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .` 를 백그라운드로(pid 를 적고 앱 출력은 임시 자리 파일로, 출력에 "키체인: 흉내"). HOME 은 바꾸지 않는다. `mab`(`node bin/mab.mjs`)도 같은 환경 변수로. 사내 흉내 사이트는 `node scripts/intranet-sim/server.mjs` 를 따로 띄워 첫 줄 JSON 의 app 주소를 쓴다(로그인 없는 쪽만). 명령마다 바이트(`| wc -c`)와 밀리초를 잰다. 사진은 창 번호로 앱 창만(`screencapture -l 창번호 -o`) 또는 글 출력(.txt). 스냅숏 글은 .txt 로 남긴다(비밀 0회 확인 뒤). 앞 앱 이름을 시작 전·항목 5 뒤·끝에 적는다.

| 번호 | 항목 | 볼 숫자·글자 |
|---|---|---|
| 0 | 지금 화면이 오늘 빌드인가 | 앱 출력 "준비됨" 줄이 나온 시각(분)이 지금과 같음, `git log -1 --format=%h`, 탭 줄에 탭 하나, 시작 전 앞 앱 이름 |
| 1 | (S12 진짜 자료, 사람이 볼 점) books.toscrape.com 첫 쪽 기본 `snapshot` 이 한 화면에 읽힘 | 첫 줄 머리말 글 그대로(탭 id·작업 공간·탭 수), 끝 줄 안내 글 그대로("아래에 더 있음 …" — scrollY·화면 높이·쪽 높이·`--full`), 줄 수, 바이트와 `snapshot --full` 바이트, 밀리초. 스냅숏 글 .txt, 앱 창 사진 |
| 2 | 화면 밖은 `--full` 이나 스크롤로 | 같은 탭에서 `scroll down` 뒤 `snapshot` 의 첫 책 제목과 안내 줄의 scrollY, `snapshot --full` 에 쪽 맨 아래 글(예: next 링크) 있음/없음 |
| 3 | (G12·G18) 한 번 나오는 링크에만 `loc=` | 항목 1 스냅숏에서 `loc=` 가 붙은 줄 수와 붙지 않은 링크 예 하나(같은 주소가 여럿인 것), `loc=href:` 하나를 골라 `click loc=href:…` → 답 ok·이동한 주소, 뒤로 가기 |
| 4 | (G15, 진짜 자료) 여러 개 걸린 선택자는 곧바로 거절 + 후보 셋 + 고치는 법 | the-internet `/challenging_dom` 에서 `click "a.button"`(여럿에 걸림) → 답 code·밀리초(1초 안)·걸린 개수·후보 셋 글·고치는 법 줄 그대로, 쪽이 바뀌지 않았음(아무것도 안 눌림). 이어서 그 스냅숏의 ref 로 하나 누르기 → ok |
| 5 | (G17) 낡은 ref 와 모르는 ref 를 나눠 알림 | 같은 탭에서 `snapshot` 뒤 ref 하나 적고 `reload` → 그 옛 ref 로 `click` 의 답 글 그대로, `click @e9999` 의 답 글 그대로 — 두 글이 다름, 둘 다 아무것도 안 누름. 앞 앱 이름 |
| 6 | (S12 자동 확인) 과제 T14~T16 과 바이트 합 | 같은 앱에서 `node scripts/compare.mjs --runs 3 --only T14-T16 --tools mab` 의 표(과제마다 성공·바이트)와 합, `docs/scenes/S12-baseline.md` 의 M9 끝 mab 합 71089B·ego 합 68213B 와 견줌 |
| 7 | (D-16 조건) 긴 사내 목록에서 화면 밖 행 찾기 | 흉내 사이트 `/m10/list` 탭 기본 `snapshot` 에 180번째 행이 없음과 안내 줄 있음, `snapshot --full` 에 180번째 행 값 있음, `node scripts/run-tasks.mjs --only T22 --runs 3` 마지막 줄 |
| 8 | (칸 쪽도 화면 안만) `/m9/many?n=20&x=1` | 기본 `snapshot` 의 칸 머리 줄 수, 칸 안 안내 줄 수, 바이트와 `--full` 바이트, 밀리초. 칸 하나 `snapshot --frame @eN` 도 화면 안만인지 |
| 9 | (깨지면 안 되는 것) `loc=`·후보·스냅숏에 칸 값·비밀번호 칸 값이 없음 | `/m9/form?name=A` 에서 `fill "#i" "<합성 글 하나>"` 뒤 `snapshot`: `loc=` 줄에 그 글 0회(스냅숏 줄의 `: 값` 은 엔진 원래 동작이라 따로 적음), 여러 개 걸리는 선택자 click 후보에 그 글 0회. `/m9/xpw`(칸 안 비밀번호 칸)에서 비밀번호 칸 ref 로 `fill` → 거절 code(secret_input 등)·쪽에 입력 0. 흉내 사이트 합성 비밀번호(server.mjs 의 M9_PASSWORD)가 모든 답에 나온 횟수(숫자만, 0) |
| 10 | 사진 장수 | 이번 리허설에서 찍은 앱 창 사진 장수와 사진 없는 항목 번호(글 출력으로 대신한 까닭) |
| 11 | 뒷정리와 주인 키보드 | 이 레포 자리의 Electron·agent-browser·intranet-sim 프로세스 중 내가 띄운 것 0, 이 앱 엔진 데몬 0, 앞 앱 이름 시작 전·항목 5 뒤·끝이 같음(주인 쪽 시스템 도우미가 잠깐 앞에 서면 그 사실과 시각), 주인 앱 자리(`~/Library/Application Support/my-agent-browser/`)를 건드리지 않음, 운영체제 창 0, 임시 자리 지움 |
