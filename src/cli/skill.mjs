// mab skill: 에이전트가 처음 읽는 안내문(판에 맞게 이 파일 하나로 출력). 8KB 를 넘기지 않는다(tests/skill.test.mjs).
export const SKILL = `# mab — 에이전트용 브라우저 안내 (my-agent-browser 2판)

앱이 떠 있어야 한다(꺼져 있으면 종료 코드 3: 그 폴더에서 \`npm start\`). 탭은 t3 같은 id 로 가리키고, id 는 호출이 바뀌어도 남는다.

## 기본: 스크립트 한 번에 여러 동작 (mab js)
한 호출에 열기·누르기·기다리기·읽기를 몰아 하고, 다음 판단에 필요한 것만 console.log 한다.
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
- 스크립트는 Node(ESM, 꼭대기 await)에서 돈다. 페이지 안 코드는 \`p.eval(fn, arg)\` 안에만(바깥 변수 못 읽음, arg 는 JSON 하나). 파일은 \`await import("node:fs")\`.
- 매 호출은 새 프로세스: 변수는 사라지고 탭·작업 공간 id 는 남는다. 다음 호출에서 \`tab("t5")\`, \`await space("s2")\`.
- 마지막 줄에 \`return 값\` 하면 JSON 한 줄로 찍힌다.
- \`mab js -e '<코드>'\` 나 \`mab js 파일.mjs\` 도 된다. 전체 시간 한도: \`mab js --timeout-ms 60000 …\`(넘기면 멈추고 종료 코드 1, 연 탭은 남음).
- 막힌 것: 쿠키·저장소 전체 지우기(\`cookies clear\`, \`storage local|session clear\`)는 사람의 로그인이 풀려 거절된다. 하나만 지우려면 \`cookies set <이름> "" --expires 1\` 나 \`eval\` 로 \`localStorage.removeItem\`. 없는 파일 \`upload\` 도 거절된다.
- 쿠키·저장소는 이름(키)만 보이고 값은 \`<쿠키 값 가림>\`·\`<저장소 값 가림>\` 으로 가려진다. 주소의 ticket·token·session 같은 값도 \`<표 가림>\`. 로그인은 사람이 앱 창에서 한다. \`state save|show\` 는 거절. 한계: \`eval\` 로 쿠키를 뒤집거나 인코딩하는 것은 못 막는다. 비밀번호 칸이 있는 쪽(숨은 칸 포함)과 사람 차례 탭에서는 \`eval\`·\`wait --fn\`·\`p.eval\` 이 실행 전에 \`secret_script\` 로 거절된다(읽기는 snapshot·get).

## 전역
- \`await newSpace(이름, { url })\` → { id, tab, newTab(url), tabs(), adopt(탭id), finish({ keep }) }
- \`await space("s2")\` 이미 연 작업 공간 다시 잡기 · \`tab("t3")\` · \`await newTab(url, { space })\` · \`await tabs()\` · \`release("t3")\` · \`sleep(ms)\`

## 탭(Page) 메서드
- 이동: \`goto(url)\` \`reload()\` \`back()\`
- 동작: \`click(sel)\` \`dblclick\` \`hover\` \`focus\` \`check\` \`uncheck\` \`fill(sel, 글)\` \`type(sel, 글)\` \`press("Enter")\` \`select(sel, 값)\`
- 읽기: \`title()\` \`url()\` \`text(sel="body")\` \`value(sel)\` \`attr(sel, 이름)\` \`count(sel)\` \`html(sel)\` \`eval(fn, arg)\`
- 구조: \`snapshot({ interactive: true, compact: true, selector })\` → 글(@e12 같은 ref 를 sel 로 씀). 쪽 전체 글이 필요하면 eval 로 필요한 것만 뽑는 편이 짧다.
- 기다리기: \`waitFor(sel, { state: "hidden", timeout })\`(state 는 hidden·detached 만, 없으면 보일 때까지) \`waitForURL("**/done")\` \`waitForText("끝")\` \`waitForLoad()\` \`waitForFunction(fn, arg)\` (ms, 기본 시간 제한 있음)
- 파일: \`upload(sel, ["a.pdf"])\`(고르기만, 제출은 따로) \`download(sel, "저장/경로.pdf")\` → { file, path, size } · \`screenshot("a.png")\`
- 요청: \`fetch(url, { method, headers, body, saveAs })\` 페이지 쿠키로(window.fetch), saveAs 면 파일로 저장
- 프레임(같은 출처): \`p.frame("iframe#x")\`, 안쪽은 \`p.frame(["frame[name=top]", "frame[name=left]"])\` → \`text(sel)\` \`click(sel)\` \`fill(sel, 글)\` \`eval((document, arg) => …)\`. 프레임 이름은 먼저 \`p.eval(() => [...document.querySelectorAll("frame,iframe")].map(f => f.name || f.id))\` 로 본다
- 대화 상자: \`acceptDialog(글?)\` \`dismissDialog()\` \`dialog()\`(떠 있으면 {type,message})
- \`close()\` · \`run("엔진", "명령", …)\` 은 아래 한 줄 명령과 같다(고급)

선택자: CSS, \`text=보이는 글\`(누르기·채우기 같은 동작에만), 스냅샷 ref \`@e12\`, \`xpath=…\`. 하나로 정해져야 한다.

## 영수증(receipt)
누르기·채우기·이동 같은 동작 답에는 일이 있을 때만 \`receipt\` 가 붙는다. 없으면 아무 일도 없던 것.
- \`popups: ["t7"]\` 새 창이 새 탭 t7 로 열림(원래 탭은 그대로) → \`tab(r.receipt.popups[0])\`
- \`dialog: { type, message }\` 대화 상자가 떠 있음 → 먼저 \`acceptDialog()\` / \`dismissDialog()\`
- \`url\` 누른 뒤 주소가 바뀜 · \`downloads: [{ file, path, size }]\` 누르기로 받은 파일(앱 내려받기 폴더)
\`\`\`js
const r = await p.click("a[target=_blank]")
const w = tab(r.receipt.popups[0]); console.log(await w.title())
\`\`\`

## 대화 상자
alert·confirm 이 뜬 탭은 dialog 말고 다른 명령을 곧바로 거절한다("대화 상자가 떠 있습니다 … dialog accept 또는 dialog dismiss"). 멈추지 않으니 그 말대로 처리하고 이어 간다. prompt() 창은 이 브라우저에 없다(페이지에 null).

## 작업 공간과 끝내기
- 일 하나 = 작업 공간 하나. 새로 여는 탭은 \`s.newTab(url)\`, 새 창으로 생긴 탭도 같은 공간에 든다.
- 끝나면 따로 마지막 호출로 \`(await space("s2")).finish({ keep: [] })\`: 에이전트 탭을 닫는다. 결과를 사람이 봐야 할 때만 \`keep: ["t5"]\`(그 탭은 사람에게 돌아감).
- 사람 탭(탭 목록 openedBy "human")은 닫히지 않는다. 쓰려면 \`s.adopt("t1")\`, 다 쓰면 finish 가 돌려준다.
- 사람이 직접 할 일(결재 확인·캡차)은 탭을 넘긴다("사람 차례" 마지막 줄).

## 사람 차례 (로그인이 풀렸을 때)
- 동작 답에 \`receipt.loggedOut\`(까닭 한 낱말)이 오거나 어떤 명령이 \`사람 차례입니다\` 로 거절되면(code \`human_turn\`, 종료 코드 1) 서버가 로그인을 잊은 것이다. 그 탭은 사람 차례다: 앱 창에 띠가 뜨고 사람이 로그인한다. **AI 는 로그인하지 않는다**(비밀번호 칸 입력은 거절된다).
- 사람 차례인 탭은 읽기(snapshot, get, screenshot)만 된다(기본 인증을 기다리는 탭은 get url·title·text·count, snapshot, screenshot). 동작(hover·scroll·focus 포함)·eval·open 은 거절된다. 답이 나간 뒤 같은 쪽에 로그인 칸이 새로 생겨도 다음 동작이 \`human_turn\` 으로 거절된다. 다른 탭은 그대로 쓴다.
- 기다리기: \`mab --tab t3 wait-human [--timeout-ms 600000]\`(스크립트에서는 \`await p.waitHuman()\`). 사람이 "다 했음"을 누르면 \`{waited:true, before:"풀리기 전 주소", now}\` 로 돌아온다. 사람 차례가 아니면 곧바로 \`{waited:false}\`. 한도(기본 30분)를 넘으면 종료 코드 1.
- 돌아오면 \`before\` 주소를 열어 하던 쪽부터 이어 한다.
- 넘기기: \`mab --tab t3 handoff "메모"\`(\`await p.handoff("메모")\`)로 사람 차례를 연 뒤 wait-human. \`takeover\`(\`await p.takeover()\`)는 스스로 넘긴 탭만 되찾고, 로그인 풀림 차례는 거절(종료 코드 1).

## 한 줄 명령 (가볍게 하나만 볼 때)
\`\`\`
mab tab list | tab create --url <주소> [--space s2] | tab close <id> | tab adopt <id> --space s2 | tab release <id>
mab space create [이름] | space list | space finish s2 [--keep t5]
mab --tab t3 get title | snapshot -i -c | click "<sel>" | fill "<sel>" "글" | open <주소>
mab --tab t3 wait-human | dialog accept | download "<sel>" 저장.pdf | upload "<sel>" a.txt | eval "document.title"
\`\`\`
--tab 없는 탭 명령은 거절(종료 코드 2). 답은 JSON 한 줄, 실패는 표준 오류 한 줄(종료 코드 1).

## 아끼기
- 관찰은 다음 동작을 고를 만큼만: 구조는 \`snapshot({interactive:true, compact:true})\`, 값은 eval 로 필요한 것만. 사진은 화면을 봐야 할 때만.
- 뜻대로 안 되면 되풀이하지 말고 지금 쪽을 보고(url, snapshot) 고친다. 오류 글에 다음에 할 일이 있다.
- 결과가 보이면 멈춘다. 같은 결과를 다시 확인하지 않는다.
- 하지 않는 것: 로그인·실제 제출(사람에게 묻기), 엔진 batch·connect·--cdp·--session 옵션(거절됨).
`
