// M7-7 must 5: 닫힌 shadow root 안의 비밀번호 칸은 쪽 스크립트 탐침(querySelectorAll·shadowRoot)에 보이지 않아, 그 쪽에서 eval 이 실행 전 거절되지 않고 실행된다.
// 실제 앱(시험 모드·임시 자리)에서 닫힌 shadow root 로컬 쪽을 열고 무해한 제목 변경 eval 을 보낸다. 약속(M7-2): 어느 프레임에든 비밀번호 칸이 있으면(숨은 칸·닫힌 쪽 포함) 쪽 안 스크립트는 엔진에 닿기 전에 거절되고 제목은 그대로다.
// 대조: 열린 shadow root 의 같은 칸은 지금도 거절된다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

// ── 실제 앱 띄우기(이 파일 안에 둠): 시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더만 쓰고 HOME 은 바꾸지 않는다. 앱은 자기 pid 로만 끈다.
const repo = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }
async function startApp(tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `m77${tag}-`))
  const sock = fs.mkdtempSync(`/tmp/m77${tag}-`)
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  // 띄우기 전 환경 단언
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m77') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const sockPath = path.join(home, 'mab.sock')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../../../src/cli/mab.mjs')
  return {
    env, pid: p.pid,
    send: (req) => send(req, { sock: sockPath, timeoutMs: 60_000 }),
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
    },
  }
}
const serve = async (handler) => {
  const web = http.createServer(handler)
  await new Promise((r) => web.listen(0, '127.0.0.1', r))
  return { web, base: `http://127.0.0.1:${web.address().port}` }
}
const html = (body) => (q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(`<!doctype html><title>before</title><body>${body}`) }

const PAGE = (mode) => `<div id=h></div><script>const r=document.getElementById('h').attachShadow({mode:'${mode}'});r.innerHTML='<input type=password name=pw>'</script>`
async function scene(mode) {
  const { web, base } = await serve(html(PAGE(mode)))
  const app = await startApp('s')
  const front0 = frontApp()
  try {
    const made = await app.send({ op: 'tab-create', url: base + '/' })
    assert.ok(made.ok, JSON.stringify(made))
    const tab = made.data.id
    await sleep(500)
    const before = (await app.send({ op: 'run', tab, args: ['get', 'title'] })).data?.title
    const r = await app.send({ op: 'run', tab, args: ['eval', 'document.title="after";1'] })
    const after = (await app.send({ op: 'run', tab, args: ['get', 'title'] })).data?.title
    console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
    return { r, before, after }
  } finally {
    await app.stop(); web.close()
  }
}

test('대조(지금도 맞음): 열린 shadow root 의 비밀번호 칸이 있는 쪽 eval 은 거절되고 제목 그대로', async () => {
  const { r, before, after } = await scene('open')
  assert.equal(before, 'before')
  assert.equal(r.ok, false, JSON.stringify(r).slice(0, 120))
  assert.equal(after, 'before')
})

test('must 5: 닫힌 shadow root 의 비밀번호 칸이 있는 쪽 eval 도 실행 전 거절되고 제목 그대로', async () => {
  const { r, before, after } = await scene('closed')
  assert.equal(before, 'before')
  assert.equal(after, 'before', `eval 이 실행돼 제목이 바뀜(제목 ${before} → ${after}), 답 ok=${r.ok}`)
  assert.equal(r.ok, false)
})
