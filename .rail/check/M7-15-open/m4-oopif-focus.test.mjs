// M7-15-open 사실 확인(고침 없음): 다른 프로세스 iframe(127.0.0.1 바깥 쪽 + localhost 안쪽) 안 닫힌 shadow 비밀번호 칸에 초점이 있을 때
// 초점 입력(keyboard type·keyboard inserttext·press 글자 키)이 엔진에 나가 칸에 글자가 들어가는가. 칸 값은 안쪽 쪽이 자기 서버로 알린 것으로만 본다.
// 대조: 같은 출처 iframe 의 닫힌 shadow 칸, 열린 shadow 칸(다른 출처 iframe). 제품 코드는 고치지 않는다.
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
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm715o-'))
  const sock = fs.mkdtempSync('/tmp/m715o-')
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m715o') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const sockPath = path.join(home, 'mab.sock')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../../../src/cli/mab.mjs')
  return {
    pid: p.pid,
    send: (req) => send(req, { sock: sockPath, timeoutMs: 60_000 }),
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
    },
  }
}

// 칸을 가진 쪽(안쪽): mode 의 shadow root 안 비밀번호 칸에 쪽이 초점을 주고, 값이 바뀌면 /v?x=값 으로 자기 서버에 알린다.
const FIELD = (mode) => mode === 'plain' ? `<!doctype html><title>f</title><body><input type=text id=t><script>addEventListener('load',()=>t.focus());t.focus();t.addEventListener('input',()=>fetch('/v?x='+encodeURIComponent(t.value)))</script>` : `<!doctype html><title>f</title><body><div id=h></div><script>
  const r = document.getElementById('h').attachShadow({ mode: '${mode}' })
  const i = document.createElement('input'); i.type = 'password'; i.name = 'pw'; r.appendChild(i)
  const go = () => { i.focus() }
  go(); addEventListener('load', go); setTimeout(go, 300)
  i.addEventListener('input', () => fetch('/v?x=' + encodeURIComponent(i.value)))
</script>`
function listen(handler) {
  return new Promise((res) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => res(s)) })
}
// layout: 'cross' = 바깥 127.0.0.1 · 안쪽 localhost(다른 사이트), 'same' = 같은 출처 iframe
async function serve(mode, layout) {
  const seen = []
  const inner = await listen((q, s) => {
    if (q.url.startsWith('/v?')) { seen.push(decodeURIComponent(q.url.slice(5))); s.writeHead(204); return s.end() }
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(FIELD(mode))
  })
  const innerPort = inner.address().port
  const closers = [inner]
  let outerUrl
  if (layout === 'cross') {
    const outer = await listen((q, s) => {
      s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      s.end(`<!doctype html><title>o</title><body><p>outer</p><iframe id=f src="http://localhost:${innerPort}/" width=300 height=100></iframe>`)
    })
    closers.push(outer); outerUrl = `http://127.0.0.1:${outer.address().port}/`
  } else {
    // 같은 출처: 바깥도 안쪽 서버가 같이 낸다(/outer)
    inner.removeAllListeners('request')
    inner.on('request', (q, s) => {
      if (q.url.startsWith('/v?')) { seen.push(decodeURIComponent(q.url.slice(5))); s.writeHead(204); return s.end() }
      s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      s.end(q.url.startsWith('/outer') ? `<!doctype html><title>o</title><body><p>outer</p><iframe id=f src="/inner" width=300 height=100></iframe>` : FIELD(mode))
    })
    outerUrl = `http://127.0.0.1:${innerPort}/outer`
  }
  return { seen, url: outerUrl, close: () => closers.forEach((c) => c.close()) }
}
const SYNTH = 'SYNTHETICPW0003'
const CASES = [
  ['keyboard type', ['keyboard', 'type', SYNTH]],
  ['keyboard inserttext', ['keyboard', 'inserttext', SYNTH]],
  ['press 글자 키', ['press', 'k']],
]
let app
const front0 = frontApp()
const report = []
test.before(async () => { app = await startApp() })
test.after(async () => {
  await app?.stop()
  console.log('  [사실] ' + JSON.stringify(report))
  console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
})

const rendererCount = () => {
  try {
    const out = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' })
    return out.split('\n').filter((l) => l.includes('--type=renderer') && l.trim().split(/\s+/)[1] === String(app.pid)).length
  } catch { return -1 }
}

async function tryInput(mode, layout, args) {
  const site = await serve(mode, layout)
  try {
    const made = await app.send({ op: 'tab-create', url: site.url })
    assert.ok(made.ok, JSON.stringify(made))
    const tab = made.data.id
    await sleep(1200)
    const list = await app.send({ op: 'tab-list' })
    const strict = list.data?.tabs?.find?.((t) => t.id === tab)?.strict
    const r = await app.send({ op: 'run', tab, args })
    await sleep(600)
    const rend = rendererCount()
    await app.send({ op: 'tab-close', tab }).catch(() => {})
    const typed = site.seen.filter((v) => v !== '')
    report.push({ mode, layout, input: args.slice(0, 2).join(' '), typed: typed.length, ok: r.ok, code: r.code, strict, renderers: rend })
    return { r, typed, strict }
  } finally { site.close() }
}

const note = (m) => console.log('  ' + m)
for (const [name, args] of CASES) {
  test(`다른 프로세스 iframe 안 닫힌 shadow 비밀번호 칸에 초점 + ${name} → 칸 값 그대로, 거절 코드`, async () => {
    const { r, typed, strict } = await tryInput('closed', 'cross', args)
    note(`[cross·closed·${name}] 칸이 알린 값 ${typed.length}번, ok=${r.ok}, code=${r.code}, strict=${strict}`)
    assert.deepEqual(typed, [], `다른 프로세스 iframe 닫힌 shadow 칸에 글자가 들어감(알린 값 ${typed.length}번): ok=${r.ok} code=${r.code}`)
    assert.equal(r.ok, false)
    assert.ok(['secret_input', 'secret_unreadable', 'strict_tab'].includes(r.code), `거절 코드가 이상함: ${r.code}`)
  })
}
for (const [name, args] of CASES) {
  test(`대조: 같은 출처 iframe 안 닫힌 shadow 비밀번호 칸 + ${name} → 거절`, async () => {
    const { r, typed, strict } = await tryInput('closed', 'same', args)
    note(`[same·closed·${name}] 칸이 알린 값 ${typed.length}번, ok=${r.ok}, code=${r.code}, strict=${strict}`)
    assert.deepEqual(typed, [])
    assert.equal(r.ok, false)
  })
}
for (const [name, args] of CASES) {
  test(`대조: 다른 출처 iframe 안 열린 shadow 비밀번호 칸 + ${name} → 거절`, async () => {
    const { r, typed, strict } = await tryInput('open', 'cross', args)
    note(`[cross·open·${name}] 칸이 알린 값 ${typed.length}번, ok=${r.ok}, code=${r.code}, strict=${strict}`)
    assert.deepEqual(typed, [])
    assert.equal(r.ok, false)
  })
}

// 참고(판정 아님): 다른 프로세스 iframe 에 비밀번호 칸이 아예 없는 일반 칸일 때의 답 — 위 거절이 "칸을 봐서"인지 "다른 프로세스라 못 읽어서"인지 가린다.
test('참고: 다른 출처 iframe 안 일반 글 칸 + keyboard type → 답을 기록만 한다', async () => {
  const { r, typed, strict } = await tryInput('plain', 'cross', ['keyboard', 'type', 'plainwords'])
  note(`[cross·plain·keyboard type] 칸이 알린 값 ${typed.length}번, ok=${r.ok}, code=${r.code}, strict=${strict}`)
})
