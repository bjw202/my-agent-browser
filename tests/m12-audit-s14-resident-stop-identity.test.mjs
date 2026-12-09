// M12 감사 must 6 — 시험 1·3 은 지금 실패해야 함, 대조(시험 2·4)는 지금도 통과.
// 문제: s14 stop 은 기록과 ps 의 시작 시각만 같으면 명령 줄(역할·실행 자리)을 안 보고 신호를 보낸다. 상주 stop 도 이름·시작 시각만 보고 앱 자리(MAB_HOME)는 안 본다.
// 방식: 실제 신호 없음. s14 는 stop 서브명령을 자식으로 통째로 돌리되 helpers/m12-audit-preload.mjs 로 process.kill·ps(명령 줄 포함)를 가짜로 한다.
//       상주 stop 은 이 프로세스의 process.kill·execFileSync 를 가짜 pid 에만 바꾼다. 앱 자리는 `ps eww` 처럼 명령 줄 글 끝의 MAB_HOME=<경로> 로 보인다고 가정한다
//       (고칠 작업자가 메타에 앱 자리를 적고 그것과 ps 환경을 대조하든 소켓 경로를 보든, 이 가짜 글에서 알 수 있는 것은 MAB_HOME 하나다).
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
const SUP = 987611
const ELE = 987612
const LSTART = 'Mon Dec  7 10:00:00 2026'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'b6a-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })

// ── ① s14 stop ──
function s14Stop(cmdOf) {
  const dir = fs.mkdtempSync(path.join(tmp, 's14-'))
  const sockDir = fs.mkdtempSync(path.join(tmp, 'sock-'))
  const log = path.join(dir, 'sig.log')
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ dir, home: path.join(dir, 'home'), sockDir, app: 'http://127.0.0.1:1', items: 1, sessionSec: 30, minutes: 1, supervisor: { pid: SUP, lstart: LSTART }, electron: { pid: ELE, lstart: LSTART }, wrapper: path.join(dir, 'bin/mab') }))
  const cmd = cmdOf(dir)
  const r = cp.spawnSync(process.execPath, ['--import', pathToFileURL(path.join(import.meta.dirname, 'helpers/m12-audit-preload.mjs')).href, path.join(root, 'scripts/s14-run.mjs'), 'stop', '--dir', dir], {
    encoding: 'utf8', timeout: 60_000,
    env: { ...process.env, MAB_S14_POINTER: path.join(dir, 'ptr'), B_SIGLOG: log, B_FAKE: JSON.stringify({ pids: [SUP, ELE], liveMs: 1500, lstart: { [SUP]: LSTART, [ELE]: LSTART }, cmd: { [SUP]: cmd.sup, [ELE]: cmd.ele } }) },
  })
  const sigs = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  assert.ok(!sigs.some((s) => s.real), `가짜가 아닌 pid 로 신호가 가려 했음: ${JSON.stringify(sigs)}`)
  return { sigs, r }
}
const ELECTRON = `${root}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`
const good = (dir) => ({ sup: `${process.execPath} ${root}/scripts/s14-run.mjs _supervise ${dir} 30 1 1`, ele: `${ELECTRON} . MAB_HOME=${dir}/home MAB_TEST_MODE=1 MAB_QUIET=1` })
const sent = (sigs, pid) => sigs.filter((s) => s.pid === pid).length

test('s14 stop: 시작 시각만 같고 명령 줄(역할)이 다른 pid 둘에는 신호를 보내지 않는다', { timeout: 60_000 }, () => {
  const { sigs, r } = s14Stop(() => ({ sup: '/usr/sbin/cfprefsd agent', ele: '/usr/libexec/trustd --agent' }))
  assert.equal(sent(sigs, SUP) + sent(sigs, ELE), 0, `역할이 다른 프로세스에 신호를 보냄: ${JSON.stringify(sigs)} ${r.stderr.slice(-200)}`)
})

test('대조: s14 stop 은 명령 줄·실행 자리·시작 시각이 다 맞으면 신호를 보낸다', { timeout: 60_000 }, () => {
  const { sigs, r } = s14Stop(good)
  assert.ok(sent(sigs, SUP) >= 1 && sent(sigs, ELE) >= 1, `다 맞는데 신호가 없음: ${JSON.stringify(sigs)} ${r.stderr.slice(-200)}`)
})

test('s14 stop: 역할 글은 맞아도 실행 자리(다른 s14 폴더)가 다르면 신호를 보내지 않는다', { timeout: 60_000 }, () => {
  const { sigs } = s14Stop(() => good(path.join(tmp, 'other-s14-dir')))
  assert.equal(sent(sigs, SUP) + sent(sigs, ELE), 0, `다른 실행 자리의 프로세스에 신호를 보냄: ${JSON.stringify(sigs)}`)
})

// ── ② 상주 stop ──
const FAKE = 987613
const realKill = process.kill.bind(process)
const realExecFileSync = cp.execFileSync
const killed = []
let psHome = ''
process.kill = (pid, sig = 0) => {
  if (pid !== FAKE) return realKill(pid, sig)
  if (sig === 0) { if (killed.length) { const e = new Error('ESRCH'); e.code = 'ESRCH'; throw e } return true }
  killed.push({ pid, sig: String(sig) })
  return true
}
cp.execFileSync = (file, args, opts) => {
  if (file === 'ps' && args?.includes(String(FAKE))) {
    if (args.includes('command=')) return `node ${root}/src/cli/resident.mjs --serve rr sp1 MAB_HOME=${psHome}\n`
    if (args.includes('lstart=')) return LSTART + '\n'
    throw new Error('ps 형식 모름(가짜)')
  }
  return realExecFileSync(file, args, opts)
}
syncBuiltinESMExports()
const myHome = fs.mkdtempSync('/tmp/b6r-')
process.env.MAB_HOME = myHome
const { runResident } = await import(path.join(root, 'src/cli/resident.mjs'))
process.on('exit', () => { process.kill = realKill; try { fs.rmSync(myHome, { recursive: true, force: true }) } catch {} })

async function residentStop(homeSeenByPs) {
  fs.mkdirSync(path.join(myHome, 'res'), { recursive: true, mode: 0o700 })
  // 메타에 앱 자리 칸 이름은 모른다(지금 메타에는 없음): 흔한 이름을 모두 적는다. 지금 코드는 읽지 않는다.
  fs.writeFileSync(path.join(myHome, 'res', 'rr.json'), JSON.stringify({ name: 'rr', space: 'sp1', pid: FAKE, at: Date.now(), lstart: LSTART, home: myHome, mabHome: myHome, sock: path.join(myHome, 'mab.sock') }), { mode: 0o600 })
  killed.length = 0; psHome = homeSeenByPs
  const out = { s: '', write(x) { out.s += x } }
  const err = { s: '', write(x) { err.s += x } }
  const code = await runResident({ stop: 'rr' }, { out, err })
  return { code, killed: [...killed], out: out.s, err: err.s }
}

test('상주 stop: 이름·시작 시각이 같아도 앱 자리(MAB_HOME)가 다른 프로세스에는 신호를 보내지 않는다', { timeout: 30_000 }, async () => {
  const r = await residentStop('/tmp/somebody-elses-home')
  assert.equal(r.killed.length, 0, `다른 앱 자리의 상주 실행에 신호를 보냄: ${JSON.stringify(r.killed)}`)
})

test('대조: 상주 stop 은 이름·시작 시각·앱 자리가 다 맞으면 SIGKILL 한 번', { timeout: 30_000 }, async () => {
  const r = await residentStop(myHome)
  assert.equal(r.killed.length, 1, JSON.stringify(r))
})
