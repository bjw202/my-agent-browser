// M12-8 b / M12-7 리뷰 must 7 → 감사2 #1 로 새 설계(주인 결정 2026-12-10): s14 stop 은 pid 로 신호를 보내지 않는다. 제어 소켓(state.json control)으로 감독에게 끝내라고 묻는다.
// 옛 문제: 기록의 시작 시각(lstart)이 null 이면(ps 가 실패해 null 로 적힘) 확인 없이 신호를 보냈다 → pid 재사용 프로세스에 신호가 갈 수 있었다.
// 새 기대: ① 시작 시각이 null 이든 맞든 달라도 pid 로 신호(0 제외)는 한 번도 가지 않는다(옛 "남의 것은 건드리지 않음"을 새 설계의 같은 뜻으로). 제어 통로가 없으면 아무것도 끝내지 않고 종료 1.
//          ② 대조: 제어 소켓이 있으면 끝내기 요청 1회를 보내고 신호는 0회, 종료 0.
// 방식: 실제 신호 없음. stop 서브명령을 자식으로 통째로 돌리되 .rail/check/M12-audit2/audit2-preload.mjs 로 process.kill·ps·엔진 `session list` 를 가짜로 바꾼다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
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
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))

function controlStub(sockPath) {
  const got = []
  const server = net.createServer((c) => {
    let buf = ''
    c.setEncoding('utf8'); c.on('error', () => {})
    c.on('data', (d) => { buf += d; const nl = buf.indexOf('\n'); if (nl < 0) return; try { got.push(JSON.parse(buf.slice(0, nl))) } catch { got.push(null) } buf = ''; c.end('{"ok":true}\n') })
  })
  return new Promise((resolve) => server.listen(sockPath, () => resolve({ got, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.() }) })))
}

async function s14Stop({ supLstart, eleLstart, psLstart, withControl }) {
  const dir = fs.mkdtempSync(path.join(tmp, 's14-'))
  const sockDir = fs.mkdtempSync(path.join(tmp, 'sock-'))
  const log = path.join(dir, 'sig.log'); const control = path.join(dir, 'c.sock')
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ dir, home: path.join(dir, 'home'), sockDir, app: 'http://127.0.0.1:1', items: 1, sessionSec: 30, minutes: 1, supervisor: { pid: SUP, lstart: supLstart }, electron: { pid: ELE, lstart: eleLstart }, wrapper: path.join(dir, 'bin/mab'), ...(withControl ? { control } : {}) }))
  fs.writeFileSync(path.join(dir, 'sim-log.json'), JSON.stringify([{ kind: 'work-done', ok: true, item: 1, t: 1_000_100 }]))
  fs.writeFileSync(path.join(dir, 'helper.json'), JSON.stringify({ dones: [{ t: 999_990, from: 999_990 }], notes: [], windows: [] }))
  const stub = withControl ? await controlStub(control) : null
  const ELECTRON = `${root}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`
  const cmd = { [SUP]: `${process.execPath} ${root}/scripts/s14-run.mjs _supervise ${dir} 30 1 1`, [ELE]: `${ELECTRON} . MAB_HOME=${dir}/home MAB_TEST_MODE=1 MAB_QUIET=1` }
  const preload = pathToFileURL(path.join(root, '.rail/check/M12-audit2/audit2-preload.mjs')).href
  const child = spawn(process.execPath, ['--import', preload, path.join(root, 'scripts/s14-run.mjs'), 'stop', '--dir', dir], {
    env: { ...process.env, MAB_S14_POINTER: path.join(dir, 'ptr'), B_SIGLOG: log, B_FAKE: JSON.stringify({ pids: [SUP, ELE], liveMs: withControl ? 1500 : 10 * 60_000, lstart: psLstart, cmd }) },
  })
  let out = ''; child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d))
  const timer = setTimeout(() => child.kill('SIGKILL'), 80_000) // 내가 띄운 자식만
  const code = await new Promise((r) => child.on('close', (c) => r(c)))
  clearTimeout(timer)
  const requests = stub ? [...stub.got] : []
  await stub?.close()
  const sigs = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  assert.ok(!sigs.some((s) => s.real), `가짜가 아닌 pid 로 신호가 가려 했음: ${JSON.stringify(sigs)}`)
  return { sigs, code, out, requests }
}

test('s14 stop: 기록의 시작 시각이 null 이고 제어 통로가 없으면 살아 있는 pid 에 신호 0회, 아무것도 끝내지 않고 종료 1', { timeout: 90_000 }, async () => {
  const r = await s14Stop({ supLstart: null, eleLstart: null, psLstart: { [SUP]: LSTART, [ELE]: LSTART }, withControl: false })
  assert.deepEqual(r.sigs, [], `시작 시각을 모르는데 신호를 보냄: ${JSON.stringify(r.sigs)} ${r.out.slice(-200)}`)
  assert.equal(r.code, 1, r.out.slice(-300))
  assert.ok(r.out.includes('감독이 끝나지 않음'), r.out.slice(-300))
})

test('대조: 제어 소켓이 있으면 시작 시각이 맞든 달라도 끝내기 요청 1회·신호 0회·종료 0', { timeout: 90_000 }, async () => {
  const want = s14Verdict(s14Counts({ cmds: [], records: [], simLog: [{ kind: 'work-done', ok: true, item: 1, t: 1_000_100 }], dones: [{ t: 999_990, from: 999_990 }], items: 1 }), { left: 0, apps: 0 })
  for (const [sup, ele, ps] of [[LSTART, LSTART, { [SUP]: LSTART, [ELE]: LSTART }], [LSTART, LSTART, { [SUP]: 'Tue Dec  8 11:11:11 2026', [ELE]: 'Tue Dec  8 11:11:11 2026' }], [null, null, {}]]) {
    const r = await s14Stop({ supLstart: sup, eleLstart: ele, psLstart: ps, withControl: true })
    assert.deepEqual(r.sigs, [], `신호가 감: ${JSON.stringify(r.sigs)}`)
    assert.deepEqual(r.requests, [{ op: 'stop' }])
    assert.equal(r.code, 0, r.out.slice(-300))
    assert.equal(r.out.split('\n').filter(Boolean).at(-1), want.line)
  }
})
