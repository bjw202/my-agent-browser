// M12 감사3b 시험 공용(시험 아님): 경로·임시 폴더·제어 소켓 대역·stop 통째 실행·묶음(프로세스 그룹) 흉내 트리.
// 진짜 Electron·흉내 사이트는 띄우지 않는다. 신호는 이 시험이 띄운 손잡이의 그룹에만 보낸다.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const root = path.resolve(import.meta.dirname, '../../..')
export const S14 = path.join(root, 'scripts/s14-run.mjs')
export const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a3b-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const RUN_ID = 'ab'.repeat(16) // 32자 hex, state.json runId
export const BASE = 1_000_000
export const aliveMine = (pid) => { try { process.kill(pid, 0); return true } catch { return false } } // 이 시험이 띄운 pid 만 넘긴다
export async function waitFor(fn, ms = 8000) { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(25) } }

// 대역 감독: 제어 소켓에서 한 줄 JSON 을 받아 reply(요청) 로 답한다(null 이면 답 없음). closeAfterOk 면 ok:true 답 뒤 소켓을 닫는다(감독이 끝난 꼴).
export function controlStub(sockPath, reply, { closeAfterOk = true } = {}) {
  const got = []; const raw = []
  const server = net.createServer((c) => {
    let buf = ''
    c.setEncoding('utf8'); c.on('error', () => {})
    c.on('data', (d) => {
      buf += d
      const nl = buf.indexOf('\n'); if (nl < 0) return
      let req = null; try { req = JSON.parse(buf.slice(0, nl)) } catch {}
      raw.push(buf.slice(0, nl)); buf = ''; got.push(req)
      const r = reply(req)
      if (r === null) return
      c.end(JSON.stringify(r) + '\n')
      if (closeAfterOk && r.ok === true) setTimeout(() => { server.close(); try { fs.unlinkSync(sockPath) } catch {} }, 20)
    })
  })
  return new Promise((resolve) => server.listen(sockPath, () => resolve({ got, raw, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.() }) })))
}

// `node scripts/s14-run.mjs stop --dir <임시 s14 폴더>` 를 미리 불러오기(기록만 하는 가짜 child_process·process.kill)와 함께 통째로 돈다.
// opts.reply(요청)=대역 답(기본: 같은 runId 로 ok), opts.withControl=false 면 소켓 없음, opts.setup(dir) 로 폴더에 파일을 더한다.
export async function runStop({ reply = (req) => ({ ok: true, runId: req?.runId }), withControl = true, setup = () => {}, closeAfterOk = true } = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, 's-')); const sockDir = fs.mkdtempSync(path.join(tmp, 'k-'))
  const control = path.join(dir, 'c.sock'); const logFile = path.join(dir, 'calls.log')
  const st = { dir, home: path.join(dir, 'home'), sockDir, app: 'http://127.0.0.1:1', items: 1, sessionSec: 30, minutes: 1, supervisor: { pid: 987621 }, electron: { pid: 987622 }, wrapper: path.join(dir, 'bin/mab'), runId: RUN_ID, ...(withControl ? { control } : {}) }
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st))
  fs.writeFileSync(path.join(dir, 'sim-log.json'), JSON.stringify([{ kind: 'work-done', ok: true, item: 1, t: BASE + 100 }]))
  fs.writeFileSync(path.join(dir, 'helper.json'), JSON.stringify({ dones: [{ t: BASE - 10, from: BASE - 10 }], notes: [], windows: [] }))
  setup(dir)
  const stub = withControl ? await controlStub(control, reply, { closeAfterOk }) : null
  const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(import.meta.dirname, 'audit3b-preload.mjs')).href, S14, 'stop', '--dir', dir], {
    env: { ...process.env, MAB_S14_POINTER: path.join(dir, 'ptr'), B_LOG: logFile },
  })
  let out = ''; child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d))
  const timer = setTimeout(() => child.kill('SIGKILL'), 100_000) // 내가 띄운 자식만
  const code = await new Promise((r) => child.on('close', (c) => r(c)))
  clearTimeout(timer)
  const requests = stub ? [...stub.got] : []; const rawLines = stub ? [...stub.raw] : []
  await stub?.close()
  const calls = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  return {
    code, out, dir, requests, rawLines, calls,
    kills: calls.filter((c) => c.k === 'kill'),
    cps: calls.filter((c) => c.k === 'cp'),
    ps: calls.filter((c) => c.k === 'cp' && path.basename(c.file) === 'ps'),
    last: out.split('\n').filter(Boolean).at(-1) ?? '',
  }
}

// 묶음 흉내: spawnGroup(spawnGroup 함수)으로 "감싸개" node 를 띄운다. 감싸개는 손자 하나를 띄우고, SIGTERM 을 받으면 손자에게 전하기만 하고 손자가 끝날 때까지 산다. 손자는 SIGTERM 을 무시한다.
const GRAND = `process.on('SIGTERM', () => {}); setInterval(() => {}, 1e3)\n`
const WRAP = `import { spawn } from 'node:child_process'
import fs from 'node:fs'
const g = spawn(process.execPath, [process.argv[2]], { stdio: 'ignore' })
fs.writeFileSync(process.argv[3], String(g.pid))
process.on('SIGTERM', () => { try { g.kill('SIGTERM') } catch {} })
g.on('exit', () => process.exit(0))
setInterval(() => {}, 1e3)
`
export async function spawnTree(spawnGroup) {
  const d = fs.mkdtempSync(path.join(tmp, 't-'))
  fs.writeFileSync(path.join(d, 'grand.mjs'), GRAND); fs.writeFileSync(path.join(d, 'wrap.mjs'), WRAP)
  const pidFile = path.join(d, 'grand.pid')
  const child = spawnGroup(process.execPath, [path.join(d, 'wrap.mjs'), path.join(d, 'grand.mjs'), pidFile], { stdio: 'ignore' })
  const g = await waitFor(() => { try { return Number(fs.readFileSync(pidFile, 'utf8')) } catch { return 0 } })
  return { child, wrapperPid: child.pid, grandPid: g }
}
// 시험 끝 정리: 이 시험이 띄운 손잡이의 묶음만(손잡이가 만든 그룹)
export function killOwn(child) { for (const t of [-child.pid, child.pid]) { try { process.kill(t, 'SIGKILL') } catch {} } }

// 묶음 밖 남의 대역: 같은 MAB_S14_RUN·MAB_HOME 환경을 일부러 가진 무해한 node. 자기 그룹으로 띄운다(시험 러너의 그룹과도 다름).
export function spawnOutsider() {
  const c = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)'], { stdio: 'ignore', detached: true, env: { ...process.env, MAB_S14_RUN: RUN_ID, MAB_HOME: path.join(tmp, 'home-outsider') } })
  c.unref()
  return c
}
