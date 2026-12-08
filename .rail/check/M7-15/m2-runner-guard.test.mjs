// M7-15 must 2: 떠 있는 앱에 붙는 실행기(run-tasks·long-run·mix-test)는 "주인 기본 앱 자리"로 보이는 조건이거나 따로 둔 엔진 소켓(MAB_ENGINE_SOCKET_DIR)이 없으면
// 첫 연결 전에 멈추고 소켓 요청 0·탭 생성 0 이어야 한다.
// 주인의 진짜 소켓과 진짜 엔진 소켓 폴더에는 붙지 않는다: 임시 폴더(짧은 /tmp)에 가짜 소켓 서버를 두고 요청 수를 센다. HOME·MAB_HOME 을 비우거나 바꾸지 않는다(임시 MAB_HOME 만).
// "기본 자리" 흉내는 한쪽으로만 엄해지는 표지 MAB_TEST_AS_OWNER_HOME=1 로 한다. 가짜 서버는 모든 요청에 실패를 답해, 실행기가 요청을 보내더라도 엔진·진짜 탭에 닿지 않고 곧 끝난다(탭 목록 확인 실패 → 종료 코드 3).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const repo = path.resolve(import.meta.dirname, '../../..')
const realHome = path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser')

async function fakeApp() {
  const home = fs.mkdtempSync('/tmp/m715r-')
  assert.ok(home.startsWith('/tmp/m715r-') && home !== realHome && home.length < 40)
  const reqs = []
  const box = { child: null } // 첫 요청을 받는 순간 실행기 프로세스를 곧바로 SIGKILL 한다(그 뒤의 엔진 조회 등이 주인 몫 폴더에 닿지 않게)
  const srv = net.createServer((c) => {
    let buf = ''
    c.setEncoding('utf8')
    c.on('data', (d) => {
      buf += d
      if (!buf.includes('\n')) return
      try { reqs.push(JSON.parse(buf.split('\n')[0])) } catch { reqs.push({ op: '(읽지 못함)' }) }
      try { box.child?.kill('SIGKILL') } catch {}
      c.end(JSON.stringify({ ok: false, code: 'fake', error: '가짜 앱: 시험용 서버라 모든 요청을 거절함' }) + '\n')
    })
    c.on('error', () => {})
  })
  await new Promise((r) => srv.listen(path.join(home, 'mab.sock'), r))
  return { home, reqs, box, stop: () => { srv.close(); fs.rmSync(home, { recursive: true, force: true }) } }
}
function runScript(script, args, envOver, box) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(MAB_|AGENT_BROWSER_|NODE_TEST_CONTEXT)/.test(k)))
  Object.assign(env, envOver)
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  assert.ok(env.MAB_HOME?.startsWith('/tmp/m715r-'), 'MAB_HOME 은 임시 가짜 앱 자리')
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(repo, 'scripts', script), ...args], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
    if (box) box.child = p
    let out = ''
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d))
    const timer = setTimeout(() => p.kill('SIGKILL'), 30_000)
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out }) })
  })
}
const SCRIPTS = [
  ['run-tasks.mjs', ['--only', 'T1']],
  ['long-run.mjs', ['--session-sec', '5', '--minutes', '1']],
  ['mix-test.mjs', ['--rounds', '1']],
]
const creates = (reqs) => reqs.filter((r) => /create/.test(String(r.op)))
const CASES = [
  ['기본 앱 자리로 보이는 조건(MAB_TEST_AS_OWNER_HOME=1, 시험 모드 표지 있음)', (home, sock) => ({ MAB_HOME: home, MAB_TEST_MODE: '1', MAB_TEST_AS_OWNER_HOME: '1', MAB_ENGINE_SOCKET_DIR: sock })],
  ['따로 둔 엔진 소켓(MAB_ENGINE_SOCKET_DIR)이 없음', (home) => ({ MAB_HOME: home, MAB_TEST_MODE: '1' })],
]
for (const [script, args] of SCRIPTS) {
  for (const [label, mk] of CASES) {
    test(`must 2: ${script} — ${label} → 첫 연결 전에 멈춤(소켓 요청 0·탭 생성 0, 종료 코드 0 아님)`, async () => {
      const app = await fakeApp()
      const sock = fs.mkdtempSync('/tmp/m715e-')
      try {
        const { code, out } = await runScript(script, args, mk(app.home, sock), app.box)
        assert.equal(app.reqs.length, 0, `멈추지 않고 가짜 앱에 요청을 보냄(${app.reqs.length}건: ${app.reqs.map((r) => r.op).join(',')}) — 이 조건이 주인 앱이면 주인 앱에 붙는다`)
        assert.equal(creates(app.reqs).length, 0)
        assert.notEqual(code, 0, `멈췄다면 성공 종료 코드가 아니어야 함: ${out.slice(-200)}`)
      } finally { app.stop(); fs.rmSync(sock, { recursive: true, force: true }) }
    })
  }
  test(`대조(지금도 맞음): ${script} — 시험 모드 + 임시 앱 자리 + 따로 둔 엔진 소켓이면 가짜 앱에 붙는다(시험이 헛돌지 않음)`, async () => {
    const app = await fakeApp()
    const sock = fs.mkdtempSync('/tmp/m715e-')
    try {
      await runScript(script, args, { MAB_HOME: app.home, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_ENGINE_SOCKET_DIR: sock }, app.box)
      assert.ok(app.reqs.length >= 1, '정상 조건인데 가짜 앱에 요청이 한 건도 안 옴: 시험 장치 이상')
    } finally { app.stop(); fs.rmSync(sock, { recursive: true, force: true }) }
  })
}
