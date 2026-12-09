// M11-2: 실제 앱(시험 모드, 임시 자리)과 로컬(127.0.0.1) 쪽으로 세 입력을 본다. 15초쯤 걸린다. 사진은 앱 탭 화면만(화면 전체 아님), 파일은 임시 폴더에만.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import zlib from 'node:zlib'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm112a-'))
const sockDir = fs.mkdtempSync('/tmp/m112s-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PAGES = {
  '/main': `<!doctype html><meta charset=utf-8><body style="margin:0"><div style="position:fixed;right:0;top:0;background:#fff;z-index:9"><input id=t value="hello world"><br>
<select id=s><option value=a>Apple</option><option value=b>Banana</option><option value=c>Cherry</option></select>
<select id=dup><option value=x>One</option><option value=x>Two</option><option value=y>Three</option></select>
<input id=v value="SECRETVALUE-123"></div>
<div style="height:1000px;background:rgb(255,0,0)"></div><div style="height:3000px;background:rgb(0,0,255)"></div></body>`,
  '/strict': `<!doctype html><meta charset=utf-8><body><input type=password style="display:none" value="zz"><select id=s><option value=a>Apple</option><option value=b>Banana</option></select></body>`,
}
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGES[q.url.split('?')[0]] ?? '') })
await new Promise((r) => web.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${web.address().port}`
let app
test.before(async () => {
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m112s-') && !sockDir.startsWith('/tmp/mab-ab-'))
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), log.slice(-200))
})
test.after(async () => {
  app?.kill('SIGTERM')
  await sleep(2500)
  if (app && app.exitCode === null) app.kill('SIGKILL')
  web.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})
const run = (tab, args) => send({ op: 'run', tab, args })
const open = async (p) => {
  const c = await send({ op: 'tab-create', url: base + p })
  await sleep(600)
  return c.data.id
}
const ev = async (tab, js) => (await run(tab, ['eval', js])).data?.result
// PNG: 크기(IHDR)와 첫 픽셀(첫 줄은 어느 필터든 첫 픽셀 = 원본 바이트)
// 화면 색은 색 관리로 채널이 조금 흔들린다(예: [255,0,22]): 채널마다 ±30 안이면 같은 색으로 본다.
const near = (px, want, tol = 30, msg) => assert.ok(px.length >= 3 && want.every((v, i) => Math.abs(px[i] - v) <= tol), `${msg ?? '색'}: ${JSON.stringify(px)} ≈ ${JSON.stringify(want)}`)
const pngInfo = (file) => {
  const b = fs.readFileSync(file)
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), ct = b[25]
  const bpp = ct === 6 ? 4 : 3
  const idat = []
  for (let o = 8; o < b.length; ) { const len = b.readUInt32BE(o); if (b.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len)); o += 12 + len }
  const raw = zlib.inflateSync(Buffer.concat(idat))
  return { w, h, px: [raw[1], raw[2], raw[3]], bpp }
}

test('가: press ControlOrMeta+a 로 입력 칸 글 전체 선택(맥은 엔진에 Meta 가 감), 한글 type·inserttext 가 그대로', async () => {
  const tab = await open('/main')
  await run(tab, ['click', '#t'])
  const p = await run(tab, ['press', 'ControlOrMeta+a'])
  assert.equal(p.ok, true, JSON.stringify(p))
  if (process.platform === 'darwin') assert.deepEqual(p.data, { pressed: 'Meta+a' })
  assert.equal(await ev(tab, `(() => { const e = document.getElementById('t'); return e.selectionStart + '-' + e.selectionEnd })()`), '0-11')
  assert.equal((await run(tab, ['type', '#t', '가나다'])).ok, true)
  assert.equal(await ev(tab, `document.getElementById('t').value`), '가나다')
  await run(tab, ['press', 'ControlOrMeta+a'])
  assert.equal((await run(tab, ['keyboard', 'inserttext', '라마바'])).ok, true)
  assert.equal(await ev(tab, `document.getElementById('t').value`), '라마바')
  await send({ op: 'tab-close', tab })
})

test('나: select --index 2 는 셋째 항목, 없는 값은 항목 목록과 code 이고 고른 값은 그대로, @ref 로도, 값이 겹치면 불일치를 알린다', async () => {
  const tab = await open('/main')
  const r = await run(tab, ['select', '#s', '--index', '2'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(await ev(tab, `document.getElementById('s').value`), 'c')
  const miss = await run(tab, ['select', '#s', 'Durian'])
  assert.equal(miss.ok, false)
  assert.equal(miss.code, 'no_option')
  assert.match(miss.error, /\[1\] 값 b "Banana"/)
  assert.equal(await ev(tab, `document.getElementById('s').value`), 'c', '아무것도 고르지 않음')
  const far = await run(tab, ['select', '#s', '--index', '9'])
  assert.equal(far.code, 'no_option')
  const snap = await run(tab, ['snapshot', '-i'])
  const ref = /combobox \[[^\]]*ref=(e\d+)/.exec(snap.data.snapshot)?.[1]
  assert.ok(ref, snap.data.snapshot)
  const byRef = await run(tab, [`select`, `@${ref}`, '--index', '0'])
  assert.equal(byRef.ok, true, JSON.stringify(byRef))
  // 여러 개 걸린 선택자는 M10 대로 아무것도 안 함
  const many = await run(tab, ['select', 'select', '--index', '0'])
  assert.equal(many.ok, false)
  // 같은 값(x)이 겹친 둘째 항목: 엔진이 첫째를 고르면 알린다
  const dup = await run(tab, ['select', '#dup', '--index', '1'])
  console.log('겹친 값 --index 1 →', dup.ok ? 'ok' : dup.code)
  if (dup.ok) assert.equal(await ev(tab, `document.getElementById('dup').selectedIndex`), 1)
  else { assert.equal(dup.code, 'select_mismatch'); assert.match(dup.error, /순번/) }
  await send({ op: 'tab-close', tab })
})

test('나: select 가 아닌 <input> 에 --index 를 해도 그 value 는 오류·목록에 없다', async () => {
  const tab = await open('/main')
  const r = await run(tab, ['select', '#v', '--index', '0'])
  assert.equal(r.ok, false)
  assert.ok(!JSON.stringify(r).includes('SECRETVALUE'), JSON.stringify(r))
  const r2 = await run(tab, ['select', '#v', 'nope'])
  assert.ok(!JSON.stringify(r2).includes('SECRETVALUE'), JSON.stringify(r2))
  await send({ op: 'tab-close', tab })
})

test('다: screenshot --clip 0,0,100,50 은 100×50(비율만큼) 그림이고 스크롤한 뒤에도 지금 화면 맨 위, 화면 밖·상대 경로는 거절', async () => {
  const tab = await open('/main')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm112p-'))
  try {
    const f1 = path.join(dir, 'a.png')
    const r = await run(tab, ['screenshot', '--clip', '0,0,100,50', f1])
    assert.equal(r.ok, true, JSON.stringify(r))
    const a = pngInfo(f1)
    assert.ok(a.w >= 100 && a.w % 100 === 0 && a.h * 2 === a.w, `${a.w}×${a.h}`)
    near(a.px, [255, 0, 0], 30, '빨간 영역')
    await ev(tab, `window.scrollTo(0, 1500)`)
    await sleep(300)
    const f2 = path.join(dir, 'b.png')
    assert.equal((await run(tab, ['screenshot', '--clip', '0,0,10,10', f2])).ok, true)
    near(pngInfo(f2).px, [0, 0, 255], 30, '스크롤한 뒤 지금 화면 맨 위(파란 띠)')
    const out = await run(tab, ['screenshot', '--clip', '0,0,5000,50', path.join(dir, 'c.png')])
    assert.equal(out.code, 'usage')
    assert.match(out.error, /화면/)
    assert.equal(fs.existsSync(path.join(dir, 'c.png')), false)
    const rel = await run(tab, ['screenshot', '--clip', '0,0,100,50', 'rel.png'])
    assert.equal(rel.code, 'usage')
    assert.match(rel.error, /쓰는 법: mab/)
    const tmp = await run(tab, ['screenshot', '--clip', '0,0,20,20'])
    assert.equal(tmp.ok, true)
    assert.ok(tmp.data.path.startsWith(os.tmpdir()) || tmp.data.path.startsWith('/var/folders') || tmp.data.path.startsWith('/private/var/folders'), tmp.data.path)
    fs.rmSync(tmp.data.path, { force: true })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
    await send({ op: 'tab-close', tab })
  }
})

test('로그인한 탭(숨은 비밀번호 칸): select --index·screenshot --clip 은 엔진 전 strict_tab', async () => {
  const tab = await open('/strict')
  await run(tab, ['get', 'title']) // 탐침이 한 번 돌게
  const a = await run(tab, ['select', '#s', '--index', '1'])
  assert.equal(a.code, 'strict_tab', JSON.stringify(a))
  const b = await run(tab, ['screenshot', '--clip', '0,0,10,10'])
  assert.equal(b.code, 'strict_tab', JSON.stringify(b))
  await send({ op: 'tab-close', tab })
})
