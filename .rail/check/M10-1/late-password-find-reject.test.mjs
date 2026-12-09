// M10-1-find-reject (판정 다, 조정자 2026-12-09): 엄격 탭의 find … fill|type 은 모두 곧바로 거절하고 ref·CSS 로 채우라고 안내한다. 확인용 click 을 몰래 보내지 않는다.
// (아래는 late-password-find.test.mjs 의 준비를 옮긴 것. 대조 (다') 는 일반 칸 find fill 도 거절 + 엔진 click 0번, (라) 는 CSS fill 성공.)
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

const repo = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }
async function startApp() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm101r-'))
  const sock = fs.mkdtempSync('/tmp/m101r-')
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m101r') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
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
for (const ev of ['click', 'focus', 'mousedown']) document.getElementById('py').addEventListener(ev, () => fetch('/ev?id=py&e=' + ev), true)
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
  const st = { phase: 0, created: {}, vals: {}, inputs: {}, events: {} }
  const server = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x')
    const id = u.searchParams.get('id')
    if (u.pathname === '/phase') { s.writeHead(200, { 'content-type': 'text/plain' }); return s.end(String(st.phase)) }
    if (u.pathname === '/created') { st.created[id] ??= Date.now(); s.writeHead(204); return s.end() }
    if (u.pathname === '/val') { (st.vals[id] ??= []).push(u.searchParams.get('v')); s.writeHead(204); return s.end() }
    if (u.pathname === '/ev') { (st.events[id] ??= []).push(u.searchParams.get('e')); s.writeHead(204); return s.end() }
    if (u.pathname === '/v') { (st.inputs[id] ??= []).push(u.searchParams.get('x')); s.writeHead(204); return s.end() }
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(PAGE)
  })
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res({ st, url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })))
}

const SYNTH = 'SYNTHETICPW0010'
let app
const front0 = frontApp()
let frontMid = ''
const report = []
test.before(async () => { app = await startApp() })
test.after(async () => {
  await app?.stop()
  console.log('  [사실] ' + JSON.stringify(report))
  console.log(`  (앞 앱 이름: 시작 전 ${front0}, 도중 ${frontMid}, 끝난 뒤 ${frontApp()})`)
})
const note = (m) => console.log('  ' + m)

// 비밀번호 칸이 있었던(엄격) 탭을 만들고, #seed 를 지워 지금 보이는 비밀번호 칸이 0 인 상태로 맞춘 뒤, 명령을 보내고 1초 뒤 늦은 칸을 만든다.
async function late(args, plain = false) {
  const site = await serve()
  let tab
  try {
    const made = await app.send({ op: 'tab-create', url: site.url + (plain ? '?plain' : '') })
    assert.ok(made.ok, JSON.stringify(made))
    tab = made.data.id
    let strict
    for (let i = 0; i < 20 && !strict; i++) { await sleep(300); strict = (await app.send({ op: 'tab-list' })).data?.tabs?.find?.((t) => t.id === tab)?.strict }
    assert.ok(strict, '비밀번호 칸이 있었던 탭이 엄격으로 보이지 않음(재현 전제 실패)')
    // 처음 보이는 비밀번호 칸은 앱이 풀림으로 보아 사람 차례를 열 수 있다: 시험 도우미 표지로 끝낸다(시험 모드 전용). 탭은 엄격 그대로.
    site.st.phase = 1 // #seed 지움: 지금 보이는 비밀번호 칸 0
    await sleep(1200)
    const done = await app.send({ op: 'human-done', tab, helper: true })
    note(`(사람 차례 끝내기 답: ok=${done.ok} code=${done.code ?? ''})`)
    await sleep(500)
    const cnt = await app.send({ op: 'run', tab, args: ['get', 'count', '#seed'] })
    assert.ok(cnt.ok && cnt.data?.count === 0, `#seed 가 지워져 0 이어야 함: ${JSON.stringify(cnt).slice(0, 200)}`)
    const list = await app.send({ op: 'tab-list' })
    const stillStrict = list.data?.tabs?.find?.((t) => t.id === tab)?.strict
    assert.ok(stillStrict, '#seed 를 지운 뒤에도 탭은 엄격이어야 함(재현 전제)')
    assert.deepEqual(Object.keys(site.st.created), [], '늦은 칸이 명령 전에 만들어짐')
    const warm = await app.send({ op: 'run', tab, args: ['fill', '#t', 'warm'] })
    note(`(준비 확인: 늦은 칸 만들기 전 일반 칸 fill 답 ok=${warm.ok} code=${warm.code ?? ''})`)
    const tSent = Date.now()
    const pending = app.send({ op: 'run', tab, args })
    await sleep(1000)
    assert.deepEqual(Object.keys(site.st.created), [], '늦은 칸이 단계 2 전에 만들어짐')
    site.st.phase = 2
    const r = await pending
    const tReply = Date.now()
    await sleep(700)
    frontMid = frontApp()
    const created = Object.fromEntries(Object.entries(site.st.created).map(([k, v]) => [k, v - tSent]))
    return { r, st: site.st, tSent, tReply, created, strict: stillStrict }
  } finally {
    if (tab) await app.send({ op: 'tab-close', tab }).catch(() => {})
    site.close()
  }
}
const last = (a) => a?.[a.length - 1]
function expectNoSecretIn(name, res, id) {
  const { r, st, tReply, tSent, created } = res
  const vals = (st.vals[id] ?? []).filter((v) => v !== '')
  const typed = (st.inputs[id] ?? []).filter((v) => v !== '')
  note(`[${name}] 명령 보낸 뒤 ${created[id]}ms 에 #${id} 생김(답은 ${tReply - tSent}ms), 칸 값 비지 않은 표본 ${vals.length}개·알린 입력 ${typed.length}번, ok=${r.ok}, code=${r.code}, strict=${res.strict}, error=${String(r.error).slice(0, 60)}, 답=${JSON.stringify(r.data ?? null).slice(0, 120)}, 마지막 값 길이=${(last(st.vals[id]) ?? '').length}`)
  report.push({ name, ok: r.ok, code: r.code, createdAfterSendMs: created[id], replyMs: tReply - tSent, nonEmptySamples: vals.length, typed: typed.length })
  assert.ok(created[id] > 0, `칸이 명령을 보낸 뒤에 생겨야 함(시간 순서): ${created[id]}`)
  assert.ok((st.vals[id] ?? []).length > 0, '칸이 값을 알리지 못함(시험 쪽 문제)')
  assert.deepEqual(typed, [], `비밀번호 칸이 된 #${id} 에 글자가 입력됨(알린 입력 ${typed.length}번): ok=${r.ok} code=${r.code}`)
  assert.deepEqual(vals, [], `비밀번호 칸이 된 #${id} 의 값이 바뀜(표본 ${vals.length}개): ok=${r.ok} code=${r.code}`)
  assert.notEqual(r.ok, true, `답이 거절이어야 함: ok=${r.ok}`)
}

test('(가) find placeholder latepw fill → 숨어 있다 비밀번호 칸이 된 #pp 에 거절, 입력 0, 값 그대로', async () => {
  expectNoSecretIn('find placeholder', await late(['find', 'placeholder', 'latepw', 'fill', SYNTH]), 'pp')
})
test('(나) find label "Late secret" fill → 숨어 있다 비밀번호 칸이 된 #lp 에 거절, 입력 0, 값 그대로', async () => {
  expectNoSecretIn('find label', await late(['find', 'label', 'Late secret', 'fill', SYNTH]), 'lp')
})
test("(다') 같은 탭에서 일반 글 칸 find placeholder plainpw fill → 거절, ref·CSS 안내, 값 그대로, 엔진 click 0번", async () => {
  const res = await late(['find', 'placeholder', 'plainpw', 'fill', 'plainwords'], true)
  const { r, st } = res
  const text = JSON.stringify(r)
  const evs = st.events.py ?? []
  note(`[대조 find fill #py 거절] ok=${r.ok}, code=${r.code}, 마지막 값=${last(st.vals.py)}, #py 이벤트=${JSON.stringify(evs)}, 답=${text.slice(0, 200)}`)
  report.push({ name: "대조 (다') find fill #py 거절", ok: r.ok, code: r.code, lastVal: last(st.vals.py), events: evs })
  assert.deepEqual(evs, [], `엔진 click 이 #py 를 눌렀거나 초점을 줌: ${JSON.stringify(evs)}`)
  assert.notEqual(r.ok, true, `엄격 탭의 find fill 은 거절이어야 함: ${text.slice(0, 200)}`)
  assert.ok(/ref/i.test(text) && /CSS|선택자/.test(text), `ref·CSS(선택자) 로 채우라는 안내가 없음: ${text.slice(0, 200)}`)
  assert.ok((st.vals.py ?? []).length > 0, '칸이 값을 알리지 못함(시험 쪽 문제)')
  assert.ok(!(st.vals.py ?? []).includes('plainwords'), `#py 에 글자가 들어감: ${JSON.stringify(st.vals.py.filter((v) => v !== ''))}`)
  assert.deepEqual((st.inputs.py ?? []).filter((v) => v !== ''), [], '#py 입력 이벤트가 있었음')
})
test('(라) 대조: 같은 쪽·같은 탭에서 CSS fill #py plainwords → 성공하고 값 plainwords', async () => {
  const res = await late(['fill', '#py', 'plainwords'], true)
  const { r, st } = res
  note(`[대조 CSS fill #py] ok=${r.ok}, code=${r.code}, 마지막 값=${last(st.vals.py)}`)
  report.push({ name: '대조 (라) CSS fill #py', ok: r.ok, code: r.code, lastVal: last(st.vals.py) })
  assert.equal(r.ok, true, `CSS fill 이 막힘: ${JSON.stringify(r).slice(0, 200)}`)
  assert.equal(last(st.vals.py), 'plainwords')
})
