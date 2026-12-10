---
paths:
  - "src/main/engine.mjs"
  - "src/main/commands.mjs"
  - "src/main/server.mjs"
  - "src/cli/**"
  - "scripts/**"
---
# 엔진·명령 규칙

- 엔진은 agent-browser 0.43.0 판 고정. 다리 주소는 명령마다 환경 변수 `AGENT_BROWSER_CDP` 로만 넘기고, 주소 없는 탭은 엔진을 부르지 않는다(부르면 그 이름의 데몬만 생김). 시험: tests/cli.test.mjs, tests/stray-daemon.test.mjs
- 엔진 환경: 사용자의 `AGENT_BROWSER_*` 를 빼고 SOCKET_DIR(앱 자리별 폴더, 아래 소켓 폴더 줄), 빈 CONFIG, IDLE_TIMEOUT_MS=600000, NO_AUTO_DIALOG, NO_VERSION_CHECK 만 넣는다.
- 엔진 데몬은 뜰 때마다 토큰 없는 화면 송출 포트를 연다. 명령 뒤 `<세션>.stream` 이 보이면 `stream disable`. (시험 없음)
- `run` 은 세션·연결·브라우저 띄우기를 바꾸는 옵션(`--session`, `--cdp`, `--profile` …)과 명령(`connect`, `stream`, `get cdp-url` …)을 거절하고, 답·오류의 토큰을 가린다. 시험: tests/run-guard.test.mjs
- 탭을 적지 않은 `run`·`tab-close`·`tab-show` 는 `need_tab`(종료 코드 2, 문구는 `NEED_TAB` 하나). 엔진의 `tab` 명령도 거절. 시험: tests/need-tab.test.mjs, tests/tab-ambiguity.test.mjs
- 데몬 정리: 멈춘 이동 뒤 killDaemon 은 신호 직전 다시 확인(시작 시각 포함 글 일치), 그 뒤 틈은 알려진 한계(README): 두 확인 사이에 같은 초에 같은 명령·환경으로 뜬 프로세스가 번호를 이어 쓰면 가리지 못하고, pid 파일에 데몬 시작 시각이 없어 첫 확인 전 바뀐 경우도 가리지 못한다. 탭 닫기 때 close, 앱 시작·끝 때 소켓 폴더 세션을 이름과 상관없이 sweep.
- mab 종료 코드: 0 성공, 1 실패, 2 쓰는 법(거절 포함), 3 앱 꺼짐. mab 자기 옵션(`--tab`, `--session`)은 명령 앞과 맨 끝 꼬리에서만 읽는다. 시험: tests/cli-args.test.mjs
- 2판: 엔진 `batch`·`wait --download` 거절(몰아 하기는 `mab js`). `download <누를 곳> <경로>` 는 앱이 받는다(엔진은 다리 연결에서 거절). `wait --url` 은 앱이 탭 주소를 직접 본다(엔진 것은 이동 중 시작하면 안 끝남). 화면 밖 요소라 거절되면 scrollintoview 뒤 한 번 다시. 시험: tests/v2-guard.test.mjs
- 대화 상자: tabs 가 디버거 신호로 상태를 들고, commands 가 `dialog` 말고는 `dialog_open` 으로 곧바로 거절. `dialog accept|dismiss|status` 는 엔진을 부르지 않고 tabs.handleDialog(Page.handleJavaScriptDialog)로 — 엔진은 대화 상자가 뜬 쪽에 새로 붙지 못한다. 디버거로 풀면 Electron 이 그린 상자가 남으므로 `-cancel-dialogs` 를 보낸다. 엔진 명령 도중 뜨면 기다리지 않고 돌아온다. 탭은 빈 쪽을 열고 다리를 붙인 뒤 진짜 주소로 간다(아무것도 안 연 탭에는 디버거가 곧 떨어짐). Electron 에는 prompt() 가 없어 M11 부터 tab-preload.cjs 가 `ipcRenderer.sendSync('mab:prompt')` 로 앱에 동기로 묻고(쪽은 답까지 멈춤, 180초 뒤 null) tabs 가 다른 대화 상자처럼 `dialog_open` 으로 든다. 시험: tests/m2-4-dialog-review.test.mjs, tests/m11-4-*
- `text=글` 선택자는 commands 의 textSelector 가 동작 명령(click·fill …)만 `find text <글> <동작>` 으로 바꾸고, 막기 검사는 바꾼 뒤 인자로 한다. 시험: tests/m2-text-selector.test.mjs
- 영수증은 ACTIONS 명령에만, 일이 있을 때만 붙인다(읽은 바이트가 성공 기준이라 기본으로 쪽 모양을 붙이지 않는다).
- 3판 M4(D-10): 비밀번호 칸 값은 tabs 가 모든 프레임에서 읽어(마지막 읽은 값도 메모리에만) commands 가 run 답·오류·영수증·탭 목록·대화 상자 문구에서 `<비밀번호 가림>` 으로 바꾼다. 비밀번호 칸 `get value`·입력 계열(fill·type·find fill|type·press/key·keydown·keyup·keyboard type|inserttext·clipboard paste)은 `secret_input`(종료 코드 1), 칸 정보를 못 읽으면 `secret_unreadable`. eval 은 앞뒤 비밀번호 칸 값을 견주어 바뀌면 되돌리고 거절. 판정은 엔진 공통 옵션을 빼낸 명령·위치 인자로. 도우미 표지 요청은 `MAB_TEST_MODE=1` 앱에서만, 채우기는 탭 디버거로(엔진 인자에 글자 없음). 시험: tests/secret-mask.test.mjs, tests/m4-2-key-alias.test.mjs, tests/m4-4-review.test.mjs
- 쿠키·저장소 전체 지우기(`cookies clear`, `storage local|session clear`)는 `usage`(종료 코드 2)와 대신 할 길 한 줄. 없는 파일·빈 인자·폴더·파일 없는 upload 거절. 시험: tests/clear-guard.test.mjs
- 3판 M8(D-14, 상세 docs/decisions/D-14-nav-timeout.md): commands 의 한도 상수(`NAV_DEFAULT_LIMIT_MS` 30초, `NAV_WAIT_DEFAULT_MS` 5초·최대 30초, `QUIET_MS` 2초·상한 25초, `EVAL_DEFAULT_LIMIT_MS` 10초·최대 60초, `wait --url` 59초)가 한곳에 있다. 이동 한도는 `runWithNavLimit`(넘기면 tabs.stopLoading·`nav_timeout`·committed/stopped/url, 엔진이 안 돌아오면 `killDaemon`), 이동 중은 `navJobs`·`waitNavigation`(`navigating`), 없는 요소는 tabs 의 격리된 세계 탐침 `elementProbe`+`quietGuard`(`not_found_quiet`·`not_found`·`doc_changed`), eval 은 `terminateScript`(Runtime.terminateExecution, 엔진 상한 = 앱 한도 + 5초), 나가기 전 확인은 will-prevent-unload 셈으로 `leave_blocked`·`receipt.leaveBlocked`. `text=` click 도 `navVerb` 로 이동 한도를 탄다. 실패 답의 committed·stopped·url 은 MabError 에 실어 응답 관문을 지난다. `killDaemon` 은 `ps eww` 로 세션·소켓 폴더를 맞춰 보는 맥·유닉스 가정. 시험: tests/m8-*.test.mjs, checks/T-06.mjs, 재현 .rail/check/M8-*/
- 3판 M11(S13): 실패 답은 `code`(와 있으면 `url`·`committed`·`dialog` 등)를 갖고 mab 은 기존 글 끝에 `[code 상태]`·"쓰는 법: mab …" 를 같은 줄에 덧붙인다(기존 낱말은 빼지 않음, argShapeError·failShapeWith·errorTail, 소켓의 잘못된 JSON·큰 요청·예외도 code). 엔진의 실패 글은 commands 의 engineFailKind 한 자리에서 가른다: `Navigation failed: net::ERR_*` 는 `nav_failed`(url·committed), 요소 못 찾음은 `not_found`(지금 url), 나머지는 `engine_error`. 옵션 값 빠짐은 그 옵션 이름을 짚는다. 과제 대본은 로그인한 탭에서도 돌게 `wait --fn` 대신 글·선택자·주소 기다리기를 쓴다(T18). `dialog accept <글>` 은 prompt 가 뜨기 직전 탐침이 비밀번호 칸 0·로그인 사이트 아님(dialogProbeOf, 본 문서 세대 일치)일 때만, 넣기 직전 탭 독점 안 재확인 — 독점은 800ms 까지, 못 잡으면 "그 prompt 가 떠 있고 자물쇠를 쥔 것이 그 prompt 를 연 명령"일 때만 자물쇠 없이 재확인 뒤 넣고 그 밖은 `dialog_lock_busy`. prompt 글은 답·영수증·로그에 안 남긴다. 파일 고르기: CHOOSER_SKIP(읽기 명령) 밖 모든 명령은 도는 동안 가로챔(withChooser), 대화 상자를 연 명령의 가로채기는 그 대화 상자가 있는 동안 이어 두고 dialog 명령이 넘겨받음(chooserHold·chooserAdopt). 명령이 끝난 뒤 쪽이 늦게 연 고르기는 가로채지 않음(주인 결정 알려진 한계). 파일 넣기는 `pick <누를 곳> <파일…>` 하나로 click~chooserFill 이 한 탭 독점, 넣기 직전 엄격·사람 차례·세대 재확인. 시험: tests/m11-*

- 엔진 소켓 폴더는 앱 자리마다 따로(기본 자리만 /tmp/mab-ab-<uid>, 그 밖은 뒤에 앱 자리 해시 10자), 그래서 시작·끝 sweep 은 자기 자리 데몬만 본다. 판정은 `paths.engineSocketDirChecked` 한 자리(main·scripts 는 이것만 부름): 상대 경로·64바이트 초과·기본 폴더와 같은 실제 경로(기본 앱 자리 아닐 때)·마지막 칸 링크·폴더 아님·남의 소유·0700 아님이면 `engine_dir_unsafe`(없으면 0700 으로 만듦, 링크 대상·주인 폴더 권한은 안 바꿈). `Engine` 생성자도 같은 `assertEngineDirSafe` 로 다시 봄. 앱 시작 때 거절되면 한 줄 `[engine_dir_unsafe]` 로 엔진·sweep 없이 끝. 시험: .rail/check/M12-audit5/a-socket-dir-per-home, .rail/check/M12-audit6/a
