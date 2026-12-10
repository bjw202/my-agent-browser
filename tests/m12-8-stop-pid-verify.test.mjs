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
