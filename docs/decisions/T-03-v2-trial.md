# T-03 다리 너머의 대화 상자·새 창·내려받기·프레임 (2026-12-08)

- 시험: 통과. 앱(Electron 45.3.2 + 다리) 에서 `mab js` 로 the-internet.herokuapp.com 의 windows·javascript_alerts·download·upload·nested_frames·iframe, books.toscrape.com Mystery 분류를 해 봄. 1회 6/6, 뒤이어 `run-tasks --runs 3` 33/33.
- 대화 상자: 다리가 디버거를 붙일 때 `Page.enable` 을 해 두어 `Page.javascriptDialogOpening/Closed` 가 앱의 디버거 듣기에도 들어온다. 엔진 `dialog accept/dismiss/status` 는 다리로 된다. 뜬 채 다른 명령은 엔진이 60초 멈춘다 → 앱이 곧바로 거절(D-07 A).
- prompt(): Electron 에는 prompt 창이 없다(페이지에 null, 엔진 `dialog status` 도 hasDialog false). 과제 T7 에서 뺐다. 사내 시스템에 prompt 가 있으면 다음 판에서 페이지 앞에 흉내 함수를 심는 길을 본다.
- 새 창: `setWindowOpenHandler` 에서 막고 같은 주인의 새 mab 탭으로 연다(D-06 B). 누르기 답의 영수증 popups 에 id 가 온다(누른 뒤 120ms 기다림).
- 내려받기: 엔진은 "download is not supported over --cdp" 로 거절 → 앱이 `will-download` 를 받아 webContents 로 탭을 가린다(D-08 A).
- 올리기: 엔진 `upload` 가 다리로 된다(DOM.setFileInputFiles).
- 프레임: 같은 출처 프레임은 `contentDocument` 로 읽기·쓰기 된다. 다른 출처 프레임은 이번 판에서 못 들어간다(오류로 알림).
- 따로 찾은 것: 엔진 `wait --url` 은 쪽이 넘어가는 도중 시작하면 주소가 맞아도 시간 초과까지 기다림 → 앱이 탭 주소를 직접 봄. 엔진은 화면 밖 요소를 "outside the viewport" 로 거절할 때가 있음 → scrollintoview 뒤 한 번 다시.
