// M6-3 (D-13 B): 사람 차례. 앞쪽은 앱 없이 가짜 탭·가짜 엔진으로 commands 의 약속만, 뒤쪽은 앱을 한 번만 띄워(시험 모드, MAB_QUIET=1, 임시 MAB_HOME) 묶어 본다.
// 시험 전용 가짜 계정(scripts/intranet-sim/accounts.json)만 쓴다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BAND_NOTE_STILL, HumanTurns, createHandler } from '../src/main/commands.mjs'
import { parseArgs } from '../src/cli/mab.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const ENDPOINT = `ws://127.0.0.1:49250/${'d'.repeat(64)}`
const PW = 'FAKE-pw-for-test-1111'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── 앱 없이: 가짜 탭 ──
// t1 은 풀려서 사람 차례가 될 탭, t2 는 다른 탭. pw 는 지금 보이는 비밀번호 칸 수(다 했음 때 다시 센다).
function fake({ testMode = false, startHuman = true, pw = 1, engineData = {} } = {}) {
  const state = { pw, url: 'http://x/login' }
  const calls = []
  const human = new HumanTurns({ count: async () => state.pw, urlOf: () => state.url })
  if (startHuman) human.open('t1', 'newPasswordField', 'http://x/work/3')
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => state.url, takeReceipt: () => ({}),
    passwordInfo: async (id) => ({ count: id === 't1' ? state.pw : 0, values: id === 't1' ? [PW] : [], focused: false }),
    humanTurnOf: (id) => (id === 't1' ? human.turnOf(id) : null),
    waitHuman: (id, ms) => human.wait(id, ms),
    humanDone: (id, o) => human.done(id, o),
  }
  const engine = {
    run: async (id, ep, args) => {
      calls.push([id, ...args])
      if (args[0] === 'get' && args[1] === 'attr') return { success: true, data: { value: /pass/.test(args[2]) ? 'password' : 'text' } }
      return { success: true, data: engineData }
    },
  }
  const handle = createHandler({ tabs, engine, settleMs: 0, testMode })
  const reached = () => calls.filter((c) => !(c[1] === 'get' && c[2] === 'attr'))
  return { handle, state, human, reached }
}
const run = (h, args, extra = {}, tab = 't1') => h({ op: 'run', tab, args, ...extra })

test('사람 차례 탭: click·eval·open·fill(아이디 칸)은 엔진에 닿지 않고 human_turn 한 줄', async () => {
  const f = fake({ pw: 0 })
  for (const args of [['click', '#a'], ['eval', '1+1'], ['open', 'http://x/y'], ['fill', '#user', 'x'], ['press', 'Enter'], ['reload']]) {
    const r = await run(f.handle, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'human_turn', args.join(' '))
    assert.match(r.error, /사람 차례입니다\(로그인 필요\)/)
    assert.ok(r.error.includes('mab --tab t1 wait-human'))
    assert.ok(!r.error.includes('\n'))
  }
  assert.deepEqual(f.reached(), [])
})

test('사람 차례 탭: snapshot·get·screenshot 은 되고, 답은 비밀번호 가림을 거친다', async () => {
  const f = fake({ engineData: { snapshot: `textbox value="${PW}"`, title: PW } })
  for (const args of [['snapshot'], ['get', 'title'], ['get', 'url'], ['get', 'text', 'body'], ['get', 'count', 'li'], ['get', 'box', 'body'], ['screenshot', '/tmp/x.png']]) {
    const r = await run(f.handle, args)
    assert.equal(r.ok, true, args.join(' '))
    assert.equal(JSON.stringify(r).split(PW).length - 1, 0, `${args.join(' ')}: 비밀번호 노출`)
  }
  assert.equal(f.reached().length, 7)
  // D-18(M7-8, 조정자 허락 2026-12-08): 사람 차례 탭은 로그인한 탭이라 get html 은 허용 목록 밖 — 엔진 전 거절
  const html = await run(f.handle, ['get', 'html', 'body'])
  assert.equal(html.ok, false, 'get html body 가 거절되지 않음')
  assert.ok(['strict_tab', 'human_turn'].includes(html.code), `get html body 코드 ${html.code}`)
  assert.equal(f.reached().length, 7, 'get html body 가 엔진에 닿음')
})

test('비밀번호 칸 입력 거절(secret_input)이 human_turn 보다 먼저', async () => {
  const f = fake()
  for (const args of [['fill', 'input[type=password]', 'x'], ['get', 'value', 'input[type=password]'], ['find', 'label', '비번', 'fill', 'x']]) {
    const r = await run(f.handle, args)
    assert.equal(r.code, 'secret_input', args.join(' '))
  }
  assert.deepEqual(f.reached(), [])
})

test('다른 탭은 그대로 된다', async () => {
  const f = fake()
  const r = await run(f.handle, ['click', '#a'], {}, 't2')
  assert.equal(r.ok, true)
  assert.deepEqual(f.reached(), [['t2', 'click', '#a']])
})

test('사람 차례가 아닌 탭에서 wait-human 은 곧바로 { waited: false }', async () => {
  const f = fake({ startHuman: false })
  const t0 = Date.now()
  assert.deepEqual((await f.handle({ op: 'wait-human', tab: 't1' })).data, { waited: false })
  assert.ok(Date.now() - t0 < 200)
  assert.equal((await f.handle({ op: 'wait-human' })).code, 'need_tab')
})

test('wait-human 은 도우미의 다 했음에 풀리고, 풀리기 전 주소와 지금 주소를 돌려준다', async () => {
  const f = fake({ testMode: true, pw: 1 })
  const waiting = f.handle({ op: 'wait-human', tab: 't1', timeoutMs: 5000 })
  let settled = false
  waiting.then(() => (settled = true))
  await sleep(80)
  assert.equal(settled, false)
  // 아직 칸이 보이면 풀리지 않고 띠 글만 바뀐다
  const still = await f.handle({ op: 'human-done', tab: 't1', helper: true })
  assert.equal(still.data.released, false)
  assert.equal(f.human.turnOf('t1').note, BAND_NOTE_STILL)
  await sleep(40)
  assert.equal(settled, false)
  // 로그인이 끝나 칸이 사라지면 풀린다
  f.state.pw = 0
  f.state.url = 'http://x/work/home'
  assert.equal((await f.handle({ op: 'human-done', tab: 't1', helper: true })).data.released, true)
  const r = await waiting
  assert.deepEqual(r.data, { waited: true, before: 'http://x/work/3', now: 'http://x/work/home' })
  // 풀린 뒤에는 동작이 엔진에 닿는다
  assert.equal((await run(f.handle, ['click', '#a'])).ok, true)
})

test('그대로 넘기기(passOn)는 칸이 보여도 푼다', async () => {
  const f = fake({ testMode: true, pw: 2 })
  const waiting = f.handle({ op: 'wait-human', tab: 't1', timeoutMs: 5000 })
  assert.equal((await f.handle({ op: 'human-done', tab: 't1', helper: true, passOn: true })).data.released, true)
  assert.equal((await waiting).data.waited, true)
})

test('wait-human 한도를 넘으면 wait_timeout 한 줄이고 사람 차례는 남는다', async () => {
  const f = fake()
  const r = await f.handle({ op: 'wait-human', tab: 't1', timeoutMs: 60 })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'wait_timeout')
  assert.ok(!r.error.includes('\n'))
  assert.ok(f.human.turnOf('t1'))
})

test('시험 모드가 아니면 도우미의 다 했음은 거절되고 사람 차례는 그대로', async () => {
  const f = fake({ testMode: false, pw: 0 })
  const r = await f.handle({ op: 'human-done', tab: 't1', helper: true })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'secret_input')
  assert.ok(f.human.turnOf('t1'))
  // 표지 없는 요청도 마찬가지
  assert.equal((await f.handle({ op: 'human-done', tab: 't1' })).ok, false)
  // 시험 모드가 아니면 도우미 표지 요청은 사람 차례를 지나가지 못한다
  assert.equal((await run(f.handle, ['click', '#a'], { helper: true })).code, 'secret_input')
})

test('시험 모드의 도우미 표지 요청은 사람 차례를 지나간다', async () => {
  const f = fake({ testMode: true })
  assert.equal((await run(f.handle, ['click', 'button[type=submit]'], { helper: true })).ok, true)
})

test('HumanTurns: 칸을 못 읽으면(null) 풀지 않고, 탭이 닫히면 기다림이 gone 으로 끝난다', async () => {
  let n = null
  const h = new HumanTurns({ count: async () => n, urlOf: () => 'u' })
  h.open('t1', '401', 'b')
  assert.equal((await h.done('t1')).released, false)
  const w = h.wait('t1', 5000)
  h.drop('t1')
  assert.equal((await w).status, 'gone')
  assert.equal(h.turnOf('t1'), null)
  assert.equal((await h.done('t1')).none, true)
})

test('mab wait-human 명령줄: 탭이 꼭 필요하고, 소켓 시간 한도는 기다림보다 길다', () => {
  assert.ok(parseArgs(['wait-human']).error)
  const p = parseArgs(['--tab', 't3', 'wait-human', '--timeout-ms', '500'])
  assert.deepEqual(p.req, { op: 'wait-human', tab: 't3', timeoutMs: 500 })
  assert.ok(p.sendTimeoutMs > 500)
  const d = parseArgs(['wait-human', '--tab', 't3'])
  assert.equal(d.req.op, 'wait-human')
  assert.ok(d.sendTimeoutMs > 20 * 60 * 1000)
  assert.ok(parseArgs(['--tab', 't3', 'wait-human', '--timeout-ms', 'x']).error)
})

// ── 진짜 앱 한 번 ──
const accounts = JSON.parse(fs.readFileSync(path.join(repo, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts[0]
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ht-'))
const sockDir = fs.mkdtempSync('/tmp/htab-')
let app, sim, side, send, sweep, appLog = ''

before(async () => {
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send } = await import(repo + '/src/cli/mab.mjs'))
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  // 옛: 바탕 폴더 sweep → 새: 기록으로 찾은 이 앱의 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  sweep = () => engineRun({ home, sockDir }).sweep('ht')
  sim = await startSim()
  // 느린 두 걸음 튕김: /late 는 업무 쪽이다가 1.5초 뒤 스스로 로그인 쪽 /gate 로 간다(답이 나간 뒤에 풀림)
  side = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    if (req.url === '/late') return res.end('<h1>업무</h1><script>setTimeout(() => { location.href = "/gate" }, 1500)</script>')
    if (req.url === '/gate') return res.end('<h1>로그인</h1><input type="password" name="p">')
    res.end('<h1>보통</h1><a id="go" href="/late">late</a>')
  })
  await new Promise((r) => side.listen(0, '127.0.0.1', r))
  side.url = `http://127.0.0.1:${side.address().port}`
  app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  app.stdout.on('data', (d) => (appLog += d))
  app.stderr.on('data', (d) => (appLog += d))
  for (let i = 0; i < 80 && !appLog.includes('준비됨'); i++) await sleep(250)
  assert.ok(appLog.includes('준비됨'), '앱이 뜨지 않음: ' + appLog.slice(-300))
})

after(async () => {
  if (app && app.exitCode === null && app.signalCode === null) {
    const gone = new Promise((r) => app.once('exit', r))
    app.kill('SIGTERM')
    await Promise.race([gone, sleep(8000)])
    if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL')
  }
  await sweep?.()
  await sim?.close()
  side?.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})

const arun = (tab, args, extra = {}) => send({ op: 'run', tab, args, ...extra })
const tabInfo = async (id) => (await send({ op: 'tab-list' })).data.tabs.find((t) => t.id === id)
// 사람 몫(시험 도우미): 로그인하고 다 했음을 누른다. 로그인 뒤 쪽이 뜰 때까지 다 했음을 되풀이한다(칸이 남아 있으면 안 풀리는 것이 맞다)
async function humanLogin(tab) {
  await arun(tab, ['fill', 'input[name=username]', accounts.username], { helper: true })
  await arun(tab, ['fill', 'input[type=password]', accounts.password], { helper: true })
  const c = await arun(tab, ['click', 'button[type=submit]'], { helper: true })
  assert.ok(c.ok, JSON.stringify(c))
  for (let i = 0; i < 40; i++) {
    const d = await send({ op: 'human-done', tab, helper: true })
    if (d.data?.released) return
    await sleep(100)
  }
  assert.fail('다 했음이 풀리지 않음')
}

test('앱: 풀림 → 사람 차례 거절 → wait-human 이 도우미의 다 했음에 풀리고 풀리기 전 주소를 줌', async () => {
  const t = (await send({ op: 'tab-create', url: `${sim.login}/login?next=${encodeURIComponent(sim.app + '/list')}` })).data.id
  assert.equal((await tabInfo(t)).humanTurn?.note, null, '처음 연 로그인 쪽은 사람 차례')
  await humanLogin(t)
  assert.equal((await tabInfo(t)).humanTurn, undefined)
  // 서버가 로그인을 잊는다
  sim.setExpireMode('redirect')
  sim.expireAll()
  const o = await arun(t, ['open', sim.app + '/list'])
  assert.equal(o.data?.receipt?.loggedOut ?? o.receipt?.loggedOut, 'newPasswordField', JSON.stringify(o).slice(0, 200))
  assert.ok((await tabInfo(t)).humanTurn)
  // 읽기는 되고 동작은 거절
  assert.equal((await arun(t, ['get', 'title'])).ok, true)
  assert.equal((await arun(t, ['snapshot'])).ok, true)
  for (const args of [['click', 'button[type=submit]'], ['eval', '1+1'], ['open', sim.app + '/list']]) assert.equal((await arun(t, args)).code, 'human_turn', args[0])
  assert.equal((await arun(t, ['fill', 'input[type=password]', 'x'])).code, 'secret_input')
  assert.equal((await send({ op: 'run', tab: t, args: ['eval', '1'], helper: false })).code, 'secret_input', '도우미 표지는 시험 모드에서만 켜는 값(true)')
  // 다른 탭은 그대로
  const other = (await send({ op: 'tab-create', url: side.url + '/' })).data.id
  assert.equal((await arun(other, ['click', '#go'])).ok, true)
  await send({ op: 'tab-close', tab: other })
  // 기다리다 사람이 로그인하고 다 했음
  const waiting = send({ op: 'wait-human', tab: t, timeoutMs: 20000 }, { timeoutMs: 25000 })
  await sleep(300)
  // 아직 로그인 칸이 보이는 채로 다 했음 → 안 풀림
  assert.equal((await send({ op: 'human-done', tab: t, helper: true })).data.released, false)
  assert.match((await tabInfo(t)).humanTurn.note, /아직 로그인 화면이 보입니다/)
  sim.setExpireMode('redirect')
  await humanLogin(t)
  const w = await waiting
  assert.equal(w.ok, true, JSON.stringify(w))
  assert.equal(w.data.waited, true)
  assert.equal(w.data.before, sim.app + '/list', '풀리기 전 주소')
  assert.ok(typeof w.data.now === 'string' && w.data.now.length > 0)
  assert.equal((await arun(t, ['get', 'title'])).ok, true)
  // D-18(M7-8, 조정자 허락 2026-12-08): 풀린 뒤 동작은 되지만, 로그인한 탭이라 eval 은 닫힐 때까지 엔진 전 strict_tab
  assert.equal((await arun(t, ['click', 'body'])).ok, true, '풀린 뒤에는 동작이 된다')
  const titleOf = async () => { const r = await arun(t, ['get', 'title']); return r.data?.title ?? r.title }
  const title0 = await titleOf()
  assert.ok(typeof title0 === 'string' && title0.length > 0 && title0 !== 'm78-ran', `제목을 못 읽음: ${title0}`)
  const ev = await arun(t, ['eval', 'document.title="m78-ran";1'])
  assert.equal(ev.code, 'strict_tab', JSON.stringify(ev).slice(0, 200))
  assert.equal(await titleOf(), title0, 'eval 이 엔진에 닿아 실행됨')
  assert.deepEqual((await send({ op: 'wait-human', tab: t })).data, { waited: false })
  await send({ op: 'tab-close', tab: t })
})

test('앱: 답이 나간 뒤 늦게 알아챈 풀림도 다음 명령이 human_turn', async () => {
  const t = (await send({ op: 'tab-create', url: side.url + '/' })).data.id
  const c = await arun(t, ['click', '#go']) // 답은 곧 나가고 1.5초 뒤 로그인 쪽으로 튕긴다
  assert.equal(c.ok, true)
  assert.equal(c.data?.receipt?.loggedOut, undefined)
  let info
  for (let i = 0; i < 40 && !info?.humanTurn; i++) { await sleep(100); info = await tabInfo(t) }
  assert.ok(info?.humanTurn, '늦은 풀림을 못 알아챔')
  assert.equal((await arun(t, ['eval', '1'])).code, 'human_turn')
  const w = await send({ op: 'wait-human', tab: t, timeoutMs: 200 })
  assert.equal(w.code, 'wait_timeout')
  await send({ op: 'tab-close', tab: t })
})

test('앱 기록과 답에 비밀번호·다리 주소가 없다', () => {
  assert.match(appLog, /사람 차례: newPasswordField \(탭 t\d+\)/)
  assert.ok(!appLog.includes(accounts.password))
  assert.ok(!appLog.includes('ws://'))
})
