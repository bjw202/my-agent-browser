// M12-6 확인: start 가 감독 프로세스를 시작 도중 끊으면(시간 초과 SIGTERM 도 같은 길) 앱이 고아로 남는다. 지금은 실패해야 한다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { orphanTargets, processMentions } from '../../../tests/helpers/orphan-targets.mjs'
const root = path.resolve(import.meta.dirname, '../../..')
// 앱을 띄우는 시험: 임시 MAB_HOME·시험 표지(start 가 자기 임시 자리로 다시 정한다)
const SAFE = { MAB_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'm126o-home-')), MAB_TEST_MODE: '1', MAB_QUIET: '1' }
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
    process.kill(sup, 'SIGTERM') // start 의 시간 초과·stop 이 시작 도중에 보내는 것과 같은 신호
    await sleep(4000)
    kids = orphanTargets({ supervisor: sup, kids, apps: pg(['-f', APP]), before, descendantsOf: descendants, ownedBy: (pid) => processMentions(pid, `MAB_HOME=${path.join(dir, 'home')}`) }) // 감독의 자손, 또는 감독이 죽으며 부모를 잃은 이 시험 임시 앱 자리 앱만(남이 띄운 앱은 건드리지 않는다)
    const left = [...new Set(kids)].filter(alive)
    assert.deepEqual(left, [], '감독이 죽은 뒤 앱이 고아로 남음')
  } finally {
    for (const p of new Set(kids)) { try { process.kill(p, 'SIGTERM') } catch {} } // 내가 띄운 것만
    try { child.kill('SIGTERM') } catch {}
  }
})
