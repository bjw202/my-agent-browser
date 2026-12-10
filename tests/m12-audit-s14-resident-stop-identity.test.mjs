// M12 감사 must 6 → 감사2 #1 로 새 설계(주인 결정 2026-12-10): s14 stop 은 pid·시작 시각·명령 줄을 대조해 신호를 보내는 길 자체가 없다.
// 새 기대: ① 시작 시각만 같고 명령 줄(역할)이 달라도 신호 0회(제어 통로가 없으면 아무것도 끝내지 않고 종료 1).
//          ② 대조: 명령 줄·실행 자리·시작 시각이 다 맞아도 신호가 아니라 제어 소켓에 끝내기 요청 1회, 신호 0회.
//          ③ 다른 실행(다른 s14 폴더)의 제어 소켓을 가리키면 그 소켓에 요청을 보내지 않고 신호 0회·종료 1·"감독이 끝나지 않음".
// 방식: 실제 신호 없음. stop 서브명령을 자식으로 통째로 돌리되 .rail/check/M12-audit2/audit2-preload.mjs 로 process.kill·ps·엔진 `session list` 를 가짜로 한다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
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

function controlStub(sockPath) {
  const got = []
  const server = net.createServer((c) => {
    let buf = ''
    c.setEncoding('utf8'); c.on('error', () => {})
    c.on('data', (d) => { buf += d; const nl = buf.indexOf('\n'); if (nl < 0) return; try { got.push(JSON.parse(buf.slice(0, nl))) } catch { got.push(null) } buf = ''; c.end('{"ok":true}\n') })
  })
  return new Promise((resolve) => server.listen(sockPath, () => resolve({ got, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.() }) })))
}

// controlWhere: 'none' 제어 통로 없음 | 'mine' 이 s14 폴더 안 | 'other' 다른 s14 폴더 안(듣는 대역 있음)
async function s14Stop(cmdOf, controlWhere) {
  const dir = fs.mkdtempSync(path.join(tmp, 's14-'))
  const otherDir = fs.mkdtempSync(path.join(tmp, 'other-'))
  const sockDir = fs.mkdtempSync(path.join(tmp, 'sock-'))
  const log = path.join(dir, 'sig.log')
  const control = controlWhere === 'mine' ? path.join(dir, 'c.sock') : controlWhere === 'other' ? path.join(otherDir, 'c.sock') : null
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ dir, home: path.join(dir, 'home'), sockDir, app: 'http://127.0.0.1:1', items: 1, sessionSec: 30, minutes: 1, supervisor: { pid: SUP, lstart: LSTART }, electron: { pid: ELE, lstart: LSTART }, wrapper: path.join(dir, 'bin/mab'), ...(control ? { control } : {}) }))
  fs.writeFileSync(path.join(dir, 'sim-log.json'), JSON.stringify([{ kind: 'work-done', ok: true, item: 1, t: 1_000_100 }]))
  fs.writeFileSync(path.join(dir, 'helper.json'), JSON.stringify({ dones: [{ t: 999_990, from: 999_990 }], notes: [], windows: [] }))
  const stub = control ? await controlStub(control) : null
  const cmd = cmdOf(dir)
  const preload = pathToFileURL(path.join(root, '.rail/check/M12-audit2/audit2-preload.mjs')).href
  const child = spawn(process.execPath, ['--import', preload, path.join(root, 'scripts/s14-run.mjs'), 'stop', '--dir', dir], {
    env: { ...process.env, MAB_S14_POINTER: path.join(dir, 'ptr'), B_SIGLOG: log, B_FAKE: JSON.stringify({ pids: [SUP, ELE], liveMs: controlWhere === 'mine' ? 1500 : 10 * 60_000, lstart: { [SUP]: LSTART, [ELE]: LSTART }, cmd: { [SUP]: cmd.sup, [ELE]: cmd.ele } }) },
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
const ELECTRON = `${root}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`
const good = (dir) => ({ sup: `${process.execPath} ${root}/scripts/s14-run.mjs _supervise ${dir} 30 1 1`, ele: `${ELECTRON} . MAB_HOME=${dir}/home MAB_TEST_MODE=1 MAB_QUIET=1` })

test('s14 stop: 시작 시각만 같고 명령 줄(역할)이 다른 pid 둘에는 신호를 보내지 않고, 제어 통로가 없으면 아무것도 끝내지 않는다', { timeout: 90_000 }, async () => {
  const r = await s14Stop(() => ({ sup: '/usr/sbin/cfprefsd agent', ele: '/usr/libexec/trustd --agent' }), 'none')
  assert.deepEqual(r.sigs, [], `역할이 다른 프로세스에 신호를 보냄: ${JSON.stringify(r.sigs)} ${r.out.slice(-200)}`)
  assert.equal(r.code, 1); assert.ok(r.out.includes('감독이 끝나지 않음'), r.out.slice(-300))
})

test('대조: 명령 줄·실행 자리·시작 시각이 다 맞아도 신호 0회, 이 s14 폴더 안 제어 소켓에 끝내기 요청 1회', { timeout: 90_000 }, async () => {
  const r = await s14Stop(good, 'mine')
  assert.deepEqual(r.sigs, [], `신호가 감: ${JSON.stringify(r.sigs)} ${r.out.slice(-200)}`)
  assert.deepEqual(r.requests, [{ op: 'stop' }])
  assert.equal(r.code, 0, r.out.slice(-300))
})

test('s14 stop: 제어 소켓이 다른 실행(다른 s14 폴더) 것이면 그 소켓에 요청을 보내지 않고 신호 0회·종료 1', { timeout: 90_000 }, async () => {
  const r = await s14Stop(good, 'other')
  assert.deepEqual(r.requests, [], `다른 실행의 감독에게 끝내라고 함: ${JSON.stringify(r.requests)}`)
  assert.deepEqual(r.sigs, [], `신호가 감: ${JSON.stringify(r.sigs)}`)
  assert.equal(r.code, 1); assert.ok(r.out.includes('감독이 끝나지 않음'), r.out.slice(-300))
})
