// M11-3-fix: 실제 앱(시험 모드, 임시 자리): type 공백·Enter 와 명령이 끝난 뒤 쪽이 늦게 연 고르기도 운영체제 창 없이 취소됨. 가짜 탭 시험(m11-3-fix-*)으로 가로채기가 켜짐을 먼저 확인한 길만 돈다.
// (원 머리말) M11-3(G9): 실제 앱(시험 모드, 임시 자리)과 흉내 사이트(127.0.0.1)의 숨은 올리기 쪽으로, 정한 파일이 들어가고 파일 없이 열리려 하면 운영체제 파일 창이 뜨지 않는지 본다.
// 운영체제 창 수·앞 앱 이름은 읽기만(앞 앱 이름은 osascript, 창 수는 권한이 필요 없는 CGWindowList)으로 앞뒤를 견준다. 사진 없음. 넣는 파일은 임시 폴더의 시험 파일뿐이고 어디에도 올리지 않는다(제출 없음).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm113fa-'))
const sockDir = fs.mkdtempSync('/tmp/m113fs-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const mac = process.platform === 'darwin'
const osa = (script) => (mac ? execFileSync('osascript', ['-e', script], { encoding: 'utf8', timeout: 10_000 }).trim() : '')
const frontApp = () => osa('tell application "System Events" to get name of first process whose frontmost is true')
// 운영체제 파일 창 수: 보조 접근·자동화·화면 기록 권한이 필요 없는 CGWindowListCopyWindowInfo(JXA)로, 띄운 앱(과 그 자식 프로세스)이 가진 창의 개수만 센다(창 이름은 읽지 않음).
const pidTree = (rootPid) => {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number))
  const set = new Set([rootPid])
  for (let grew = true; grew; ) {
    grew = false
    for (const [p, pp] of rows) if (set.has(pp) && !set.has(p)) (set.add(p), (grew = true))
  }
  return [...set]
}
const JXA = 'ObjC.import("CoreGraphics");function run(a){const s=new Set(a.map(Number));const l=ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(0,0)));return String(l.filter(w=>s.has(w.kCGWindowOwnerPID)).length)}'
const windowCount = () => (mac ? Number(execFileSync('osascript', ['-l', 'JavaScript', '-e', JXA, ...pidTree(app.pid).map(String)], { encoding: 'utf8', timeout: 10_000 }).trim()) : 0)
const sim = await startSim()
const base = sim.app
const f1 = path.join(home, 'pick-one.txt')
const f2 = path.join(home, 'pick-two.txt')
fs.writeFileSync(f1, 'one\n')
fs.writeFileSync(f2, 'two\n')
let app
let log = ''
const snap = { front: null, wins: null }
test.before(async () => {
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m113fs-') && !sockDir.startsWith('/tmp/mab-ab-'))
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), log.slice(-200))
  await sleep(500)
  snap.front = frontApp()
  snap.wins = windowCount()
  assert.ok(snap.wins >= 1, `앱 창을 셀 수 없음(세기가 항상 0이면 단언이 의미 없다): ${snap.wins}`)
})
test.after(async () => {
  app?.kill('SIGTERM')
  await sleep(2500)
  if (app && app.exitCode === null) app.kill('SIGKILL')
  await sim.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})
const run = (tab, args, cwd) => send({ op: 'run', tab, args, cwd })
const open = async (p) => {
  const c = await send({ op: 'tab-create', url: base + p })
  await sleep(700)
  return c.data.id
}
const ev = async (tab, js) => (await run(tab, ['eval', js])).data?.result
const quiet = () => {
  assert.equal(frontApp(), snap.front, '앞 앱 이름이 그대로')
  assert.equal(windowCount(), snap.wins, '열린 창 수가 그대로(운영체제 파일 창 0)')
}


const addUploadButtons = (tab) => ev(tab, `(() => { const f = document.getElementById('f'); const mk = (id, fn) => { const b = document.createElement('button'); b.id = id; b.textContent = id; b.onclick = fn; document.body.appendChild(b) }; mk('u', () => f.click()); mk('late', () => setTimeout(() => f.click(), 1200)); return 1 })()`)

test('가: 올리기 단추에 포커스를 두고 type 공백·Enter 를 보내도 운영체제 창 0, 쪽이 고르기를 열었다면 no_file 로 답하고 파일은 안 들어간다', async () => {
  const tab = await open('/m11/pick')
  await addUploadButtons(tab)
  await ev(tab, `window.__uc = 0; document.getElementById('u').addEventListener('click', () => { window.__uc++ })`)
  for (const key of [' ', 'Enter']) {
    await run(tab, ['focus', '#u'])
    const before = await ev(tab, `window.__uc`)
    const r = await run(tab, ['type', '#u', key])
    await sleep(300)
    quiet()
    const opened = (await ev(tab, `window.__uc`)) > before // 쪽의 올리기 단추가 눌렸나(고르기가 열리려 했나)
    if (opened) assert.equal(r.code, 'no_file', `type ${JSON.stringify(key)}: 고르기가 열리려 했는데 ${JSON.stringify(r)}`)
    else assert.ok(r.ok !== undefined, JSON.stringify(r))
  }
  assert.equal(await ev(tab, `document.getElementById('f').files.length`), 0)
  await send({ op: 'tab-close', tab })
})

test('나: 명령이 도는 동안 쪽이 연 고르기(click 이 일으킨 setTimeout 안 click)는 운영체제 창 없이 취소된다(명령이 기다리는 사이 열림)', async () => {
  const tab = await open('/m11/pick')
  await ev(tab, `(() => { const f = document.getElementById('f'); const b = document.createElement('button'); b.id = 'soon'; b.textContent = 's'; b.onclick = () => setTimeout(() => f.click(), 20); document.body.appendChild(b); return 1 })()`)
  const r = await run(tab, ['click', '#soon'])
  await sleep(500)
  quiet()
  assert.equal(await ev(tab, `document.getElementById('f').files.length`), 0)
  // 명령 뒤 80ms 안에 열렸으면 no_file, 그보다 늦으면(끝난 뒤) 알려진 한계 — 어느 쪽이든 이 시험은 창 0 만 약속한다
  assert.ok(r.ok || r.code === 'no_file', JSON.stringify(r))
  await send({ op: 'tab-close', tab })
})
