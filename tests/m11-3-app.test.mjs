// M11-3(G9): 실제 앱(시험 모드, 임시 자리)과 흉내 사이트(127.0.0.1)의 숨은 올리기 쪽으로, 정한 파일이 들어가고 파일 없이 열리려 하면 운영체제 파일 창이 뜨지 않는지 본다.
// 운영체제 창 수·앞 앱 이름은 읽기만(앞 앱 이름은 osascript, 창 수는 권한이 필요 없는 CGWindowList)으로 앞뒤를 견준다. 사진 없음. 넣는 파일은 임시 폴더의 시험 파일뿐이고 어디에도 올리지 않는다(제출 없음).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm113a-'))
const sockDir = fs.mkdtempSync('/tmp/m113s-')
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
const snap = { front: null, wins: null }
test.before(async () => {
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m113s-') && !sockDir.startsWith('/tmp/mab-ab-'))
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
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

test('가: 숨은 input 을 여는 단추를 pick 으로 눌러 정한 파일이 들어간다(files[0].name), 쪽에 change 가 난다, 운영체제 창 0', async () => {
  const tab = await open('/m11/pick')
  const r = await run(tab, ['pick', '#b', f1])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.data.picked, ['pick-one.txt'])
  assert.equal(await ev(tab, `document.getElementById('f').files[0]?.name ?? null`), 'pick-one.txt')
  assert.equal(await ev(tab, `document.getElementById('f').files.length`), 1)
  assert.equal(await ev(tab, `document.getElementById('r').textContent`), 'pick-one.txt')
  quiet()
  await send({ op: 'tab-close', tab })
})

test('나: 상대 경로는 부른 폴더 기준, multiple 이면 여러 파일, 하나만 받는 곳에 둘은 거절하고 아무것도 안 넣는다', async () => {
  const tab = await open('/m11/pick')
  const rel = await run(tab, ['pick', '#b', 'pick-two.txt'], home)
  assert.equal(rel.ok, true, JSON.stringify(rel))
  assert.equal(await ev(tab, `document.getElementById('f').files[0].name`), 'pick-two.txt')
  const two = await run(tab, ['pick', '#b', f1, f2])
  assert.equal(two.ok, false)
  assert.equal(two.code, 'usage')
  assert.equal(await ev(tab, `document.getElementById('f').files[0].name`), 'pick-two.txt', '그대로')
  await send({ op: 'tab-close', tab })
  const m = await open('/m11/pick?multi=1')
  const r = await run(m, ['pick', '#b', f1, f2])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(await ev(m, `[...document.getElementById('f').files].map(f=>f.name).join('|')`), 'pick-one.txt|pick-two.txt')
  quiet()
  await send({ op: 'tab-close', tab: m })
})

test('다: 파일 없이 열리려 하면(click·dblclick·press Enter·find click) 운영체제 창 없이 취소하고 no_file 과 바른 꼴, 파일은 안 들어간다', async () => {
  const tab = await open('/m11/pick')
  const cases = [
    ['click', '#b'],
    ['dblclick', '#d'],
    ['find', 'text', '올리기', 'click'],
  ]
  for (const args of cases) {
    const r = await run(tab, args)
    assert.equal(r.ok, false, `${args.join(' ')} ${JSON.stringify(r)}`)
    assert.equal(r.code, 'no_file', args.join(' '))
    assert.match(r.error, /쓰는 법: mab --tab <id> pick <누를 곳> <파일>/)
    quiet()
  }
  await run(tab, ['focus', '#b'])
  const pr = await run(tab, ['press', 'Enter'])
  assert.equal(pr.ok, false, JSON.stringify(pr))
  assert.equal(pr.code, 'no_file')
  quiet()
  assert.equal(await ev(tab, `document.getElementById('f').files.length`), 0)
  // 안 여는 단추는 그대로 성공(가로채기가 평소 동작을 막지 않음)
  assert.equal((await run(tab, ['click', '#n'])).ok, true)
  quiet()
  await send({ op: 'tab-close', tab })
})

test('라: 누른 곳이 고르기를 안 열면 no_chooser(넣지 않음), 없는 파일·폴더·빈 이름은 누르기 전에 거절', async () => {
  const tab = await open('/m11/pick')
  const none = await run(tab, ['pick', '#n', f1])
  assert.equal(none.ok, false)
  assert.equal(none.code, 'no_chooser')
  for (const bad of [path.join(home, 'nope.txt'), home, '']) {
    const r = await run(tab, ['pick', '#b', bad])
    assert.equal(r.ok, false)
    assert.equal(r.code, 'usage')
  }
  assert.equal(await ev(tab, `document.getElementById('f').files.length`), 0)
  quiet()
  await send({ op: 'tab-close', tab })
})

test('마: pick 을 같은 탭에서 거듭해도 그때마다 들어간다(켜고 끄기가 짝이 맞아 엉키지 않음)', async () => {
  const tab = await open('/m11/pick')
  for (let i = 0; i < 3; i++) {
    const r = await run(tab, ['pick', '#b', i % 2 ? f1 : f2])
    assert.equal(r.ok, true, JSON.stringify(r))
    assert.equal(await ev(tab, `document.getElementById('f').files[0].name`), i % 2 ? 'pick-one.txt' : 'pick-two.txt')
  }
  quiet()
  await send({ op: 'tab-close', tab })
})
