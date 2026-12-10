// M12-6 확인: start 가 감독 프로세스를 시작 도중 끊으면(시간 초과 SIGTERM 도 같은 길) 앱이 고아로 남는다. 지금은 실패해야 한다.
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { parseStartOpts, parseWrapArgs } from '../scripts/s14-run.mjs'
import { orphanTargets, processHasRunMarker } from './helpers/orphan-targets.mjs'
const root = path.resolve(import.meta.dirname, '..')
// 앱을 띄우는 시험: 임시 MAB_HOME·시험 표지(start 가 자기 임시 자리로 다시 정한다)
const SAFE = { MAB_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'm126f-home-')), MAB_TEST_MODE: '1', MAB_QUIET: '1' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const pg = (args) => { try { return execFileSync('pgrep', args, { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number) } catch { return [] } }
const alive = (p) => { try { process.kill(p, 0); return true } catch { return false } }
const descendants = (p) => pg(['-P', String(p)]).flatMap((c) => [c, ...descendants(c)])

test('감독이 시작 도중 SIGTERM 을 받아도 띄운 앱이 남지 않는다', { timeout: 60_000 }, async () => {
  const ptr = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'm126o-')), 'ptr')
  const child = spawn(process.execPath, [path.join(root, 'scripts/s14-run.mjs'), 'start', '--session-sec', '30', '--items', '2'], { env: { ...process.env, ...SAFE, MAB_S14_POINTER: ptr }, stdio: 'ignore' })
  let kids = []
  const APP = `${root}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`
  const before = new Set(pg(['-f', APP])) // 시험 전에 있던 앱은 건드리지 않는다
  try {
    let dir = ''
    for (let i = 0; i < 100 && !dir; i++) { await sleep(100); dir = fs.existsSync(ptr) ? fs.readFileSync(ptr, 'utf8').trim() : '' }
    let sup
    for (let i = 0; i < 100 && !sup; i++) { await sleep(100); sup = pg(['-f', `_supervise ${dir}`])[0] }
    for (let i = 0; i < 300 && !kids.length; i++) { await sleep(100); kids = descendants(sup) }
    assert.ok(kids.length, '감독이 앱을 띄우지 않음')
    const runId = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).runId // (감독이 죽으면 start 가 임시 자리를 지우니 죽이기 전에 읽는다) start 가 감독을 띄우기 전에 적어 둔 이 실행의 난수 표지
    assert.match(String(runId), /^[0-9a-f]{32,}$/, 'state.json 에 실행 표지가 없음')
    process.kill(sup, 'SIGTERM') // start 의 시간 초과·stop 이 시작 도중에 보내는 것과 같은 신호
    await sleep(4000)
    kids = orphanTargets({ supervisor: sup, kids, apps: pg(['-f', APP]), before, descendantsOf: descendants, ownedBy: (pid) => processHasRunMarker(pid, runId) }) // 감독의 자손, 또는 감독이 죽으며 부모를 잃은 이 실행의 표지(MAB_S14_RUN=<runId> 정확히)를 가진 앱만(남이 띄운 앱은 건드리지 않는다)
    const left = [...new Set(kids)].filter(alive)
    assert.deepEqual(left, [], '감독이 죽은 뒤 앱이 고아로 남음')
  } finally {
    for (const p of new Set(kids)) { try { process.kill(p, 'SIGTERM') } catch {} } // 내가 띄운 것만
    try { child.kill('SIGTERM') } catch {}
  }
})

test('start 옵션: 숫자가 아니거나 범위 밖이면 한 줄 오류(NaN 없음), 정상값은 통과', () => {
  for (const bad of [['--items', 'abc'], ['--session-sec', 'x'], ['--minutes', 'NaN'], ['--items', '0'], ['--items', '201'], ['--items', '2.5'], ['--minutes', '0'], ['--items']]) {
    const r = parseStartOpts(bad)
    assert.ok(r.err && !r.err.includes('\n'), `거절돼야 함: ${bad.join(' ')}`)
  }
  assert.deepEqual(parseStartOpts([]), { sessionSec: 300, minutes: 30, items: 30 })
  assert.deepEqual(parseStartOpts(['--items', '2', '--session-sec', '30']), { sessionSec: 30, minutes: 30, items: 2 })
  const out = spawnSync(process.execPath, [path.join(root, 'scripts/s14-run.mjs'), 'start', '--items', 'abc'], { encoding: 'utf8', env: { ...process.env, ...SAFE, MAB_S14_POINTER: path.join(os.tmpdir(), 'm126f-never') } })
  assert.equal(out.status, 2)
  assert.ok(!/NaN/.test(out.stdout + out.stderr))
})

test('감싸개 인자 나누기: 값 있는 옵션의 값은 위치 인자가 아니다', () => {
  const a = parseWrapArgs(['--timeout-ms', '60000', 'fill', '#note', 'AAA'])
  assert.equal(a.name, 'fill')
  assert.equal(a.key, parseWrapArgs(['fill', '#note', 'AAA']).key)
  assert.equal(parseWrapArgs(['--tab', 't1', 'wait-human', '--timeout-ms', '5000']).name, 'wait-human')
})

test('start 가 시간 안에 못 뜨면 띄운 것을 닫고 소켓 폴더·임시 자리·포인터 파일을 지운다', { timeout: 90_000 }, async () => {
  const ptr = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'm126f-')), 'ptr')
  const APP = `${root}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`
  const beforeApps = new Set(pg(['-f', APP]))
  const socks = () => new Set(fs.readdirSync('/tmp').filter((n) => n.startsWith('s14s-')))
  const beforeSocks = socks()
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/s14-run.mjs'), 'start', '--session-sec', '30', '--items', '2'], { encoding: 'utf8', env: { ...process.env, ...SAFE, MAB_S14_POINTER: ptr, MAB_S14_START_WAIT_MS: '250' } })
  assert.equal(r.status, 1, r.stderr)
  const dir = (r.stderr.match(/기록: (\S+)\/supervisor\.log/) ?? [])[1]
  assert.ok(dir, '기록 자리를 알려야 함')
  assert.ok(!fs.existsSync(dir), '임시 자리가 남음')
  assert.ok(!fs.existsSync(ptr), '포인터 파일이 남음')
  assert.deepEqual([...socks()].filter((n) => !beforeSocks.has(n)), [], '소켓 폴더가 남음')
  await sleep(500)
  const runId = (r.stderr.match(/실행 표지: MAB_S14_RUN=([0-9a-f]{32,})/) ?? [])[1] // start 가 못 떴을 때 알려 주는 이 실행의 난수 표지
  assert.ok(runId, '실행 표지를 알려야 함')
  const left = orphanTargets({ supervisor: null, kids: [], apps: pg(['-f', APP]), before: beforeApps, descendantsOf: descendants, ownedBy: (p) => processHasRunMarker(p, runId) }) // 이 실행의 표지를 정확히 가진 앱만
  try { assert.deepEqual(left, [], '앱이 남음') } finally { for (const p of left) { try { process.kill(p, 'SIGTERM') } catch {} } }
})
