// M6-2 (D-12 D, T-05): 풀림 알아채기. 판정 함수와 가짜 탭 쪽은 앱 없이, 진짜 탭·프레임 쪽은 앱을 한 번만 띄워(시험 모드, 임시 MAB_HOME) 묶어 본다.
// 앱 창이 잠깐 뜬다(앞으로 가져오지 않음). 시험 전용 가짜 계정(scripts/intranet-sim/accounts.json)만 쓴다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { countGrew, createHandler, pickReason } from '../src/main/commands.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const ENDPOINT = `ws://127.0.0.1:49240/${'e'.repeat(64)}`

// ── 앱 없이: 판정 함수 ──
test('까닭 고르기: basicAuth > 401 > newPasswordField, 없으면 null', () => {
  assert.equal(pickReason(['newPasswordField', '401', 'basicAuth']), 'basicAuth')
  assert.equal(pickReason(['newPasswordField', '401']), '401')
  assert.equal(pickReason(['newPasswordField']), 'newPasswordField')
  assert.equal(pickReason([]), null)
})

test('셈 견주기: 늘 때만 풀림(0 → 1 이상 포함), 같거나 줄거나 못 읽으면 아님', () => {
  assert.equal(countGrew(0, 1), true)
  assert.equal(countGrew(1, 2), true)
  assert.equal(countGrew(1, 1), false)
  assert.equal(countGrew(2, 1), false)
  assert.equal(countGrew(null, 1), false)
  assert.equal(countGrew(0, null), false)
})

// ── 앱 없이: 가짜 탭 ──
function fake({ withLogin, reason = 'newPasswordField', engineOk = true } = {}) {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', takeReceipt: () => ({}), create: async () => ({ id: 't9', url: 'http://x/' }) }
  if (withLogin) {
    tabs.loginBegin = async (id) => (calls.push(['begin', id]), { count: 0, t0: 1 })
    tabs.loginCheck = async (id, begin) => (calls.push(['check', id, begin.count]), reason)
  }
  const engine = { run: async (id, ep, args) => (calls.push(args), engineOk ? { success: true, data: {} } : { success: false, error: '실패' }) }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), calls }
}
const act = (h, args) => h({ op: 'run', tab: 't1', args })

test('탭 관리 쪽에 풀림 함수가 없는 가짜 탭은 판정하지 않는다', async () => {
  const { handle, calls } = fake({ withLogin: false })
  const r = await act(handle, ['click', '#a'])
  assert.equal(r.ok, true)
  assert.equal(r.data.receipt, undefined)
  assert.deepEqual(calls, [['click', '#a']])
  const c = await handle({ op: 'tab-create', url: 'http://x/' })
  assert.equal(c.data.receipt, undefined)
})

test('가짜 탭의 풀림 함수가 까닭을 주면 성공 답은 data.receipt, 실패 답은 receipt 에 loggedOut', async () => {
  const ok = fake({ withLogin: true, reason: '401' })
  const r = await act(ok.handle, ['click', '#a'])
  assert.equal(r.data.receipt.loggedOut, '401')
  const bad = fake({ withLogin: true, reason: 'basicAuth', engineOk: false })
  const r2 = await act(bad.handle, ['open', 'http://x/'])
  assert.equal(r2.ok, false)
  assert.equal(r2.receipt.loggedOut, 'basicAuth')
  const c = fake({ withLogin: true })
  assert.equal((await c.handle({ op: 'tab-create', url: 'http://x/' })).data.receipt.loggedOut, 'newPasswordField')
})

test('읽기와 dialog status 는 판정하지 않고, hover·scroll·focus 는 동작이라 판정한다(M6-7)', async () => {
  const f = fake({ withLogin: true })
  for (const args of [['get', 'title'], ['snapshot'], ['dialog', 'status']]) await act(f.handle, args)
  assert.equal(f.calls.filter((c) => c[0] === 'begin' || c[0] === 'check').length, 0)
  for (const args of [['hover', '#a'], ['scroll', 'down'], ['focus', '#a'], ['reload']]) await act(f.handle, args)
  assert.equal(f.calls.filter((c) => c[0] === 'check').length, 4)
})

// ── 진짜 앱 한 번 ──
const accounts = JSON.parse(fs.readFileSync(path.join(repo, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts[0]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-'))
const sockDir = fs.mkdtempSync('/tmp/ldab-')
let app, sim, side, send, sweep, appLog = ''
const sideLog = []
const run = (tab, args, extra = {}) => send({ op: 'run', tab, args, ...extra })
const reasonOf = (r) => {
  const lo = r?.data?.receipt?.loggedOut ?? r?.receipt?.loggedOut
  return lo ?? null
}
// 사람 차례(M6-3)가 열리면 에이전트 동작이 거절되므로, 시험 도우미가 "그대로 넘기기"를 눌러 다음 걸음으로 간다
const free = (tab) => send({ op: 'human-done', tab, helper: true, passOn: true })
const openTab = async (url) => {
  const c = await send({ op: 'tab-create', url })
  assert.ok(c.ok, JSON.stringify(c))
  return c
}
// 사람 몫(시험 도우미): 흉내 사이트에 로그인해 앱 쿠키 통에 세션을 만든다
async function login(tab) {
  await run(tab, ['open', `${sim.login}/login?next=${encodeURIComponent(sim.app + '/list')}`])
  await free(tab) // 로그인 쪽을 열면 사람 차례가 열리므로(사람이 로그인하는 중), 도우미가 사람 몫을 하는 동안은 풀어 둔다
  await run(tab, ['fill', 'input[name=username]', accounts.username], { helper: true })
  await run(tab, ['fill', 'input[type=password]', accounts.password], { helper: true })
  const r = await run(tab, ['click', 'button[type=submit]'])
  assert.ok(r.ok, JSON.stringify(r))
  await run(tab, ['wait', '--url', `${sim.app}/list`])
}

before(async () => {
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send } = await import(repo + '/src/cli/mab.mjs'))
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  // 옛: 바탕 폴더 sweep → 새: 기록으로 찾은 이 앱의 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  sweep = () => engineRun({ home, sockDir }).sweep('ld')
  sim = await startSim()
  // 시험 서버: 맨 401, 0×0 iframe 안 로그인 쪽(다른 출처)
  side = http.createServer((req, res) => {
    sideLog.push(req.url)
    if (req.url === '/p401') { res.writeHead(401, { 'content-type': 'text/html' }); return res.end('<h1>401</h1>') }
    if (req.url === '/zero') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<h1>업무</h1><iframe src="${sim.login}/login" style="width:0;height:0;border:0"></iframe>`) }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end('<h1>보통 쪽</h1><a id="x" href="/b">b</a>')
  })
  await new Promise((r) => side.listen(0, '127.0.0.1', r))
  side.url = `http://127.0.0.1:${side.address().port}`
  app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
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

test('흉내 사이트 꼴 넷: 풀린 쪽을 열면 newPasswordField', async () => {
  const t = (await openTab('about:blank')).data.id
  for (const [mode, url] of [['redirect', '/list'], ['frame', '/frames'], ['same200', '/list']]) {
    sim.setExpireMode('redirect')
    await login(t)
    sim.setExpireMode(mode)
    sim.expireAll()
    const r = await run(t, ['open', sim.app + url])
    assert.equal(reasonOf(r), 'newPasswordField', `${mode}: ${JSON.stringify(r).slice(0, 200)}`)
    await free(t)
  }
  // alert 꼴: 열기 답엔 대화 상자, 풀기 답에 loggedOut
  sim.setExpireMode('redirect')
  await login(t)
  sim.setExpireMode('alert')
  sim.expireAll()
  const o = await run(t, ['open', sim.app + '/list'])
  let dlg = o?.data?.receipt?.dialog ?? o?.receipt?.dialog
  for (let i = 0; i < 30 && !dlg; i++) { await sleep(100); dlg = (await run(t, ['dialog', 'status']))?.data?.hasDialog }
  assert.ok(dlg, '대화 상자가 안 뜸')
  const d = await run(t, ['dialog', 'accept'])
  assert.equal(reasonOf(d), 'newPasswordField', JSON.stringify(d).slice(0, 200))
  await free(t)
  // 로그인 칸이 이미 보이는 쪽에서 한 동작(다시 읽기·채우기·새로고침)은 다시 알리지 않는다
  for (const args of [['reload'], ['fill', 'input[name=username]', 'x'], ['eval', '1+1']]) {
    const again = await run(t, args)
    assert.equal(reasonOf(again), null, `${args[0]}: 다시 알림`)
  }
  await send({ op: 'tab-close', tab: t })
})

test('기본 인증과 401: 까닭 basicAuth, 401', async () => {
  const t = (await openTab('about:blank')).data.id
  const b = await run(t, ['open', sim.app + '/basic/'])
  assert.equal(reasonOf(b), 'basicAuth', JSON.stringify(b).slice(0, 200))
  await free(t)
  const p = await run(t, ['open', side.url + '/p401'])
  assert.equal(reasonOf(p), '401', JSON.stringify(p).slice(0, 200))
  await send({ op: 'tab-close', tab: t })
})

test('탭 만들기: 처음 연 쪽이 곧바로 로그인 쪽이면 풀림, 숨은 칸·0×0 프레임·보통 쪽은 아님', async () => {
  const first = await openTab(`${sim.login}/login`)
  assert.equal(first.data.receipt?.loggedOut, 'newPasswordField')
  assert.ok((await send({ op: 'tab-list' })).data.tabs.find((x) => x.id === first.data.id)?.humanTurn, '처음 연 로그인 쪽은 사람 차례')
  await send({ op: 'tab-close', tab: first.data.id })
  const t = (await openTab('about:blank')).data.id
  sim.setExpireMode('redirect')
  await login(t)
  const hid = await run(t, ['open', sim.app + '/account/hidden'])
  assert.equal(reasonOf(hid), null, '숨은 칸 쪽에서 알림')
  const zero = await run(t, ['open', side.url + '/zero'])
  assert.equal(reasonOf(zero), null, '0×0 프레임 쪽에서 알림')
  const plain = await run(t, ['open', side.url + '/'])
  assert.equal(reasonOf(plain), null)
  // 비밀번호 칸이 원래 있는 업무 쪽: newPasswordField(D-12 감수)
  const pw = await run(t, ['open', sim.app + '/account/password'])
  assert.equal(reasonOf(pw), 'newPasswordField', JSON.stringify(pw).slice(0, 200))
  await send({ op: 'tab-close', tab: t })
})

test('풀림이 아닌 동작의 답은 0.6초 넘게 늦어지지 않는다', async () => {
  const t = (await openTab(side.url + '/')).data.id
  const time = async (args) => { const s = Date.now(); const r = await run(t, args); assert.ok(r.ok, JSON.stringify(r)); return Date.now() - s }
  const hover = []
  const click = []
  for (let i = 0; i < 3; i++) { hover.push(await time(['hover', '#x'])); click.push(await time(['click', '#x'])); await run(t, ['open', side.url + '/']) }
  const extra = Math.min(...click) - Math.min(...hover)
  console.log(`[logout-detect] hover ${hover.join('/')}ms, click ${click.join('/')}ms, 늘어난 ${extra}ms`)
  assert.ok(Math.max(...click) - Math.min(...hover) < 600 + 300, `click 답이 너무 늦음: ${click} vs ${hover}`) // 엔진 왕복 여유 300ms
  assert.ok(extra < 600, `늘어난 시간 ${extra}ms`)
  await send({ op: 'tab-close', tab: t })
})

test('앱 기록에는 까닭과 탭 id 만 있고 계정 글자는 없다', () => {
  assert.match(appLog, /로그인 풀림: newPasswordField \(탭 t\d+\)/)
  assert.ok(!appLog.includes(accounts.password))
  assert.ok(!appLog.includes('ws://'))
})
