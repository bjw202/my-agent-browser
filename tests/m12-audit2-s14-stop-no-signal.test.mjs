// M12 감사2 #1 — s14 stop 은 pid 로 신호를 보내지 않는다. 주인 결정 2026-12-10.
// 새 설계: s14 stop 은 감독에게 s14 폴더 안의 제어 통로(유닉스 소켓)로 끝내라고 묻고 기다린다. 앱·흉내 사이트는 감독이 자기 자식 손잡이로 닫는다.
//          감독이 답하지 않거나 통로가 없으면 신호 없이 "감독이 끝나지 않음" 한 줄과 종료 코드 1.
// 계약(시험이 정함, 고칠 작업자는 이 꼴을 따름):
//   · state.json 의 `control` 필드 = 제어 유닉스 소켓의 경로.
//   · stop 은 그 소켓에 한 줄 JSON `{"op":"stop"}` + 줄바꿈을 보내고, 감독은 `{"ok":true}` + 줄바꿈으로 답하고 닫는다.
//   · `control` 이 없거나 그 경로에 듣는 서버가 없으면: process.kill(신호 0 제외) 0회, 종료 코드 1, 출력에 "감독이 끝나지 않음".
// 방식: 진짜 신호 없음. stop 서브명령을 자식으로 통째로 돌리되 audit2-preload.mjs 로 process.kill·ps·엔진 `session list` 를 가짜로 한다.
// 지금 실패해야 함: ①(기록·ps 가 모두 맞아도 신호 0회) ②(대역이 끝내기 요청을 1회 받고 종료 0) ③(통로 없으면 신호 0·종료 1·"감독이 끝나지 않음").
// 지금도 통과해야 함(대조): 가짜가 아닌 pid 로 신호가 가지 않는다(모든 시험 안에서 확인).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))
const SUP = 987621
const ELE = 987622
const LSTART = 'Mon Dec  7 10:00:00 2026'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a2b-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })
const ELECTRON = `${root}/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron`
const BASE = 1_000_000

// 대역 감독: control 소켓에서 한 줄 JSON 을 받아 reply(요청) 로 답한다. 받은 요청을 모아 둔다.
function controlStub(sockPath, reply) {
  const got = []
  const server = net.createServer((c) => {
    let buf = ''
    c.setEncoding('utf8'); c.on('error', () => {})
    c.on('data', (d) => {
      buf += d
      const nl = buf.indexOf('\n'); if (nl < 0) return
      let req = null; try { req = JSON.parse(buf.slice(0, nl)) } catch {}
      buf = ''; got.push(req)
      const r = reply(req)
      if (r !== null) c.end(JSON.stringify(r) + '\n')
    })
  })
  return new Promise((resolve) => server.listen(sockPath, () => resolve({ got, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.() }) })))
}

// stop 을 자식으로 돌린다. withControl: state.json 에 control 경로를 적고 대역을 띄울지.
async function s14Stop({ withControl, reply = () => ({ ok: true }), liveMs = 1500 }) {
  const dir = fs.mkdtempSync(path.join(tmp, 's-')); const sockDir = fs.mkdtempSync(path.join(tmp, 'k-'))
  const log = path.join(dir, 'sig.log'); const control = path.join(dir, 'c.sock')
  const st = { dir, home: path.join(dir, 'home'), sockDir, app: 'http://127.0.0.1:1', items: 1, sessionSec: 30, minutes: 1, supervisor: { pid: SUP, lstart: LSTART }, electron: { pid: ELE, lstart: LSTART }, wrapper: path.join(dir, 'bin/mab'), ...(withControl ? { control } : {}) }
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st))
  // 일이 잘 끝난 기록: 셈이 통과 꼴이 되게(일 1 끝, 사람 차례 로그인 1번)
  const simLog = [{ kind: 'work-done', ok: true, item: 1, t: BASE + 100 }]
  const helper = { dones: [{ t: BASE - 10, from: BASE - 10 }], notes: [], windows: [] }
  fs.writeFileSync(path.join(dir, 'sim-log.json'), JSON.stringify(simLog)); fs.writeFileSync(path.join(dir, 'helper.json'), JSON.stringify(helper))
  const stub = withControl ? await controlStub(control, reply) : null
  const cmd = { sup: `${process.execPath} ${root}/scripts/s14-run.mjs _supervise ${dir} 30 1 1`, ele: `${ELECTRON} . MAB_HOME=${dir}/home MAB_TEST_MODE=1 MAB_QUIET=1` }
  const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(root, '.rail/check/M12-audit2/audit2-preload.mjs')).href, path.join(root, 'scripts/s14-run.mjs'), 'stop', '--dir', dir], {
    env: { ...process.env, MAB_S14_POINTER: path.join(dir, 'ptr'), B_SIGLOG: log, B_FAKE: JSON.stringify({ pids: [SUP, ELE], liveMs, lstart: { [SUP]: LSTART, [ELE]: LSTART }, cmd: { [SUP]: cmd.sup, [ELE]: cmd.ele } }) },
  })
  let out = ''; child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d))
  const timer = setTimeout(() => child.kill('SIGKILL'), 80_000) // 내가 띄운 자식만
  const code = await new Promise((r) => child.on('close', (c) => r(c)))
  clearTimeout(timer)
  const requests = stub ? [...stub.got] : []
  await stub?.close()
  const sigs = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  assert.ok(!sigs.some((s) => s.real), `가짜가 아닌 pid 로 신호가 가려 했음: ${JSON.stringify(sigs)}`) // 대조(지금도 통과)
  return { code, out, sigs, requests, expect: s14Verdict(s14Counts({ cmds: [], records: [], simLog, dones: helper.dones, windows: [], helperNotes: [], items: 1 }), { left: 0, apps: 0 }) }
}

test('① 기록·ps 의 시작 시각·명령 줄이 모두 맞아도 pid 로 신호(0 제외)를 보내지 않는다', { timeout: 90_000 }, async () => {
  const r = await s14Stop({ withControl: true })
  assert.deepEqual(r.sigs, [], `신호가 감: ${JSON.stringify(r.sigs)} ${r.out.slice(-200)}`)
})

test('② 감독 대역이 제어 소켓에서 {"op":"stop"} 을 1회 받고 stop 은 종료 0·결과 줄은 셈 함수 결과', { timeout: 90_000 }, async () => {
  const r = await s14Stop({ withControl: true })
  assert.equal(r.requests.length, 1, `끝내기 요청 ${r.requests.length}회: ${r.out.slice(-200)}`)
  assert.deepEqual(r.requests[0], { op: 'stop' })
  assert.equal(r.expect.code, 0, `시험 자체 오류: 기대 셈이 통과가 아님 ${r.expect.line}`)
  assert.equal(r.code, 0, r.out.slice(-300))
  const last = r.out.split('\n').filter(Boolean).at(-1)
  assert.equal(last, r.expect.line)
})

test('③ 제어 통로가 없으면 신호 0회·종료 1·"감독이 끝나지 않음" 한 줄', { timeout: 90_000 }, async () => {
  const r = await s14Stop({ withControl: false, liveMs: 10 * 60_000 }) // 감독은 계속 살아 있다고 답하는 가짜
  assert.deepEqual(r.sigs, [], `신호가 감: ${JSON.stringify(r.sigs)}`)
  assert.equal(r.code, 1, r.out.slice(-300))
  const lines = r.out.split('\n').filter((l) => l.includes('감독이 끝나지 않음'))
  assert.equal(lines.length, 1, r.out.slice(-300))
})
