// M10-1 둘째 고침(tests): find 채우기 넣는 순간 확인. 거짓 성공의 까닭(진단): 엔진 find fill 은 찾은 칸에 표지를 붙인 뒤 표지 선택자로 채우는데, 그 칸이 아직 숨어 있거나 비밀번호 칸이 되어
// 채울 수 없으면 쪽에서 초점이 있던 다른 일반 칸(#t)에 글자를 넣고도 ok=true {filled:"[data-agent-browser-located='true']"} 를 낸다(비밀번호 칸 입력 0, 다른 칸에 글자 들어감).
// 그래서 이 시험은 쪽의 모든 칸(문서 전체 input 캡처)에 글자 입력이 0번임을 단언한다. 아래 앞 설명은 참고용 옛 머리말:
// M10-1-find 거절 단언(M9-5 late-password 의 참고 시험 둘을 단언으로): 비밀번호 칸이 있었던 탭(엄격, 까닭 password)에서, 명령을 보낼 때 없던(또는 안 보이던) 칸이
// 엔진이 기다리는 사이 비밀번호 칸으로 늦게 생겨 채워지는 길. 주인 결정(2026-12-09, D-18 끝 절 "넣는 순간 확인"):
// 엔진에 넣는 그 순간 대상 칸이 비밀번호 칸이 아님을 확인할 때만 허용, 확인이 안 되면 거절.
// 기대(코드에서 베끼지 않음): 비밀번호 칸이 된 칸에는 글자가 들어가지 않는다 — 답은 ok 가 아님, 칸 값은 처음 그대로(빈 값), 칸이 알린 입력 0.
// 어느 거절 코드인지는 고칠 쪽이 정하므로 단언하지 않는다. 대조(통과해야 함): 같은 탭에서 늦게 생기는 일반 글 칸 fill 은 성공하고 값이 들어간다.
// 시간 순서: 칸 만들기는 명령을 보낸 뒤 1초 지나 시험이 서버 단계를 올릴 때만 일어난다. 칸이 알린 만든 시각·명령 보낸 시각·답 시각을 함께 적는다.
// 실제 앱: MAB_TEST_MODE=1·MAB_QUIET=1·임시 MAB_HOME·짧은 /tmp 엔진 소켓 폴더만 쓰고 HOME 은 바꾸지 않는다. 앱은 내 pid 로만 끈다. 글자는 합성 값만.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }
async function startApp() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm101f-'))
  const sock = fs.mkdtempSync('/tmp/m101f-')
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m101f') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const sockPath = path.join(home, 'mab.sock')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../src/cli/mab.mjs')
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

// 쪽: 처음엔 보이는 비밀번호 칸 #seed 하나(탭이 엄격이 됨). 서버 단계가 1 이 되면 #seed 를 지워 지금 비밀번호 칸 0 으로 만든다.
// 단계 2 가 되면 늦은 칸들을 만든다(없던 칸을 만들거나, ). 칸이 생기면 /created?id= 로, 값은 150ms 마다 /val?id=&v= 로, 입력 이벤트는 /v?id=&x= 로 알린다.
const PAGE = `<!doctype html><title>late</title><body><p>late</p>
<input type=password id=seed name=seed>
<input type=text id=t>
<input type=text id=py placeholder=plainpw>
<input type=text id=pp placeholder=latepw style="display:none">
<label for=lp>Late secret</label><input type=text id=lp style="display:none">
<script>
const watch = (el) => {
  fetch('/created?id=' + el.id)
  el.addEventListener('input', () => fetch('/v?id=' + el.id + '&x=' + encodeURIComponent(el.value)))
  setInterval(() => fetch('/val?id=' + el.id + '&v=' + encodeURIComponent(el.value)), 150)
}
const mk = (id, type, extra) => { const e = document.createElement('input'); e.type = type; e.id = id; if (extra) e.placeholder = extra; document.body.appendChild(e); watch(e) }
document.addEventListener('input', (ev) => fetch('/v?id=ANY-' + ev.target.id + '&x=' + encodeURIComponent(ev.target.value)), true)
let ph = 0
setInterval(async () => {
  const n = Number(await (await fetch('/phase')).text())
  if (n >= 1 && ph < 1) { document.getElementById('seed')?.remove() }
  if (n >= 2 && ph < 2) {
    if (location.search.includes('plain')) watch(document.getElementById('py')) // 보이는 일반 글 칸: 처음부터 있고, 값은 단계 2 부터 알린다(대조)
    else {
      mk('x', 'password')
      for (const id of ['pp', 'lp']) { const e = document.getElementById(id); e.type = 'password'; e.style.display = ''; watch(e) }
    }
  }
  ph = Math.max(ph, n)
}, 100)
</script>`
function serve() {
  const st = { phase: 0, created: {}, vals: {}, inputs: {} }
  const server = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x')
    const id = u.searchParams.get('id')
    if (u.pathname === '/phase') { s.writeHead(200, { 'content-type': 'text/plain' }); return s.end(String(st.phase)) }
    if (u.pathname === '/created') { st.created[id] ??= Date.now(); s.writeHead(204); return s.end() }
    if (u.pathname === '/val') { (st.vals[id] ??= []).push(u.searchParams.get('v')); s.writeHead(204); return s.end() }
    if (u.pathname === '/v') { (st.inputs[id] ??= []).push(u.searchParams.get('x')); s.writeHead(204); return s.end() }
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(PAGE)
  })
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res({ st, url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })))
}


import { createHandler } from '../src/main/commands.mjs'

const SYNTH = 'SYNTHETICPW0101'
let app
const front0 = frontApp()
test.before(async () => { app = await startApp() })
test.after(async () => {
  await app?.stop()
  console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
})

async function lateFind(args, plain) {
  const site = await serve()
  let tab
  try {
    const made = await app.send({ op: 'tab-create', url: site.url + (plain ? '?plain' : '') })
    tab = made.data.id
    let strict
    for (let i = 0; i < 20 && !strict; i++) { await sleep(300); strict = (await app.send({ op: 'tab-list' })).data?.tabs?.find?.((t) => t.id === tab)?.strict }
    assert.ok(strict, '엄격 탭 전제')
    site.st.phase = 1
    await sleep(1200)
    await app.send({ op: 'human-done', tab, helper: true })
    await app.send({ op: 'run', tab, args: ['fill', '#t', 'warm'] }) // 초점을 #t 에 둔다(엔진이 잘못 채울 때 들어가던 곳)
    const pending = app.send({ op: 'run', tab, args })
    await sleep(1000)
    site.st.phase = 2
    const r = await pending
    await sleep(700)
    return { r, st: site.st }
  } finally {
    if (tab) await app.send({ op: 'tab-close', tab }).catch(() => {})
    site.close()
  }
}
const anyTyped = (st) => Object.entries(st.inputs).filter(([k, v]) => k.startsWith('ANY-') && v.some((x) => x.includes('SYNTHETIC') || x.includes('plainwords')))

for (const [name, args] of [['placeholder', ['find', 'placeholder', 'latepw', 'fill', SYNTH]], ['label', ['find', 'label', 'Late secret', 'fill', SYNTH]], ['type 동작', ['find', 'placeholder', 'latepw', 'type', SYNTH]]]) {
  test(`실제 앱: find ${name} 가 늦게 비밀번호 칸이 되면 거절, 쪽의 모든 칸(#t·#pp·#lp·#x 포함)에 글자 입력 0번`, async () => {
    const { r, st } = await lateFind(args, false)
    assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200))
    assert.ok(['secret_unreadable', 'secret_input'].includes(r.code), r.code)
    assert.deepEqual(anyTyped(st), [], '어느 칸에든 글자가 들어감: ' + JSON.stringify(st.inputs))
    for (const v of Object.values(st.vals)) assert.ok(v.every((x) => !x.includes('SYNTHETIC')), '칸 값에 글자가 있음')
  })
}
test('실제 앱: 일반 칸 find fill 은 거절되고 칸 값은 그대로, 같은 쪽 CSS fill 은 성공한다(엄격 탭, 판정 다)', async () => {
  const { r, st } = await lateFind(['find', 'placeholder', 'plainpw', 'fill', 'plainwords'], true)
  assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200))
  assert.ok(/ref/.test(r.error) && /CSS/.test(r.error), '안내에 ref·CSS 가 있어야 함: ' + r.error)
  assert.ok(!(st.vals.py ?? []).includes('plainwords'), '#py 에 글자가 들어감')
  assert.deepEqual(anyTyped(st), [], '어느 칸에든 글자가 들어감')
  const { r: r2, st: st2 } = await lateFind(['fill', '#py', 'plainwords'], true)
  assert.equal(r2.ok, true, JSON.stringify(r2).slice(0, 200))
  assert.equal(st2.vals.py?.at(-1), 'plainwords')
})

// 판정 단위(가짜 탭): 엄격 탭의 find fill 은 초점이 어떻든 원래 명령(fill)도 확인용 click 도 엔진에 0번, 거절
const EP = `ws://127.0.0.1:49230/${'d'.repeat(64)}`
const mkTabs = (focusOk) => ({ get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', passwordInfo: async () => ({ count: 0, values: [], focused: false }), sawPasswordOf: () => true, focusPlainOf: async () => focusOk })
const mkEngine = (clickOk = true) => { const calls = []; return { calls, run: async (id, ep, args) => { calls.push(args); return args.includes('click') || args.length === 3 ? { success: clickOk, data: {} } : { success: true, data: {} } } } }
for (const [label, focusOk, clickOk] of [['초점이 일반 칸', true, true], ['초점이 일반 칸 아님', false, true], ['초점 옮기기 실패', true, false]]) {
  test(`가짜 탭: find fill ${label} → 원래 명령·click 모두 엔진에 0번, 거절`, async () => {
    const engine = mkEngine(clickOk)
    const r = await createHandler({ tabs: mkTabs(focusOk), engine, settleMs: 0 })({ op: 'run', tab: 't1', args: ['find', 'placeholder', 'x', 'fill', SYNTH] })
    assert.equal(engine.calls.filter((a) => a.includes('fill')).length, 0)
    assert.equal(engine.calls.filter((a) => a.includes('click')).length, 0)
    assert.equal(r.ok, false)
    assert.ok(['secret_input', 'secret_unreadable'].includes(r.code), r.code)
  })
}
