// M11-8 재현 (3): 사람 차례가 아닌 엄격 탭(사람이 "다 했음"을 누른 뒤)에서 select --index·pick·dialog accept <글> 이 strict_tab 으로 거절되는지 잠근다.
//  잠금 시험: 지금 통과하면 "지금도 통과", 실패하면 그 결과를 보고한다(결과는 [사실] 줄에 적는다).
//  엄격 탭 만드는 법: 비밀번호 칸이 있는 127.0.0.1 쪽을 연 것만으로 엄격이 된다(로그인은 하지 않음). 칸은 1.5초 뒤 쪽에서 지워지고, 시험 도우미 human-done 으로 사람 차례를 끝낸다. 탭은 계속 엄격이다.
//  대조: 같은 서버를 호스트 이름 localhost 로 연 탭(엄격 아님)은 select --index 가 되고 쪽이 값을 받는다.
//  쪽이 받은 값은 쪽이 시험 서버(/seen)로 알려 직접 센다. pick 은 거절돼야 하니 파일 창이 열리지 않는다(열리려 하면 가로채기가 취소함).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { frontApp, serve, sleep, startApp } from './m11-8-app.mjs'

const TYPED = '합성일반글-m118'
const front = [frontApp()]
let app, site, strictTab, plainTab, file
const seen = () => site.hits.filter((h) => h.startsWith('/seen'))
const page = (pw) => `<!doctype html><meta charset="utf-8"><title>s</title><body>${pw ? '<input id=pw type=password><script>setTimeout(() => document.getElementById("pw").remove(), 1500)</script>' : ''}
<select id=d onchange="fetch('/seen?k=select&v='+encodeURIComponent(this.value))"><option value=a>One</option><option value=b selected>Two</option><option value=c>Three</option></select>
<button id=pk onclick="document.getElementById('f').click()">pick</button><input id=f type=file onchange="fetch('/seen?k=file&v='+this.files.length)">
<button id=b onclick="const v = prompt('이름?', '기본값'); fetch('/seen?k=prompt&v='+encodeURIComponent(String(v)))">p</button></body>`
test.before(async () => {
  site = await serve((req, res, u) => {
    if (u.pathname === '/seen') { res.writeHead(204); res.end(); return true }
    if (u.pathname === '/pw' || u.pathname === '/plain') { res.writeHead(200, { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' }); res.end(page(u.pathname === '/pw')); return true }
    return false
  })
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'm118f-')), 'a.txt'); fs.writeFileSync(file, 'x')
  app = await startApp('m118s')
  front.push(frontApp())
})
test.after(async () => {
  site.srv.close(); fs.rmSync(path.dirname(file), { recursive: true, force: true })
  const left = await app.stop()
  front.push(frontApp())
  console.log(`앞 앱 이름 시작 전/중/뒤: ${front.map((f) => JSON.stringify(f)).join(' / ')} · 남은 엔진 pid 파일 ${left.daemonPidFiles} · 앱 종료 ${left.exited}`)
})
const infoOf = async (id) => (await app.send({ op: 'tab-list' })).data?.tabs?.find?.((t) => t.id === id)

test('준비: 비밀번호 칸 쪽을 연 탭이 엄격이 되고, "다 했음" 뒤에도 엄격이며 사람 차례가 아니다', async () => {
  strictTab = await app.open(site.base('127.0.0.1') + '/pw')
  let strict = false
  for (let i = 0; i < 20 && !strict; i++) { await app.run(strictTab, ['get', 'title']); strict = (await infoOf(strictTab))?.strict; if (!strict) await sleep(300) }
  assert.ok(strict, '탭이 엄격이 아님(시험 준비 실패)')
  await sleep(1800) // 비밀번호 칸이 쪽에서 사라진 뒤
  const d = await app.send({ op: 'human-done', tab: strictTab, helper: true })
  const t = await infoOf(strictTab)
  console.log(`  [사실] human-done ok=${d.ok} · strict=${!!t?.strict} · humanTurn=${JSON.stringify(t?.humanTurn ?? null)}`)
  assert.equal(!!t?.strict, true)
  assert.equal(t?.humanTurn, undefined, '사람 차례가 아직 안 끝남(시험 준비 실패)')
})
test('대조: 같은 서버를 localhost 로 연(엄격 아닌) 탭은 select --index 0 이 되고 쪽이 값을 받는다', async () => {
  plainTab = await app.open(site.base('localhost') + '/plain')
  assert.equal(!!(await infoOf(plainTab))?.strict, false, '시험 쪽 문제: 이 탭은 엄격이 아니어야 함')
  const before = seen().length
  const r = await app.run(plainTab, ['select', '#d', '--index', '0'])
  await sleep(500)
  console.log(`  [사실] 대조 select --index 0: ok=${r.ok} code=${r.code} · 쪽이 받은 신호 ${seen().slice(before).join(',')}`)
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200))
  assert.ok(seen().slice(before).includes('/seen?k=select&v=a'), '쪽이 값을 못 받음')
})
test('엄격 탭: select --index 0 은 strict_tab 이고 쪽이 값을 받지 않는다', async () => {
  const before = seen().length
  const r = await app.run(strictTab, ['select', '#d', '--index', '0'])
  await sleep(600)
  const got = seen().slice(before)
  console.log(`  [사실] select --index: ok=${r.ok} code=${r.code} · 쪽이 받은 신호 ${got.length}개`)
  assert.equal(r.ok, false); assert.equal(r.code, 'strict_tab')
  assert.deepEqual(got, [], '쪽이 값을 받음')
  assert.equal((await app.run(strictTab, ['eval', 'document.getElementById("d").value'])).data?.result ?? 'b', 'b')
})
test('엄격 탭: pick 은 strict_tab 이고 쪽이 파일을 받지 않는다(파일 창이 열리지 않는다)', async () => {
  const before = seen().length
  const r = await app.run(strictTab, ['pick', '#pk', file])
  await sleep(600)
  const got = seen().slice(before)
  console.log(`  [사실] pick: ok=${r.ok} code=${r.code} · 쪽이 받은 신호 ${got.length}개`)
  assert.equal(r.ok, false); assert.equal(r.code, 'strict_tab')
  assert.deepEqual(got, [], '쪽이 파일을 받음')
})
test('엄격 탭: prompt 가 뜬 채 dialog accept <글> 은 strict_tab 이고 상자는 그대로, 쪽은 글을 받지 않는다', async () => {
  const before = seen().length
  const opened = await app.run(strictTab, ['click', '#b'])
  assert.equal(opened.data?.receipt?.dialog?.type, 'prompt', JSON.stringify(opened).slice(0, 200))
  const r = await app.run(strictTab, ['dialog', 'accept', TYPED])
  console.log(`  [사실] dialog accept <글>: ok=${r.ok} code=${r.code}`)
  assert.equal(r.ok, false); assert.equal(r.code, 'strict_tab')
  assert.equal(JSON.stringify(r).includes(TYPED), false, '답에 넣은 글이 있음')
  assert.equal((await app.run(strictTab, ['dialog', 'status'])).data?.hasDialog, true, '거절했는데 상자가 풀림')
  const dis = await app.run(strictTab, ['dialog', 'dismiss'])
  await sleep(500)
  const got = seen().slice(before)
  console.log(`  [사실] 거절 뒤 쪽이 받은 신호(정리 dismiss 뒤): ${got.join(',')}`)
  assert.equal(dis.ok, true)
  assert.ok(!got.some((h) => h.includes(encodeURIComponent(TYPED))), '쪽이 넣은 글을 받음')
})
