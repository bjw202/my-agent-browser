# 기획서 — my-agent-browser (`mab`)
승인: 2026-12-08
- 누가 무엇을: 내 맥에서 Claude Code·Codex 세션이나 Orca 봇 같은 에이전트가 명령줄 `mab` 로 탭을 열고 읽고 누르고 입력하는데, 지금은 명령 하나에 호출 하나라 과제 하나에 4~8번을 부르고, 새 창·대화 상자·파일 내려받기에서 헛걸음(60초 멈춤, 엔진의 내려받기 거절)을 한다. 최종 쓰임새는 회사 Windows PC 에서 사내 시스템(오래된 화면, 프레임, 팝업 창, 표)을 AI 가 조작하는 것이다(Windows 판은 다음).
- 이번엔 어디까지: 2판 "AI 가 조작하기 편한 브라우저"(맥). 스크립트 한 번에 여러 동작(`mab js`), 동작 영수증(새 탭·대화 상자·주소 바뀜·내려받기), 대화 상자 수락·거절과 멈춤 없애기, 파일 올리기·내려받기, 프레임 안 조작, 기다리기와 시간 제한 안내, 일 단위 작업 공간(탭 주인, 끝낼 때 결과 탭만 남기기, 사람 탭 보호, 받아 쓰기·돌려주기), `mab skill`, ego-lite 와 견주는 측정. 만들지 않는 것: 사람에게 넘기기·이어받기 구현(명령 자리만), 로그인 유지·프로필, 자동화 숨기기, 고급 CDP 직접 호출, Windows 판, 배포·서명.
- 다음 장면: 없음(2판 끝, 3판은 따로 기획)
- 모양: 한 호흡 · 다시 볼 조건: 에이전트 셋 이상이 동시에 쓰거나, `mab js` 한 걸음이 1초를 넘는 일이 잦아지면(그때 상주 엔진을 다시 본다)

## 성공 장면
### S1 `mab` 로 T1~T5 를 3회 돌리면 15번 모두 성공이 보인다
- 자동 확인: 앱을 띄운 채 `node scripts/run-tasks.mjs --runs 3 --only T1-T5` → 마지막 줄 "성공 15/15", 끝난 뒤 이 앱이 띄운 agent-browser 데몬 0. 그리고 `node --test` 통과(다리 127.0.0.1·토큰·Origin, 엔진 인자에 다리 주소 없음, 소스에 `remote-debugging-port` 없음)
- 사람이 볼 점: 창의 탭 줄에 에이전트가 연 탭이 보이고, 사람이 그 탭을 눌러 봐도 에이전트 명령이 계속 그 탭에서 돈다.
- 진짜 자료: 판정 보고(`orca-analysis/sheepshead/reports/browser-verdict.md`) 2절의 T1~T5, quotes.toscrape.com · books.toscrape.com · httpbin.org/forms/post(제출 안 함)
- 상세: T1 제목+구조, T2 분류 누르고 책 목록, T3 세 쪽 명언 30개, T4 탭 두 개 칸 채우기(제출 안 함), T5 화면 사진
- 착수 전: D-01, D-02, T-01, T-02
- 이어지는 step: M0 (✅)

### S2 작업자 둘이 동시에 각자 탭을 쓰면 서로의 탭을 읽거나 누르지 않는다
- 자동 확인: 앱을 띄운 채 `node scripts/mix-test.mjs` → 마지막 줄 "섞임 0"(실패 0, 남은 데몬 0). 탭을 적지 않은 탭 명령은 CLI·앱 둘 다 종료 코드 2 와 한 줄로 거절(`tests/need-tab.test.mjs`). `mab js` 안의 걸음도 같은 거절을 받는다.
- 사람이 볼 점: 오류 문구만 보고 에이전트가 무엇을 고쳐 다시 내야 하는지 알 수 있다.
- 말: 탭 = 창의 탭 줄에 보이는 페이지 하나, 명령에서는 `--tab` 뒤에 탭 id(t3 같은)로 가리킨다
- 진짜 자료: 판정 보고 2절 "나눠 쓰기" 관찰
- 상세: 거절 문구 한 줄 "어느 탭인지 --tab <id>로 적으세요 (열린 탭 보기: mab tab list)"
- 착수 전: D-03
- 이어지는 step: M1 (✅)

### S3 새 과제 T6~T11 을 더해 `mab` 로 3회 돌리면 33번 모두 성공하고, 대화 상자가 떠도 멈추지 않는다
- 지금 사실: 3회 33/33, 대화 상자 뜬 탭의 다른 명령은 0초에 안내 한 줄로 거절, 대화 상자는 앱이 디버거로 바로 풂(주인 판정 됨, 2026-12-08)
- 자동 확인: 앱을 띄운 채 `node scripts/run-tasks.mjs --runs 3` → "성공 33/33", 남은 데몬 0. `node --test`
- 진짜 자료: 공개 연습 사이트만(the-internet.herokuapp.com, books·quotes.toscrape.com, httpbin.org), 제출 없음
- 착수 전: D-05, D-06, D-07, D-08, T-03
- 이어지는 step: M2 (✅)
- 걸리는 시험: tests/v2-guard.test.mjs, tests/m2-4-dialog-review.test.mjs, tests/m2-text-selector.test.mjs
- 상세: docs/scenes/S3.md

### S4 같은 과제를 ego-lite 로도 돌리면, 과제마다 `mab` 의 호출 수가 같거나 적고 읽은 글자 합도 같거나 적다
- 지금 사실: 3회 성공 33/33 대 33/33, 호출 22=22(과제마다 같음), 바이트 1,797 대 2,587, 가장 긴 호출 2.76초 대 2.34초. 바이트 차이는 과제마다 끝내기 답 몫 약 72바이트(리뷰가 짚음). 상세 표 docs/plan/refs/compare-v2.md
- 자동 확인: 앱을 띄운 채 `node scripts/compare.mjs --runs 3` → 마지막 줄 "호출 mab ≤ ego 과제 11/11, 바이트 합 mab ≤ ego"
- 진짜 자료: S3 과제 그대로, 기준점 docs/plan/refs/baseline-v1.md
- 착수 전: D-09
- 이어지는 step: M3 (✅)
- 상세: docs/scenes/S4.md

### S5 처음 보는 에이전트가 `mab skill` 만 읽고 새 과제를 처음 시도에 끝낸다
- 지금 사실: 처음 보는 Sonnet 이 `mab skill`(5.9KB, ego 22.6KB)만 읽고 T6~T11 성공 6/6, 재시도 0, 호출 7(.rail/check/M3-4.json)
- 자동 확인: 확인 작업자가 `mab skill` 출력만 읽고 T6~T11 → 6/6, 재시도 0. `node --test`(tests/skill.test.mjs: 8KB 이하, 예시 명령이 parseArgs 통과)
- 이어지는 step: M3 (✅)
- 상세: docs/scenes/S5.md

### S6 에이전트가 작업 공간을 열어 일하고 끝내면 결과 탭만 남고, 사람이 연 탭은 닫히지 않는다
- 지금 사실: 열기 → 탭 둘 + 새 창 → finish --keep 이 그 탭만 남기고 사람에게 돌려줌, 사람 탭은 finish·tab close 둘 다 거절, 받아 쓴 사람 탭은 finish 때 돌려줌, 스스로 닫힌 탭도 치움(앱 확인)
- 자동 확인: `node --test`(tests/space.test.mjs, tests/m3-1-space-review.test.mjs, tests/m3-5-review.test.mjs)
- 착수 전: D-09
- 이어지는 step: M3 (✅)
- 상세: docs/scenes/S6.md

## 첫날 실패 장면
- 처음 쓰는 날 에이전트가 `mab` 를 불렀는데 앱이 꺼져 있어 알아들을 수 없는 오류만 나와 포기하는 장면. 해 볼 방법: 앱을 끈 채 `mab tab list` → "앱이 꺼져 있습니다 … `npm start`" 한 줄(종료 코드 3).
- (2판) 에이전트가 alert 를 띄운 뒤 아무 명령이나 내서 60초를 멈추고, 같은 명령을 되풀이하다 포기하는 장면. 해 볼 방법: S3 의 대화 상자 거절 확인.

## 결정과 시험
- D-01 페이지를 실제로 누르고 읽는 엔진 — 결정: 선택함 (agent-browser 0.43.0 그대로) · 다시 볼 조건: 엔진 판을 올릴 때 T1~T5 다시 · 상세: docs/decisions/D-01-engine.md
- D-02 앱 안의 탭을 엔진에 어떻게 이을까 — 결정: 선택함 (탭마다 토큰 붙은 127.0.0.1 다리, 주소는 환경 변수로만) · 상세: docs/decisions/D-02-bridge.md
- D-03 여러 에이전트가 섞이지 않게 — 결정: 선택함 (A: 탭을 지정하지 않은 명령은 거절) · 다시 볼 조건: 남의 탭 id 를 적는 실수가 실제로 나오면 · 상세: docs/decisions/D-03-no-tab-reject.md
- D-04 Orca 다리 코드를 얼마나 가져올까 — 결정: AI가 고름(위임) (전달 뼈대만, 1,412줄) · 다시 볼 조건: 입력·사진·프레임이 깨질 때 · 깨지면: 중간
- D-05 여러 동작을 한 번의 호출로 어떻게 몰아 할까(M2) — 결정: 선택함 (B mab js, 엔진 batch 막음) · 다시 볼 조건: 스크립트 한 걸음이 1초를 넘거나 에이전트가 mab js 를 못 쓰면 · 상세: docs/decisions/D-05-mab-js.md
- D-06 누르면 새 창이 뜰 때 어떻게 할까(M2) — 결정: 선택함 (B 새 mab 탭과 영수증 popups) · 다시 볼 조건: window.opener 가 필요한 팝업(로그인 등)을 만나면 · 상세: docs/decisions/D-06-popup-tab.md
- D-07 대화 상자가 뜬 채 다른 명령이 오면(M2) — 결정: 선택함 (A 곧바로 안내 한 줄로 거절) · 다시 볼 조건: 엔진이 못 본 대화 상자로 멈추는 일이 나오면 · 상세: docs/decisions/D-07-dialog-reject.md
- D-08 파일 내려받기를 어떻게 할까(M2) — 결정: 선택함 (A 앱이 탭별로 받기, B 의 fetch 도) · 다시 볼 조건: 엔진 판을 올려 다리 연결에서도 내려받기가 되면 · 상세: docs/decisions/D-08-downloads.md
- D-09 작업 공간을 어떤 모양으로 둘까(M3) — 결정: 선택함 (A 탭 묶음 s#, 탭 id 는 t# 그대로) · 다시 볼 조건: 탭 id 가 헷갈린다는 보고가 나오면 · 상세: docs/decisions/D-09-spaces.md
- T-01 agent-browser 0.43.0 이 맥에서 단독으로 T1~T5 — 시험: 통과 (3회 15/15) · 상세: docs/decisions/T-01-engine-alone.md
- T-02 Electron 탭 하나를 손본 `CdpWsProxy` 로 열어 엔진이 붙는다 — 시험: 통과 (10/10, 데몬 0) · 상세: docs/decisions/T-02-bridge-trial.md
- T-03 다리 너머에서 대화 상자 신호·새 창 탭·탭별 내려받기·프레임 조작이 된다(M2) — 시험: 통과 · 앱이 Electron 신호로 대신하면 T6~T11 1회 6/6, 3회 18/18, 대화 상자 거절 0.1초 안 (엔진만으로는 내려받기 거절, 대화 상자 60초 멈춤) · 감수: Electron 에는 prompt() 창이 없어 T7 에서 뺐고 다른 출처 프레임은 못 들어감 · 검증기: T-03 · 상세: docs/decisions/T-03-v2-trial.md · 깨지면: 큼

## 화면
- 창 하나: 위에 탭 줄(탭 id, 제목, 주인 표지: 작업 공간 이름 또는 "사람"), 아래에 지금 탭의 웹 화면. 주소창은 보기만.

## Windows로 옮길 때 바꿀 곳
- 운영체제 가정은 `src/main/paths.mjs` 와 `src/main/engine.mjs` 의 엔진 패키지 이름 두 곳에 모은다: 소켓 경로(맥 유닉스 소켓 → Windows 이름 있는 파이프 `\\.\pipe\mab-<사용자>`, 0700/0600 대신 파이프 권한), 엔진 데몬 소켓 폴더(`/tmp/mab-ab-<uid>`), 엔진 실행 파일 패키지(`@agent-browser/cli-darwin-arm64` → Windows 판), 앱 자리(`~/Library/Application Support` → `%APPDATA%`), 창 모양(`titleBarStyle: hiddenInset`).
- 새 층(`mab js`, 영수증, 작업 공간, `mab skill`)은 소켓 요청과 탭 관리만 쓰고 운영체제를 모른다. 경로는 `path` 로만 합친다.
- 사내 시스템 대비: 프레임(T11)·팝업(T6)·대화 상자(T7)는 이번에 시험으로 묶는다. 오래된 화면의 인증서 경고·인트라넷 프록시는 Windows 판에서 본다.

## 마일스톤 지도
- M0 최소판 · 장면 S1 · 예상 2시간 (판정 보고의 단계 0·1) ✅ (2026-12-08)
- M1 섞임 막기 · 장면 S2 · 예상 1시간 (판정 보고의 단계 2) ✅ (2026-12-08)
- M2 한 번에 여러 동작·영수증·대화 상자·파일·프레임 · 장면 S3 · 예상 2시간 ✅ (2026-12-08)
- M3 작업 공간·`mab skill`·ego-lite 비교 · 장면 S4, S5, S6 · 예상 1.5시간 ✅ (2026-12-08)

## 살아 있는 세 줄
- 깨진 가정(M3): "사람 탭은 openedBy 로 가린다"가 새 창(opener)·다시 받아 쓰기·페이지가 스스로 닫는 탭에서 구멍(확인·리뷰가 찾음) → 받아 쓰기가 opener 를 지우고, 죽은 탭은 치움
- 계획 밖 결정: 누적 0번 (M3 0) · 계획 변경: S4 재는 법을 쌍둥이 과제 문서에 맞춤(가장 긴 호출 칸, 승인)
- 다음 장면: 없음(2판 끝)

## 나중에
- 다듬기: 비밀번호 가리기 화면 표시, `pdf`(Page.printToPDF 없음), 사람 클릭과 에이전트 명령 충돌 막기, 프로필, 브라우저 신원(UA) 설정
- 앞과 꼬리에 서로 다른 `--tab` 을 적으면 지금은 꼬리가 말없이 이김(M0 잠긴 시험 tests/cli-args.test.mjs). 거절로 바꿀지 주인 결정. 남의 탭 id 를 적는 것을 작업 공간 주인으로 막을지도 다음 판 후보
- 사람에게 넘기기·이어받기(handOff/takeOver) 구현과 로그인 유지(2판은 명령 자리와 안내만)
- 고급용 CDP 직접 호출 통로
- Windows 판(최종 쓰임새: 회사 PC 사내 시스템). 위 "Windows로 옮길 때 바꿀 곳"
- 배포·서명
- 나가기 전 확인(beforeunload)을 건 쪽은 open 이 곧바로 실패하고 쪽에 남음(M2-4 리뷰 nice). 사내 입력 화면에서 흔하면 will-prevent-unload 로 다룸
- 경고창 과제 T7 이 ego 보다 느림(2.79초 대 0.83초): 풀기 한 번에 약 270ms 는 Electron 이 그린 창 위 상자를 닫는 시간(-cancel-dialogs 가 그만큼 주 스레드를 잡음, 앱 로그로 잼), 여는 누르기 약 450ms. 상자를 처음부터 그리지 않는 길을 3판에서 봄
- 쌍둥이 과제 T12~T21 중 로그인이 든 과제는 실제 계정 없이, 로컬 시험 서버나 공개 연습 사이트에서 사람이 직접 로그인하는 흐름으로 3판에서 다룸(주인 결정, 2026-12-08)
- commands.mjs 의 run 가지를 "앱이 직접 하는 명령 표"로 나누기(M2-4 리뷰 nice), mab 명령줄 120초 한도와 엔진 --timeout 300초 상한 맞추기, 엔진 소켓 폴더의 .target 파일 sweep
- 작업 공간 가로채기: tab release 는 누구 탭인지 안 봐서 release 뒤 adopt 로 남의 작업 공간 탭을 옮길 수 있음, 주인 없는 남의 에이전트 탭도 adopt 됨(M3-5 리뷰 nice, D-03 감수 범위)
- 사람 탭에 엔진 close 를 보내면 {"closed":true} 인데 탭은 남음(데몬만 닫힘), 받아 쓰지 않은 사람 탭에도 click·eval 이 감, 페이지가 window.close() 로 사람 탭을 스스로 닫는 것은 막지 못함
- 비교: compare.mjs 종료 코드가 ego 성공을 안 봄, 바이트 차이가 끝내기 답 고정 몫이라 끝내기 답을 빼고 재는 판 더하기, T8 판정 강화
- skill 한 줄씩: download 저장 폴더가 없을 때, 스크립트 끝에서 바로 s.finish() 해도 됨. finish 도중 늦게 생긴 새 창이 사라진 작업 공간 id 를 단 채 남음, space-create 실패 때 빈 작업 공간
- 2판 합치기 전 Codex 리뷰 nice(.rail/review/v2-merge-codex.json): wait --url 이 시간 초과·대화 상자로 빠져도 주소만 맞으면 성공, 닫힌 탭의 빈 주소가 ** 에 맞음 · compare 가 마지막 finish 실패를 성공 수에 안 셈 · 다리 붙이기 실패 때 다리 없는 탭이 목록에 남고 space-create 가 만든 작업 공간을 안 지움
