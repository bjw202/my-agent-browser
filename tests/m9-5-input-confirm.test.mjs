// M9-5 넣는 순간 확인(D-18 끝 절): 비밀번호 칸이 있었던 탭은 글자를 넣는 그 순간 대상이 비밀번호 칸이 아님을 확인할 때만 엔진에 보낸다.
// 판정 단위는 가짜 탭으로, 정상 일반 칸 입력은 실제 앱으로(MAB_TEST_MODE·MAB_QUIET·임시 MAB_HOME·짧은 /tmp 엔진 소켓 폴더, HOME 은 그대로). 글자는 합성 값만.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49230/${'d'.repeat(64)}`
const SYNTH = 'SYNTHETICPW0095'
// 비밀번호 칸이 지금은 없지만 있었던 탭(sawPassword): passwordInfo 는 0 칸
const mkTabs = (over = {}) => ({ get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', passwordInfo: async () => ({ count: 0, values: [], focused: false }), sawPasswordOf: () => true, ...over })
const mkEngine = (typeOf) => {
  const calls = []
  return { calls, run: async (id, ep, args) => { calls.push(args); return args[0] === 'get' && args[1] === 'attr' ? typeOf(args) : { success: true, data: {} } } }
}
const run = (tabs, engine, args) => createHandler({ tabs, engine, settleMs: 0 })({ op: 'run', tab: 't1', args })
const sent = (engine, name) => engine.calls.filter((a) => a[0] === name)

test('선택자 채우기: 일반 칸으로 확인되면 보낸다(속성 물음 1번 + fill 1번)', async () => {
  const engine = mkEngine(() => ({ success: true, data: { value: 'text' } }))
  const r = await run(mkTabs(), engine, ['fill', '#a', SYNTH])
  assert.equal(r.ok, true)
  assert.equal(sent(engine, 'fill').length, 1)
  assert.equal(engine.calls.filter((a) => a[0] === 'get').length, 1)
})
test('선택자 채우기·type: 비밀번호 칸이면 secret_input, 엔진에 fill·type 0번', async () => {
  for (const cmd of ['fill', 'type']) {
    const engine = mkEngine(() => ({ success: true, data: { value: 'password' } }))
    const r = await run(mkTabs(), engine, [cmd, '#a', SYNTH])
    assert.equal(r.ok, false)
    assert.equal(r.code, 'secret_input')
    assert.equal(sent(engine, cmd).length, 0)
  }
})
test('선택자 채우기: 확인 못 하면(물음 실패·예외) secret_unreadable, 엔진에 fill 0번', async () => {
  for (const typeOf of [() => ({ success: false, error: 'x' }), () => { throw new Error('x') }]) {
    const engine = mkEngine(typeOf)
    const r = await run(mkTabs(), engine, ['fill', '#a', SYNTH])
    assert.equal(r.code, 'secret_unreadable')
    assert.match(r.error, /사람에게/)
    assert.equal(sent(engine, 'fill').length, 0)
  }
})
test('키보드 직접 입력: 초점이 일반 칸으로 확인되면 보내고, 확인 못 하면 secret_unreadable·엔진 0번', async () => {
  for (const args of [['keyboard', 'type', SYNTH], ['keyboard', 'inserttext', SYNTH], ['press', 'k'], ['clipboard', 'paste']]) {
    const ok = mkEngine(() => ({ success: true, data: {} }))
    const r1 = await run(mkTabs({ focusPlainOf: async () => true }), ok, args)
    assert.equal(r1.ok, true, args.join(' '))
    assert.equal(ok.calls.length, 1)
    const no = mkEngine(() => ({ success: true, data: {} }))
    const r2 = await run(mkTabs({ focusPlainOf: async () => false }), no, args)
    assert.equal(r2.code, 'secret_unreadable', args.join(' '))
    assert.equal(no.calls.length, 0)
  }
})
test('초점이 비밀번호 칸임을 아는 탭은 옛 길 그대로 secret_input', async () => {
  const engine = mkEngine(() => ({ success: true, data: {} }))
  const r = await run(mkTabs({ passwordInfo: async () => ({ count: 1, values: [], focused: true }), focusPlainOf: async () => true }), engine, ['keyboard', 'type', SYNTH])
  assert.equal(r.code, 'secret_input')
  assert.equal(engine.calls.length, 0)
})
test('비밀번호 칸이 있었던 적 없는 탭(또는 확인 함수 없는 가짜 탭)은 지금 동작 그대로: 확인 없이 보낸다', async () => {
  const e1 = mkEngine(() => ({ success: true, data: { value: 'password' } }))
  const r1 = await run(mkTabs({ sawPasswordOf: () => false, focusPlainOf: async () => false }), e1, ['keyboard', 'type', 'ab'])
  assert.equal(r1.ok, true)
  const e2 = mkEngine(() => ({ success: true, data: {} }))
  const r2 = await run(mkTabs({ sawPasswordOf: undefined }), e2, ['fill', '#a', 'ab'])
  assert.equal(r2.ok, true)
  assert.equal(e2.calls.length, 1) // 속성 물음 없음
})
test('입력이 아닌 명령(click·get text)은 확인 없이 통과한다', async () => {
  const engine = mkEngine(() => ({ success: true, data: {} }))
  const t = mkTabs({ focusPlainOf: async () => false })
  assert.equal((await run(t, engine, ['click', '#a'])).ok, true)
  assert.equal((await run(t, engine, ['get', 'text', 'body'])).ok, true)
})

// ── 실제 앱: 비밀번호 칸이 있었던 탭에서도 정상 일반 칸 입력은 그대로 성공 ──
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const repo = path.resolve(import.meta.dirname, '..')
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }
async function startApp() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm95i-'))
  const sock = fs.mkdtempSync('/tmp/m95i-')
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m95i') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../src/cli/mab.mjs')
  return {
    send: (req) => send(req, { sock: path.join(home, 'mab.sock'), timeoutMs: 60_000 }),
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
    },
  }
}
test('실제 앱: 비밀번호 칸이 있는(있었던) 탭의 일반 칸 fill·keyboard type 은 그대로 성공', async () => {
  const front0 = frontApp()
  const vals = []
  const server = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x')
    if (u.pathname === '/v') { vals.push(u.searchParams.get('x')); s.writeHead(204); return s.end() }
    if (u.pathname === '/plain') { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return s.end('<!doctype html><title>plain</title><body><button id=b>b</button>') }
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    s.end(`<!doctype html><title>p</title><body><input type=password id=pw><input type=text id=t><input type=text id=u><script>
      for (const e of document.querySelectorAll('#t,#u')) e.addEventListener('input', () => fetch('/v?x=' + encodeURIComponent(e.id + ':' + e.value)))
      setTimeout(() => document.getElementById('pw').remove(), 1500)</script>`)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const app = await startApp()
  let tab
  try {
    const made = await app.send({ op: 'tab-create', url: `http://127.0.0.1:${server.address().port}/` })
    assert.ok(made.ok, JSON.stringify(made))
    tab = made.data.id
    let strict
    for (let i = 0; i < 20 && !strict; i++) { await sleep(300); strict = (await app.send({ op: 'tab-list' })).data?.tabs?.find?.((t) => t.id === tab)?.strict }
    assert.ok(strict, '비밀번호 칸이 있는 탭이 엄격으로 보이지 않음(전제 실패)')
    await sleep(2000) // 비밀번호 칸이 쪽에서 지워진 뒤: 지금은 보이는 칸 0(탭은 엄격 그대로)
    const done = await app.send({ op: 'human-done', tab, helper: true })
    assert.ok(done.ok || done.code, JSON.stringify(done))
    const f = await app.send({ op: 'run', tab, args: ['fill', '#t', 'plainwords'] })
    assert.equal(f.ok, true, JSON.stringify(f).slice(0, 200))
    const fo = await app.send({ op: 'run', tab, args: ['focus', '#u'] })
    assert.equal(fo.ok, true, JSON.stringify(fo).slice(0, 200))
    const k = await app.send({ op: 'run', tab, args: ['keyboard', 'type', 'typedwords'] })
    assert.equal(k.ok, true, JSON.stringify(k).slice(0, 200))
    await sleep(500)
    assert.ok(vals.some((v) => v === 't:plainwords'), `fill 값이 안 들어감: ${JSON.stringify(vals)}`)
    assert.ok(vals.some((v) => v.startsWith('u:') && v.endsWith('typedwords')), `keyboard type 값이 안 들어감: ${JSON.stringify(vals)}`)
    // 조정자 조건(M9-5): 비밀번호 칸이 있었던 적(sawPassword)은 strict 처럼 탭이 닫힐 때까지 내려가지 않는다 — 이동·새로 고침 뒤에도 참.
    //  재는 길: 일반 칸이 아닌 단추에 초점을 두고 keyboard type → 표지가 살아 있으면 확인 못 함(secret_unreadable)으로 거절, 엔진에 안 감.
    const base = `http://127.0.0.1:${server.address().port}`
    for (const step of [['open', `${base}/plain`], ['reload']]) {
      const nav = await app.send({ op: 'run', tab, args: step })
      assert.equal(nav.ok, true, `${step[0]}: ${JSON.stringify(nav).slice(0, 200)}`)
      assert.ok((await app.send({ op: 'tab-list' })).data?.tabs?.find?.((t) => t.id === tab)?.strict, `${step[0]} 뒤 엄격이 풀림`)
      assert.equal((await app.send({ op: 'run', tab, args: ['focus', '#b'] })).ok, true)
      const kb = await app.send({ op: 'run', tab, args: ['keyboard', 'type', 'zz'] })
      assert.equal(kb.ok, false, `${step[0]} 뒤 비밀번호 칸이 있었던 적이 내려감(단추 초점 keyboard type 이 지나감): ${JSON.stringify(kb).slice(0, 200)}`)
      assert.equal(kb.code, 'secret_unreadable', JSON.stringify(kb).slice(0, 200))
    }
    // 대조: 비밀번호 칸을 본 적 없는 새 탭에서는 같은 입력이 지나간다(표지가 없으면 지금 동작 그대로)
    const fresh = await app.send({ op: 'tab-create', url: `${base}/plain` })
    assert.ok(fresh.ok, JSON.stringify(fresh))
    try {
      await sleep(500)
      assert.equal((await app.send({ op: 'run', tab: fresh.data.id, args: ['focus', '#b'] })).ok, true)
      const kf = await app.send({ op: 'run', tab: fresh.data.id, args: ['keyboard', 'type', 'zz'] })
      assert.equal(kf.ok, true, `표지 없는 탭의 keyboard type 이 막힘: ${JSON.stringify(kf).slice(0, 200)}`)
    } finally { await app.send({ op: 'tab-close', tab: fresh.data.id }).catch(() => {}) }
    const mid = frontApp()
    console.log(`  (앞 앱 이름: 시작 전 ${front0}, 도중 ${mid}, 끝난 뒤 ${frontApp()})`)
  } finally {
    if (tab) await app.send({ op: 'tab-close', tab }).catch(() => {})
    await app.stop()
    server.close()
  }
})
