// mab skill: 에이전트가 처음 읽는 안내문(판에 맞게 이 파일 하나로 출력). 8KB 를 넘기지 않는다(tests/skill.test.mjs).
export const SKILL = `# mab — 에이전트용 브라우저 안내 (my-agent-browser 2판)

앱이 떠 있어야 한다(꺼져 있으면 종료 코드 3: \`npm start\`). 탭은 t3 같은 id 로 가리키고 남는다.

## 기본: 스크립트 한 번에 여러 동작 (mab js)
한 호출에 열기·누르기·기다리기·읽기를 몰아 하고 필요한 것만 찍는다.
\`\`\`bash
mab js <<'EOF'
const s = await newSpace("책 목록 모으기")      // 작업 공간 + 첫 탭(s.tab)
const p = s.tab
await p.goto("https://books.toscrape.com/")
await p.click("text=Travel")
await p.waitFor("article.product_pod")
console.log(s.id, p.id, await p.eval(() => [...document.querySelectorAll("h3 a")].map(a => a.title)))
EOF
\`\`\`
- Node(ESM, 꼭대기 await)에서 돈다. 페이지 안 코드는 \`p.eval(fn, arg)\` 안에만(arg 는 JSON 하나).
- \`mab js -e '<코드>'\`, \`mab js 파일.mjs\` 도 된다. 한도 \`--timeout-ms 60000\`(넘기면 종료 1).
- 막힌 것: 쿠키·저장소 전체 지우기, 없는 파일 \`upload\`, \`state save|load\`·\`--restore\`·\`auth\`·\`--headers\`.
- 쿠키·저장소 값·주소의 ticket·token 값은 \`<쿠키 값 가림>\`·\`<저장소 값 가림>\`·\`<표 가림>\` 으로 가려진다. 로그인은 사람이 앱 창에서 한다.

## 로그인한 탭 (탭 목록에 strict)
비밀번호 칸이 보인 적·사람 차례가 열린 적·로그인한 사이트를 연 적·칸을 읽지 못한 적이 있는 탭은 닫힐 때까지 읽기·동작만 된다: snapshot·get text|title|url|count|box|value·screenshot, open·click·fill·press·select·find·wait·upload·download·dialog·\`frame <선택자>\`. 그 밖(eval·\`p.eval\`·\`fetch\`·\`html\`·\`attr\`·\`snapshot --frame\`·\`wait --fn\`·쿠키·저장소·네트워크·콘솔)은 \`strict_tab\`(종료 코드 1). 읽기는 snapshot·ref(\`click @e3\`)·get text 로. \`wait --fn\` 대신 \`wait --text 끝\`·\`wait "#결과"\`·\`wait --url 무늬\`, select 는 실패 때 나온 목록의 값. 비밀번호 칸 쪽 eval 은 \`secret_script\`.

## 전역
- \`await newSpace(이름, { url })\` → { id, tab, newTab(url), tabs(), adopt(탭id), finish({ keep }) }
- \`await space("s2")\` 연 작업 공간 다시 잡기 · \`tab("t3")\` · \`await newTab(url, { space })\` · \`await tabs()\` · \`release("t3")\` · \`sleep(ms)\`

## 탭(Page) 메서드
- 이동: \`goto(url)\` \`reload()\` \`back()\`
- 동작: \`click(sel)\` \`dblclick\` \`hover\` \`focus\` \`check\` \`uncheck\` \`fill(sel, 글)\` \`type(sel, 글)\` \`press("Enter")\` \`select(sel, 값)\`
- 읽기: \`title()\` \`url()\` \`text(sel="body")\` \`value(sel)\` \`attr(sel, 이름)\` \`count(sel)\` \`html(sel)\` \`eval(fn, arg)\`
- 구조: \`snapshot({ interactive: true, compact: true, selector })\` → 글(@e12 같은 ref 를 sel 로).
- 기다리기: \`waitFor(sel, { state: "hidden", timeout })\`(hidden·detached 만) \`waitForURL("**/done")\` \`waitForText("끝")\` \`waitForLoad()\` \`waitForFunction(fn, arg)\` (ms)
- 파일: \`upload(sel, ["a.pdf"])\`(고르기만) \`download(sel, "저장/경로.pdf")\` → { file, path, size } · \`screenshot("a.png")\`
- 요청: \`fetch(url, { method, headers, body, saveAs })\` 페이지 쿠키로, saveAs 면 파일로 저장
- 칸(같은 출처, 로그인 안 한 탭): \`p.frame(["frame[name=top]", "iframe#x"])\` → \`text\` \`click\` \`fill\` \`eval((document, arg) => …)\`. 아니면 아래 칸 안내
- 대화 상자: \`acceptDialog(글?)\` \`dismissDialog()\` \`dialog()\`
- \`close()\` · \`run("엔진", "명령", …)\` 은 아래 한 줄 명령과 같다

선택자: CSS, \`text=보이는 글\`(동작에만), \`@e12\`, \`xpath=…\`, 스냅샷 줄 \`[ref=e5, loc=…]\` 의 \`loc=href:…\`·\`loc=css:…\`·\`loc=role:역할[name="…"]\`(쪽에서 하나일 때만. role 은 click·fill·check·hover 만). 여러 개 걸리면 거절·후보 셋: ref 나 \`선택자 >> nth=N\`(0부터).

## 화면 안만 (snapshot)
- 첫 줄은 머리말 \`[탭 t3 · 작업 공간 s1 "이름" · 탭 N개]\`. 화면 안만 보이고 잘렸으면 끝에 \`- (아래에 더 있음 …)\`: \`scroll down\` 뒤 다시 snapshot 하거나 \`snapshot --full\`(쪽 전체).
- \`-s <선택자>\`·\`--delta\` 는 자르지 않아 화면 밖도 나온다.

## 칸(frame·iframe)
snapshot 한 번에 모든 칸 글이 머리 줄 \`- frame "이름" (출처) [ref=e5]:\` 아래 들여 붙는다. 어느 칸의 ref 든 그대로 \`click @e9\`·\`fill @e9 글\`. 칸 구성이나 쪽이 바뀌었으면 "다시 snapshot" 한 줄 실패.
- 한 칸만 보기: \`snapshot --frame @e5\`(머리 줄 ref). 로그인한 탭은 \`frame @e5\` 뒤 \`snapshot\`, 끝나면 \`frame main\`.

## 영수증(receipt)
동작 답에는 일이 있을 때만 \`receipt\` 가 붙는다.
- \`popups: ["t7"]\` 새 창이 새 탭 t7 로 열림 → \`tab(r.receipt.popups[0])\`
- \`dialog: { type, message }\` 대화 상자가 떠 있음 → 먼저 \`acceptDialog()\`(prompt 는 \`acceptDialog("글")\`, 로그인 탭은 글 거절)·\`dismissDialog()\`. 다른 명령은 거절
- \`url\` 누른 뒤 주소가 바뀜 · \`downloads: [{ file, path, size }]\` 누르기로 받은 파일(앱 내려받기 폴더)

## 작업 공간과 끝내기
- 일 하나 = 작업 공간 하나. 끝나면 \`(await space("s2")).finish({ keep: [] })\` 로 에이전트 탭을 닫는다(사람이 볼 탭만 \`keep: ["t5"]\`).
- 사람 탭은 안 닫힌다. 쓰려면 \`s.adopt("t1")\`(finish 가 돌려준다).
- 탭은 작업 공간마다 10개까지(\`tab_limit\`: 닫을 탭 목록이 옴, 막은 새 창은 영수증에).
- 끊긴 에이전트·끝낸 작업 공간(\`--keep\` 탭)의 탭 되찾기: \`space reclaim\`(목록)·\`--into\`(받기).

## 사람 차례 (로그인이 풀렸을 때)
- 동작 답에 \`receipt.loggedOut\`이 오거나 명령이 \`사람 차례입니다\` 로 거절되면(code \`human_turn\`, 종료 코드 1) 서버가 로그인을 잊은 것이다. 사람이 앱 창에서 로그인한다. **AI 는 로그인하지 않는다**.
- 사람 차례인 탭은 읽기(snapshot, get, screenshot)만 된다(기본 인증 대기 탭은 get url·title·text·count 와 snapshot·screenshot). 동작·eval·open·\`frame\` 은 거절.
- 기다리기: \`mab --tab t3 wait-human [--timeout-ms 600000]\`. 사람이 "다 했음"을 누르면 \`{waited:true, before, now}\`, 아니면 \`{waited:false}\`(30분 뒤 종료 1).
- 넘기기: \`mab --tab t3 handoff "메모"\`(\`p.handoff\`)로 사람 차례를 열고 wait-human. \`takeover\`는 스스로 넘긴 탭만.

## 한 줄 명령
\`\`\`
mab tab list | tab create --url <주소> [--space s2] | tab close <id> | tab adopt <id> --space s2 | tab release <id>
mab space create [이름] | space list | space finish s2 [--keep t5] | space reclaim [<탭|작업 공간> --into s2]
mab --tab t3 get title | snapshot -i -c | click "<sel>" | fill "<sel>" "글" | open <주소>
mab --tab t3 wait-human | dialog accept | download "<sel>" 저장.pdf | upload "<sel>" a.txt | eval "document.title"
\`\`\`
--tab 없는 탭 명령은 거절(종료 코드 2). 답은 JSON 한 줄, 실패는 오류 한 줄 끝에 \`[code url=… committed=…]\`(종료 코드 1). 인자가 틀리면 종료 코드 2 에 '쓰는 법: mab …' 이 붙음.
- \`open\` 이 30초(\`--timeout <ms>\`)를 넘기면 멈추고 실패 줄에 \`committed\`·\`stopped\`·주소.
- 나가기 전 확인을 건 쪽: \`open\`·\`reload\`·\`back\`·\`forward\` 는 \`leave_blocked\`, click 은 \`receipt.leaveBlocked\`.
- 이동 중인 탭은 5초(\`--timeout <ms>\` 로 30초까지) 기다린 뒤 \`navigating\`(\`wait --load\`). eval 10초 넘으면 \`eval_timeout\`.
- 없는 요소: \`--timeout\` 없는 click·fill·get text 는 2초 조용하면 \`not_found_quiet\`. 오래는 \`wait <선택자>\`.

- 키 \`ControlOrMeta+a\` · \`select <sel> --index 2\`(없는 값이면 목록) · \`screenshot --clip x,y,w,h /절대.png\`
- 올리기 단추: \`pick "<단추>" a.txt\`(파일 없이 누르면 \`no_file\`).

- 이어 쓰기: \`mab js --keep 이름 [--space s2] -e '코드'\`(같은 이름이면 변수 이어짐, 한 작업 공간에 묶임, 로그인한 탭 안 됨, 여러 문장은 return 으로 값) · \`--stop 이름\` · \`--list\`.
- 설명: 동작 끝에 \`--label "글"\`(80자)이면 앱 창에 4초. 로그인한 탭은 \`strict_tab\`.

사진은 꼭 필요할 때만. 로그인·제출은 안 한다.
`

// `mab skill` 끝의 사이트 안내 이름 한 줄(M12-5). 기본 글과 합쳐 8192바이트를 넘지 않게 남은 바이트 안에서만 이름을 싣는다. 이름이 없으면 줄 없음.
export function siteListLine(names, budgetBytes = 8192 - Buffer.byteLength(SKILL)) {
  let line = '사이트 안내: mab skill'
  let shown = 0
  for (const n of names) {
    const next = `${line}${shown ? ' ·' : ''} ${n}`
    if (Buffer.byteLength(next) + 4 > budgetBytes) break // 줄 끝 줄바꿈·생략 표시 몫
    line = next
    shown++
  }
  if (!shown) return ''
  return `${line}${shown < names.length ? ' …' : ''}\n`
}
