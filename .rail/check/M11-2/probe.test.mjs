// M11-2-check 탐침: 실제 앱(시험 모드, 임시 자리)에서 경계·실패 경로를 본다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm112c-'))
const sockDir = fs.mkdtempSync('/tmp/m112c-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const big = Array.from({ length: 6000 }, (_, i) => `<option value=v${i}>Item${i}</option>`).join('')
const PAGES = {
  '/p': `<!doctype html><meta charset=utf-8><body><input id=t value="hello"><select id=empty></select>
<select id=big>${big}</select><select id=dis><option value=a>A</option><option value=b disabled>B</option></select>
<select id=nov><option value="">Choose</option><option value=b>Bee</option></select>
<select id=mul multiple><option value=a>A</option><option value=b>B</option></select>
<select id=tok><option value="TOKEN-abc-SECRET">tok</option></select></body>`,
}
PAGES['/pw'] = `<!doctype html><meta charset=utf-8><body><input id=pw type=password value="PWSECRET-9"></body>`
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGES[q.url.split('?')[0]] ?? '') })
await new Promise((r) => web.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${web.address().port}`
let app
test.before(async () => {
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d)); app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'))
  console.log('APP_PID', app.pid)
})
test.after(async () => {
  app?.kill('SIGTERM'); await sleep(2500); if (app && app.exitCode === null) app.kill('SIGKILL')
  web.close(); fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sockDir, { recursive: true, force: true })
})
const run = (tab, args) => send({ op: 'run', tab, args })
const open = async (p) => { const c = await send({ op: 'tab-create', url: base + p }); await sleep(700); return c.data.id }
const ev = async (tab, js) => (await run(tab, ['eval', js])).data?.result

test('select 경계', async () => {
  const tab = await open('/p')
  const rs = {}
  for (const [k, a] of Object.entries({
    empty0: ['select', '#empty', '--index', '0'],
    big5500: ['select', '#big', '--index', '5500'],
    big4999: ['select', '#big', '--index', '4999'],
    dis1: ['select', '#dis', '--index', '1'],
    nov0: ['select', '#nov', '--index', '0'],
    mul1: ['select', '#mul', '--index', '1'],
    tokMiss: ['select', '#tok', 'zzz'],
    eqIdx: ['select', '#nov', '--index=1'],
    neg: ['select', '#nov', '--index', '-1'],
  })) { try { rs[k] = await run(tab, a) } catch (e) { rs[k] = { threw: String(e) } } console.log(k, JSON.stringify(rs[k]).slice(0, 600)) }
  assert.ok(!JSON.stringify(rs.empty0).includes('threw'))
  console.log('tok value in list?', JSON.stringify(rs.tokMiss).includes('TOKEN-abc'))
  await send({ op: 'tab-close', tab })
})

test('두 탭: 뒤에 가려진 탭에 clip 사진, 첫 탭 press ControlOrMeta+a 는 앞 탭만', async () => {
  const t1 = await open('/p')
  const t2 = await open('/p')
  const f = path.join(os.tmpdir(), `m112c-${Date.now()}.png`)
  const r = await run(t1, ['screenshot', '--clip', '0,0,100,50', f])
  console.log('hidden-tab clip', JSON.stringify(r))
  fs.rmSync(f, { force: true })
  // 다른 탭 초점 칸은 전체 선택이 걸리면 안 됨
  await ev(t2, `document.getElementById('t').focus(); document.getElementById('t').setSelectionRange(2,2)`)
  await ev(t1, `document.getElementById('t').focus()`)
  const p = await run(t1, ['press', 'ControlOrMeta+a'])
  console.log('press t1', JSON.stringify(p))
  console.log('t1 sel', await ev(t1, `document.getElementById('t').selectionStart+'-'+document.getElementById('t').selectionEnd`))
  console.log('t2 sel', await ev(t2, `document.getElementById('t').selectionStart+'-'+document.getElementById('t').selectionEnd`))
  await send({ op: 'tab-close', tab: t1 }); await send({ op: 'tab-close', tab: t2 })
})

test('clip 입력 경계', async () => {
  const tab = await open('/p')
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'm112cp-'))
  for (const [n, a] of Object.entries({
    zeroW: ['--clip', '0,0,0,50'], eq: ['--clip=0,0,100,50'], frac: ['--clip', '0.5,0.5,10.5,10.5'], neg: ['--clip', '-1,0,10,10'], spaces: ['--clip', '0, 0, 10, 10'],
    noargs: ['--clip'], five: ['--clip', '0,0,1,1,1'], exp: ['--clip', '1e2,0,10,10'],
  })) { const r = await run(tab, ['screenshot', ...a, path.join(d, n + '.png')]); console.log('clip', n, r.ok, r.code, (r.error || '').slice(0, 90)) }
  const nod = await run(tab, ['screenshot', '--clip', '0,0,10,10', path.join(d, 'nodir', 'x.png')]); console.log('nodir', nod.ok, nod.code, nod.error)
  const dir = await run(tab, ['screenshot', '--clip', '0,0,10,10', d]); console.log('dir', dir.ok, dir.code)
  fs.rmSync(d, { recursive: true, force: true })
  await send({ op: 'tab-close', tab })
})

test('비밀번호 칸 초점: ControlOrMeta 변형이 모두 거절, 글 안 샘', async () => {
  const tab = await open('/pw')
  await ev(tab, `document.getElementById('pw').focus()`)
  for (const k of ['ControlOrMeta+a', 'controlormeta+a', 'CONTROLORMETA+A', 'ControlOrMeta+Shift+a', 'Meta+a', 'Control+a']) for (const c of ['press', 'key', 'keydown', 'keyup']) {
    const r = await run(tab, [c, k])
    console.log('pw', c, k, r.ok, r.code)
    assert.equal(r.ok, false, `${c} ${k}`)
    assert.ok(!JSON.stringify(r).includes('PWSECRET'))
  }
  await send({ op: 'tab-close', tab })
})

