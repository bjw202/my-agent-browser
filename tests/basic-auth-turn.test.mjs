// M6-4: 기본 인증도 사람 차례. 앱을 시험 모드(조용함, 임시 MAB_HOME)로 한 번 띄워 흉내 사이트의 /basic/ 으로 묶어 본다.
// 시험 전용 가짜 계정(scripts/intranet-sim/accounts.json)만 쓴다. 비밀번호 글자는 이 파일에 적지 않고 계정 파일에서 읽는다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { HumanTurns, createHandler } from '../src/main/commands.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const accounts = JSON.parse(fs.readFileSync(path.join(repo, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts[0]
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-'))
const sockDir = fs.mkdtempSync('/tmp/baut-')
let app, sim, send, sweep, helper, appLog = ''
const seen = [] // 에이전트가 받은 모든 답(비밀번호 0회 검사용)

before(async () => {
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send } = await import(repo + '/src/cli/mab.mjs'))
  helper = await import(repo + '/scripts/helper.mjs')
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  // 옛: 바탕 폴더 sweep → 새: 기록으로 찾은 이 앱의 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  sweep = () => engineRun({ home, sockDir }).sweep('ba')
  sim = await startSim()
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
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})

const keep = (r) => (seen.push(r), r)
const arun = async (tab, args, extra = {}) => keep(await send({ op: 'run', tab, args, ...extra }))
const tabInfo = async (id) => keep(await send({ op: 'tab-list' })).data.tabs.find((t) => t.id === id)
async function until(fn, what, n = 60) {
  for (let i = 0; i < n; i++) {
    const v = await fn()
    if (v) return v
    await sleep(100)
  }
  assert.fail(what)
}
const openBasic = async () => keep(await send({ op: 'tab-create', url: `${sim.app}/basic/` }))

test('기본 인증 쪽을 연 탭: 영수증 loggedOut basicAuth, 사람 차례, 동작은 human_turn', async () => {
  const made = await openBasic()
  assert.equal(made.ok, true, JSON.stringify(made))
  const t = made.data.id
  assert.equal(made.data.receipt?.loggedOut, 'basicAuth', JSON.stringify(made.data))
  const info = await tabInfo(t)
  assert.ok(info.humanTurn, '사람 차례가 아님')
  assert.equal(info.humanTurn.auth?.origin, sim.app)
  assert.equal((await arun(t, ['click', 'body'])).code, 'human_turn')
  assert.equal((await arun(t, ['eval', '1+1'])).code, 'human_turn')
  await send({ op: 'tab-close', tab: t })
})

test('탭 줄 칸은 앱 화면에만 있고 에이전트에게는 칸도 값도 안 보인다', async () => {
  const t = (await openBasic()).data.id
  const html = fs.readFileSync(path.join(repo, 'src/main/tabbar.html'), 'utf8')
  assert.ok(html.includes('id="mab-basic-user"') && html.includes('id="mab-basic-pass"'), '탭 줄 화면에 칸이 있어야 함')
  // 도우미가 칸에 넣는다(칸이 앱 화면에 있어야 true). 넣기는 아직 누르지 않는다.
  await helper.helperFill(t, '#mab-basic-user', accounts.username)
  await helper.helperFill(t, '#mab-basic-pass', accounts.password)
  // 요구가 걸려 있는 동안 엔진은 그 탭에 붙지 못할 수 있다(답이 오류여도 됨). 어느 쪽이든 답에 칸도 값도 없어야 한다.
  const during = [await arun(t, ['snapshot']), await arun(t, ['get', 'count', '#mab-basic-user']), await arun(t, ['get', 'html', 'body']), await send({ op: 'tab-list' })]
  keep(during.at(-1))
  assert.equal((await arun(t, ['eval', "document.querySelector('#mab-basic-pass')?.value"])).code, 'human_turn')
  // 비운 채 취소한 뒤(401 쪽이 뜸) 읽으면 웹 쪽에는 칸이 없다
  await helper.basicAuth(t, { cancel: true })
  const after = await until(async () => {
    const r = await arun(t, ['get', 'count', '#mab-basic-user'])
    return r.ok ? r : null
  }, '취소 뒤 읽기가 안 됨', 100)
  const reads = [...during, after, await arun(t, ['get', 'count', '#mab-basic-pass']), await arun(t, ['get', 'count', 'input']), await arun(t, ['snapshot']), await arun(t, ['get', 'html', 'body'])]
  assert.equal(after.data?.count ?? after.count, 0)
  assert.equal(reads.at(-3).data?.count ?? reads.at(-3).count, 0)
  assert.equal(reads.at(-4).data?.count ?? reads.at(-4).count, 0)
  const bytes = JSON.stringify(reads)
  assert.ok(!/id=.{0,3}mab-basic|autocomplete|placeholder/.test(bytes), '에이전트 쪽에 탭 줄 칸이 보임') // 선택자를 되풀이한 답(get count)은 칸이 아니다
  assert.ok(!bytes.includes(accounts.password), '에이전트 쪽에 비밀번호')
  await send({ op: 'tab-close', tab: t })
})

// 크로미움은 한 번 맞은 인증을 이 세션에서 기억하므로, 맞게 넣는 시험은 맨 뒤에 둔다
test('사람이 취소하면 그 쪽은 401 로 끝나고 사람 차례는 남는다', async () => {
  const t = (await openBasic()).data.id
  await helper.basicAuth(t, { cancel: true })
  await until(async () => !(await tabInfo(t)).humanTurn?.auth, '취소 뒤에도 칸이 남음')
  assert.ok((await tabInfo(t)).humanTurn, '사람 차례가 사라짐')
  const text = await until(async () => {
    const r = await arun(t, ['get', 'text', 'body'])
    return JSON.stringify(r).includes('인증이 필요합니다') ? r : null
  }, '401 쪽이 아님')
  assert.ok(text)
  assert.equal((await arun(t, ['click', 'body'])).code, 'human_turn')
  await send({ op: 'tab-close', tab: t })
})

test('틀리면 다시 칸 → 맞게 넣고 다 했음 → wait-human 이 풀리고 제목이 인증 뒤 쪽', async () => {
  const t = (await openBasic()).data.id
  const waiting = send({ op: 'wait-human', tab: t, timeoutMs: 25000 }, { timeoutMs: 30000 })
  // 틀린 글자(계정 비밀번호 뒤에 한 글자 더)
  await helper.basicAuth(t, { username: accounts.username, password: accounts.password + 'x' })
  const again = await until(async () => (await tabInfo(t)).humanTurn?.auth, '틀린 뒤 칸이 다시 안 뜸')
  assert.equal(again.origin, sim.app)
  // 칸이 남아 있는 동안 다 했음은 풀지 않는다
  assert.equal((await send({ op: 'human-done', tab: t, helper: true })).data.released, false)
  assert.ok((await tabInfo(t)).humanTurn)
  await helper.basicAuth(t, { username: accounts.username, password: accounts.password })
  await until(async () => !(await tabInfo(t)).humanTurn?.auth, '넣은 뒤에도 칸이 남음')
  assert.equal((await tabInfo(t)).humanTurn?.auth, undefined)
  const rel = await until(async () => (await helper.done(t)).released, '다 했음이 풀리지 않음', 60)
  assert.ok(rel)
  const w = keep(await waiting)
  assert.equal(w.ok, true, JSON.stringify(w))
  assert.equal(w.data.waited, true)
  const title = await arun(t, ['get', 'title'])
  assert.equal(title.data?.title ?? title.title, '기본 인증 쪽')
  assert.ok(JSON.stringify(await arun(t, ['get', 'text', 'body'])).includes('인증됨'))
  // D-18(M7-8, 조정자 허락 2026-12-08): 풀린 뒤 동작은 되지만, 로그인한 탭이라 eval 은 닫힐 때까지 엔진 전 strict_tab
  assert.equal((await arun(t, ['click', 'body'])).ok, true, '풀린 뒤에는 동작이 된다')
  const ev = await arun(t, ['eval', 'document.title="m78-ran";1'])
  assert.equal(ev.code, 'strict_tab', JSON.stringify(ev).slice(0, 200))
  const title2 = await arun(t, ['get', 'title'])
  assert.equal(title2.data?.title ?? title2.title, '기본 인증 쪽', 'eval 이 엔진에 닿아 실행됨')
  await send({ op: 'tab-close', tab: t })
})

test('칸이 떠 있는 채 탭을 닫아도 앱이 멀쩡하다', async () => {
  const t = (await openBasic()).data.id
  assert.equal((await send({ op: 'tab-close', tab: t })).ok, true)
  assert.equal((await send({ op: 'tab-list' })).data.tabs.find((x) => x.id === t), undefined)
})

test('앱 기록과 에이전트가 받은 모든 답에 비밀번호·다리 주소가 없다', () => {
  assert.match(appLog, /기본 인증 요구 \(탭 t\d+\)/)
  assert.match(appLog, /사람 차례: basicAuth \(탭 t\d+\)/)
  assert.ok(!appLog.includes(accounts.password))
  assert.ok(!appLog.includes('ws://'))
  const bytes = JSON.stringify(seen)
  assert.equal(bytes.split(accounts.password).length - 1, 0)
  assert.ok(!bytes.includes('ws://'))
})

// ── 앱 없이: 시험 모드가 아니면 도우미 길은 거절 ──
test('시험 모드가 아니면 도우미의 기본 인증 칸 채우기·넣기는 거절된다', async () => {
  let reached = 0
  const human = new HumanTurns({ count: async () => 0, urlOf: () => 'u' })
  const tabs = {
    get: () => ({}), endpointOf: () => 'ws://x', list: () => [], dialogOf: () => null, urlOf: () => 'u', takeReceipt: () => ({}),
    passwordInfo: async () => ({ count: 0, values: [], focused: false }), humanTurnOf: (id) => human.turnOf(id),
    helperFill: async () => (reached++, true),
  }
  const handle = createHandler({ tabs, engine: { run: async () => ({ success: true, data: {} }) }, settleMs: 0, testMode: false })
  for (const sel of ['#mab-basic-user', '#mab-basic-pass', '#mab-basic-submit', '#mab-basic-cancel']) {
    const r = await handle({ op: 'run', tab: 't1', args: ['fill', sel, 'x'], helper: true })
    assert.equal(r.ok, false, sel)
    assert.equal(r.code, 'secret_input', sel)
  }
  assert.equal(reached, 0)
  // 도우미 함수도 HelperRefused 로 알린다
  const { basicAuth, HelperRefused } = await import(repo + '/scripts/helper.mjs')
  await assert.rejects(basicAuth('t1', { username: 'a', password: 'b' }, { sendFn: (req) => handle(req) }), HelperRefused)
})
