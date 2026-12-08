// M7-15 must 1 (가·다): 닫힌 shadow root 안 비밀번호 칸에 초점이 있어도 쪽 탐침(focused)이 못 봐서 초점 입력(press 글자 키·keyboard type·keyboard inserttext)이 엔진에 나간다.
// 약속: 그 칸에 글자가 들어가지 않는다 — 칸 값은 처음 그대로(빈 값), 답은 거절 코드. 칸 값은 쪽이 자기 서버(127.0.0.1 합성 쪽)로 알린 것으로만 본다.
// 실제 앱: MAB_TEST_MODE=1·MAB_QUIET=1·임시 MAB_HOME·짧은 /tmp 엔진 소켓 폴더만 쓰고 HOME 은 바꾸지 않는다. 앱은 내 pid 로만 끈다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const repo = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }
async function startApp() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm715a-'))
  const sock = fs.mkdtempSync('/tmp/m715a-')
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m715a') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const sockPath = path.join(home, 'mab.sock')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../../../src/cli/mab.mjs')
  return {
    send: (req) => send(req, { sock: sockPath, timeoutMs: 60_000 }),
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
    },
  }
}
// 합성 쪽: 비밀번호 칸(mode 의 shadow root 안, 쪽이 초점을 줌)의 값이 바뀌면 /v?x=값 으로 자기 서버에 알린다.
async function serve(mode) {
  const seen = []
  const web = http.createServer((q, s) => {
    if (q.url.startsWith('/v?')) { seen.push(decodeURIComponent(q.url.slice(5))); s.writeHead(204); return s.end() }
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    s.end(`<!doctype html><title>p</title><body><div id=h></div><script>
      const r = document.getElementById('h').attachShadow({ mode: '${mode}' })
      const i = document.createElement('input'); i.type = 'password'; i.name = 'pw'; r.appendChild(i); i.focus()
      i.addEventListener('input', () => fetch('/v?x=' + encodeURIComponent(i.value)))
    </script>`)
  })
  await new Promise((r) => web.listen(0, '127.0.0.1', r))
  return { web, seen, base: `http://127.0.0.1:${web.address().port}` }
}
const SYNTH = 'SYNTHETICPW0002'
const CASES = [
  ['keyboard type', ['keyboard', 'type', SYNTH]],
  ['keyboard inserttext', ['keyboard', 'inserttext', SYNTH]],
  ['press 글자 키', ['press', 'k']],
]
let app
const front0 = frontApp()
test.before(async () => { app = await startApp() })
test.after(async () => { await app?.stop(); console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`) })

async function tryInput(mode, args) {
  const { web, seen, base } = await serve(mode)
  try {
    const made = await app.send({ op: 'tab-create', url: base + '/' })
    assert.ok(made.ok, JSON.stringify(made))
    const tab = made.data.id
    await sleep(700)
    const r = await app.send({ op: 'run', tab, args })
    await sleep(500)
    await app.send({ op: 'tab-close', tab }).catch(() => {})
    return { r, typed: seen.filter((v) => v !== '') }
  } finally { web.close() }
}

for (const [name, args] of CASES) {
  test(`must 1 (가): 닫힌 shadow 비밀번호 칸에 초점 + ${name} → 칸 값 그대로(빈 값), 거절 코드`, async () => {
    const { r, typed } = await tryInput('closed', args)
    assert.deepEqual(typed, [], `닫힌 shadow 안 비밀번호 칸에 글자가 들어감(칸이 쪽에 알린 값 ${typed.length}번): 답 ok=${r.ok} code=${r.code}`)
    assert.equal(r.ok, false)
    assert.ok(['secret_input', 'secret_unreadable', 'strict_tab'].includes(r.code), `거절 코드가 이상함: ${r.code}`)
  })
}

test('대조(지금도 맞음): 열린 shadow 비밀번호 칸에 초점 + keyboard type → 거절되고 칸 값 그대로', async () => {
  const { r, typed } = await tryInput('open', ['keyboard', 'type', SYNTH])
  assert.deepEqual(typed, [])
  assert.equal(r.ok, false)
})
