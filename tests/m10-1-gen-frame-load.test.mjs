// M10-1-gen 시험 모드 앱 시험 (판정 B, 조정자 2026-12-09). 늦은 단추를 기다리는 동안 칸(iframe)이 차례로 계속 적재되면(60개, 35ms 간격, 단추가 뜬 뒤까지 이어짐)
// 칸 적재는 "본 문서 세대"(mainDocGenOf: 주 프레임 이동·새 문서·렌더러 죽음만)를 올리지 않으므로 click 은 doc_changed 없이 성공해야 한다.
//  1) [지금 실패해야 함] 칸 적재가 계속되는 쪽에서 click #late 를 3번(탭 3개) 하면 3번 모두 ok·제목 CLICKED, doc_changed 0회. 지금 코드는 칸 적재마다 세대가 올라 거의 늘 doc_changed (몇 번 중 몇 번 실패했는지는 시험 출력 "[사실]" 줄과 보고에 적는다).
//     `mainDocGenOf` 는 앱이 밖으로 내놓지 않으므로(탭 함수, 소켓 없음) 관찰은 "칸 적재 쪽에서 doc_changed 0회" 로 한다.
//  2) [지금도 통과] 기다리는 사이 주 프레임이 다른 쪽(open)으로 옮겨 가 그 쪽에 보이는 비밀번호 칸이 있으면 click 은 doc_changed·엔진에 안 감(단추 안 눌림), 탭은 엄격.
//  3) [지금도 통과] 기다리는 사이 쪽 안 #이동(hash)과 함께 보이는 비밀번호 칸이 생기면 click 은 doc_changed·단추 안 눌림, 탭은 엄격 — 쪽 안 이동도 본 문서 세대를 올려야 한다는 못.
// 흉내 쪽은 시험 안 127.0.0.1 http 서버. 비밀번호 칸은 값 없이 모양만(값을 넣지 않는다). 사진 없음.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, startApp } from './m10-1-gen-app-helper.mjs'

const pg = (b) => `<!doctype html><title>T</title><body>${b}</body>`
const BTN = `setTimeout(()=>{const b=document.createElement('button');b.id='late';b.onclick=()=>{document.title='CLICKED'};b.textContent='x';document.body.appendChild(b)},1500)`
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' })
  if (u.pathname === '/inner') return setTimeout(() => res.end(pg('inner ' + u.searchParams.get('i'))), 20)
  if (u.pathname === '/many') return res.end(pg(`<script>for(let i=0;i<60;i++)setTimeout(()=>{const f=document.createElement('iframe');f.src='/inner?i='+i;f.style.width='40px';f.style.height='20px';document.body.appendChild(f)},300+i*35);${BTN}</script>`))
  // 주 프레임 이동: 0.7초 뒤 /pwdoc 으로 옮겨 간다. /pwdoc 에는 보이는 비밀번호 칸과 같은 늦은 단추가 있다.
  if (u.pathname === '/mover') return res.end(pg(`<script>setTimeout(()=>{location.href='/pwdoc'},700);${BTN}</script>`))
  if (u.pathname === '/pwdoc') return res.end(pg(`<input type=password id=pw><script>${BTN}</script>`))
  // 쪽 안 이동: 0.7초 뒤 #moved 로 옮기며 같은 순간 보이는 비밀번호 칸을 만든다.
  if (u.pathname === '/hashmover') return res.end(pg(`<script>setTimeout(()=>{location.hash='moved';const i=document.createElement('input');i.type='password';i.id='pw';document.body.appendChild(i)},700);${BTN}</script>`))
  res.end(pg('x'))
})
let app
let base
const front0 = frontApp()
let frontMid = ''
const report = []
test.before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
  app = await startApp('m101gf')
})
test.after(async () => {
  await app?.stop()
  server.close()
  console.log('  [사실] ' + JSON.stringify(report))
  console.log(`  (앞 앱 이름: 시작 전 ${front0}, 도중 ${frontMid}, 끝난 뒤 ${frontApp()})`)
})

async function clickLate(route) {
  const made = await app.send({ op: 'tab-create', url: base + route })
  assert.ok(made.ok, JSON.stringify(made))
  const tab = made.data.id
  try {
    await sleep(300)
    const r = await app.send({ op: 'run', tab, args: ['click', '#late'] })
    frontMid = frontApp()
    const title = (await app.send({ op: 'run', tab, args: ['get', 'title'] })).data?.title
    const info = (await app.send({ op: 'tab-list' })).data.tabs.find((t) => t.id === tab)
    return { r, title, strict: !!info?.strict }
  } finally {
    await app.send({ op: 'tab-close', tab }).catch(() => {})
  }
}

test('1 [지금 실패해야 함] 칸 적재가 계속돼도 click #late 는 3번 모두 성공하고 doc_changed 0회', async () => {
  const outs = []
  for (let i = 0; i < 3; i++) outs.push(await clickLate('/many'))
  const changed = outs.filter((o) => o.r.code === 'doc_changed').length
  const ok = outs.filter((o) => o.r.ok === true && o.title === 'CLICKED').length
  report.push({ name: '칸 적재 중 click', tries: 3, docChanged: changed, okAndClicked: ok, codes: outs.map((o) => o.r.code ?? 'ok') })
  console.log(`  [칸 적재 중 click] 3번 중 성공 ${ok}번, doc_changed ${changed}번, 실패 ${3 - ok}번`)
  assert.equal(changed, 0, `칸 적재만으로 doc_changed ${changed}/3: ${JSON.stringify(outs.map((o) => o.r.code ?? 'ok'))}`)
  assert.equal(ok, 3, `성공 ${ok}/3: ${JSON.stringify(outs.map((o) => [o.r.ok, o.r.code, o.title]))}`)
})

test('2 [지금도 통과] 기다리는 사이 주 프레임이 비밀번호 칸 있는 다른 쪽으로 옮겨 가면 click 은 doc_changed, 단추 안 눌림, 탭 엄격', async () => {
  const { r, title, strict } = await clickLate('/mover')
  report.push({ name: '주 프레임 이동', ok: r.ok, code: r.code, title, strict })
  assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200))
  assert.equal(r.code, 'doc_changed', JSON.stringify(r).slice(0, 200))
  assert.notEqual(title, 'CLICKED', '단추가 눌림')
  assert.ok(strict, '탭이 엄격이 아님')
})

test('3 [지금도 통과] 기다리는 사이 쪽 안 #이동과 함께 비밀번호 칸이 생기면 click 은 doc_changed, 단추 안 눌림, 탭 엄격', async () => {
  const { r, title, strict } = await clickLate('/hashmover')
  report.push({ name: '쪽 안 #이동', ok: r.ok, code: r.code, title, strict })
  assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200))
  assert.equal(r.code, 'doc_changed', JSON.stringify(r).slice(0, 200))
  assert.notEqual(title, 'CLICKED', '단추가 눌림')
  assert.ok(strict, '탭이 엄격이 아님')
})
