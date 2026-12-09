// M12-8 b / M12-7 리뷰 must 7 — 지금 실패해야 함: 시험 1·3. 대조(시험 2·4)는 지금도 통과.
// 문제 ①: s14 stop 의 killMine 은 기록의 시작 시각(lstart)이 null 이면(ps 가 실패해 null 로 적힘) 확인 없이 신호를 보낸다 → pid 재사용 프로세스에 신호가 갈 수 있다.
// 문제 ②: 상주 stop(runResident {stop})은 맨 앞에서 한 번 명령 줄을 보고 한참 뒤(최대 2초 기다린 뒤) 확인 없이 SIGKILL 을 보낸다.
// 방식: 실제 신호 없음. ① 은 scripts/s14-run.mjs 를 자식으로 띄우되 --import m12-8-support/s14-preload-kill.mjs 로 process.kill·child_process.execFile 을 가짜로 바꿔 끼운다
//       (killMine 이 내보내져 있지 않고 외부 명령(ps)을 바꿔 끼울 자리가 코드에 없어서 가장 가까운 길인 "stop 서브명령 통째 실행"을 쓴다).
//       ② 는 이 프로세스의 process.kill·execFileSync 를 가짜 pid 에만 가짜로 바꾼다(다른 pid 는 진짜 그대로).
// 가짜 pid 에만 신호가 기록되고, 가짜가 아닌 pid 로 가는 신호는 보내지 않는다.
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
const SUP = 987601
const ELE = 987602
const LSTART = 'Mon Dec  7 10:00:00 2026'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'b7-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })

// ── ① s14 stop ──
function s14Stop({ supLstart, eleLstart, psLstart, good = false }) {
  const dir = fs.mkdtempSync(path.join(tmp, 's14-'))
  const sockDir = fs.mkdtempSync(path.join(tmp, 'sock-'))
  const log = path.join(dir, 'sig.log')
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ dir, home: path.join(dir, 'home'), sockDir, app: 'http://127.0.0.1:1', items: 1, sessionSec: 30, minutes: 1, supervisor: { pid: SUP, lstart: supLstart }, electron: { pid: ELE, lstart: eleLstart }, wrapper: path.join(dir, 'bin/mab') }))
  // good: 명령 줄·실행 자리까지 맞는 가짜 ps(M12 감사 must 6 고침 뒤 대조용, 새 재현 b-stop-identity 의 good 꼴). 명령 줄을 답할 수 있는 감사 미리 불러오기를 쓴다.
  const ELECTRON = `${root}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`
  const cmd = good ? { [SUP]: `${process.execPath} ${root}/scripts/s14-run.mjs _supervise ${dir} 30 1 1`, [ELE]: `${ELECTRON} . MAB_HOME=${dir}/home MAB_TEST_MODE=1 MAB_QUIET=1` } : undefined
  const preload = good ? path.join(root, '.rail/check/M12-audit/b-audit-preload.mjs') : path.join(import.meta.dirname, 'm12-8-support/s14-preload-kill.mjs')
  const r = cp.spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, path.join(root, 'scripts/s14-run.mjs'), 'stop', '--dir', dir], {
    encoding: 'utf8', timeout: 60_000,
    env: { ...process.env, MAB_S14_POINTER: path.join(dir, 'ptr'), B_SIGLOG: log, B_FAKE: JSON.stringify({ pids: [SUP, ELE], liveMs: 1500, lstart: psLstart, cmd }) },
  })
  const sigs = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  assert.ok(!sigs.some((s) => s.real), `가짜가 아닌 pid 로 신호가 가려 했음: ${JSON.stringify(sigs)}`)
  return { sigs, r }
}
const sent = (sigs, pid) => sigs.filter((s) => s.pid === pid).length

test('s14 stop: 기록의 시작 시각이 null 이면 살아 있는 pid 에 신호를 보내지 않는다', { timeout: 60_000 }, () => {
  const { sigs, r } = s14Stop({ supLstart: null, eleLstart: null, psLstart: { [SUP]: LSTART, [ELE]: LSTART } })
  assert.equal(sent(sigs, SUP) + sent(sigs, ELE), 0, `시작 시각을 모르는데 신호를 보냄: ${JSON.stringify(sigs)} ${r.stderr.slice(-200)}`)
})

test('대조: s14 stop 은 기록과 시작 시각이 맞으면(명령 줄·앱 자리까지 맞으면) 신호를 보내고, 다르면 보내지 않는다', { timeout: 60_000 }, () => {
  const ok = s14Stop({ good: true, supLstart: LSTART, eleLstart: LSTART, psLstart: { [SUP]: LSTART, [ELE]: LSTART } })
  assert.ok(sent(ok.sigs, SUP) >= 1, `맞는데 신호가 없음: ${JSON.stringify(ok.sigs)} ${ok.r.stderr.slice(-200)}`)
  const bad = s14Stop({ good: true, supLstart: LSTART, eleLstart: LSTART, psLstart: { [SUP]: 'Tue Dec  8 11:11:11 2026', [ELE]: 'Tue Dec  8 11:11:11 2026' } })
  assert.equal(sent(bad.sigs, SUP) + sent(bad.sigs, ELE), 0)
})

// ── ② 상주 stop ──
// 가짜 ps: 시험 시작 뒤 MATCH_MS 동안은 이 이름의 상주 실행 명령 줄·시작 시각, 그 뒤에는 다른 프로세스(pid 재사용)로 답한다.
// 맨 앞 확인(t≈0)은 통과하고 신호 직전(상주 stop 이 최대 2초 기다린 뒤)에는 다르게 보인다. 확인을 어디에 두든 신호 직전에 다시 보면 0회가 된다.
const FAKE = 987603
const MATCH_MS = 600
const realKill = process.kill.bind(process)
const realExecFileSync = cp.execFileSync
const killed = []
let tStart = 0
let driftCmd = true
process.kill = (pid, sig = 0) => {
  if (pid !== FAKE) return realKill(pid, sig)
  if (sig === 0) { if (killed.length) { const e = new Error('ESRCH'); e.code = 'ESRCH'; throw e } return true }
  killed.push({ pid, sig: String(sig) })
  return true
}
cp.execFileSync = (file, args, opts) => {
  if (file === 'ps' && args?.includes(String(FAKE))) {
    const same = !driftCmd || Date.now() - tStart < MATCH_MS
    if (args.includes('command=')) return same ? `node ${root}/src/cli/resident.mjs --serve rr sp1 MAB_HOME=${process.env.MAB_HOME}\n` : '/usr/sbin/cfprefsd agent\n'
    if (args.includes('lstart=')) return same ? LSTART + '\n' : 'Tue Dec  8 11:11:11 2026\n'
    const e = new Error('ps 형식 모름(가짜)'); throw e
  }
  return realExecFileSync(file, args, opts)
}
syncBuiltinESMExports()
process.env.MAB_HOME = fs.mkdtempSync('/tmp/b7r-')
const { runResident } = await import(path.join(root, 'src/cli/resident.mjs'))
process.on('exit', () => { process.kill = realKill; try { fs.rmSync(process.env.MAB_HOME, { recursive: true, force: true }) } catch {} }) // test.after 는 쓰지 않는다(이 파일에서 첫 시험 전에 돌아 가짜가 풀렸다)

async function residentStop(drift) {
  fs.mkdirSync(path.join(process.env.MAB_HOME, 'res'), { recursive: true, mode: 0o700 })
  // lstart 칸 이름은 모른다(지금 메타에는 없음): 흔한 이름을 모두 적어 둔다. 지금 코드는 어느 것도 읽지 않는다.
  fs.writeFileSync(path.join(process.env.MAB_HOME, 'res', 'rr.json'), JSON.stringify({ name: 'rr', space: 'sp1', pid: FAKE, at: Date.now(), lstart: LSTART, startedAt: LSTART, started: LSTART, home: process.env.MAB_HOME, mabHome: process.env.MAB_HOME }), { mode: 0o600 })
  killed.length = 0; driftCmd = drift; tStart = Date.now()
  const out = { s: '', write(x) { out.s += x } }
  const err = { s: '', write(x) { err.s += x } }
  const code = await runResident({ stop: 'rr' }, { out, err })
  return { code, killed: [...killed], out: out.s, err: err.s }
}

test('상주 stop: 신호 직전에 명령 줄·시작 시각이 기록과 다르면 신호를 보내지 않는다', { timeout: 30_000 }, async () => {
  const r = await residentStop(true)
  assert.equal(r.killed.length, 0, `다른 프로세스로 바뀐 pid 에 신호를 보냄: ${JSON.stringify(r.killed)}`)
})

test('대조: 상주 stop 은 기록과 같은 프로세스면(명령 줄·앱 자리까지 맞으면) SIGKILL 을 한 번 보낸다', { timeout: 30_000 }, async () => {
  const r = await residentStop(false)
  assert.equal(r.killed.length, 1, JSON.stringify(r))
  assert.equal(r.killed[0].pid, FAKE)
})
