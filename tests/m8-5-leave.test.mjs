// M8-5 (장면 S10): 나가기 전 확인(beforeunload)에 막힌 이동은 곧바로 leave_blocked 로 실패하고 지금 주소를 싣는다.
// (가·나) 가짜 탭·엔진: 막힘 신호가 있으면 그 코드, 신호 없는 ERR_ABORTED 는 지금 답 그대로, 지금 주소의 표는 가려짐. 합성 글자만.
// (다) 실제 앱(시험 모드, 임시 자리)과 흉내 사이트 /slow/leave 로 본다. 짧게, 끝나면 닫는다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49221/${'e'.repeat(64)}`
const TICKET = 'ticket=' + 'ab12'.repeat(8)
const ABORT = 'Navigation failed: net::ERR_ABORTED'

function fake({ blockOnRun }) {
  const st = { leave: 0, url: `http://127.0.0.1:9/leave?${TICKET}` }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    urlOf: () => st.url,
    isLoading: () => false,
    mainNavigatingOf: () => false,
    navStartCountOf: () => 1,
    stopLoading: () => false,
    leaveBlockCountOf: () => st.leave,
  }
  const engine = {
    run: async () => {
      if (blockOnRun) st.leave++
      return { success: false, data: null, error: ABORT }
    },
  }
  return createHandler({ tabs, engine, settleMs: 0 })
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })

test('(가) 막힘 신호가 있으면 open·reload·back·forward 가 leave_blocked + 지금 주소, 한 줄', async () => {
  for (const args of [['open', 'http://127.0.0.1:9/other'], ['reload'], ['back'], ['forward']]) {
    const h = fake({ blockOnRun: true })
    const t0 = Date.now()
    const r = await run(h, args)
    assert.ok(Date.now() - t0 < 1000)
    assert.equal(r.ok, false, JSON.stringify(r))
    assert.equal(r.code, 'leave_blocked', JSON.stringify(r))
    assert.ok(!r.error.includes('\n') && /나가기 전 확인/.test(r.error), r.error)
    assert.match(r.url, /127\.0\.0\.1:9\/leave/)
    assert.ok(!/ERR_ABORTED/.test(r.error))
  }
})

test('(가) 신호 없는 ERR_ABORTED 는 지금 답 그대로(leave_blocked 아님)', async () => {
  const r = await run(fake({ blockOnRun: false }), ['open', 'http://127.0.0.1:9/dl'])
  assert.equal(r.ok, false)
  assert.notEqual(r.code, 'leave_blocked')
  assert.match(r.error, /ERR_ABORTED/)
})

test('(나) 지금 주소의 합성 표 값이 답 어디에도 없다', async () => {
  const r = await run(fake({ blockOnRun: true }), ['open', 'http://127.0.0.1:9/other'])
  assert.equal(r.code, 'leave_blocked')
  const all = JSON.stringify(r)
  assert.ok(!all.includes('ab12ab12'), all)
  assert.match(r.url, /<표 가림>/)
})

// ---- (다) 실제 앱 ----
const root = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
test('(다) 실제 앱: 나가기 전 확인 쪽에서 open 다른 주소 → 1초 안 leave_blocked, get url 은 옛 주소, 다음 명령 정상', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm85a-'))
  const sockDir = fs.mkdtempSync('/tmp/m85s-')
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m85s-') && !sockDir.startsWith('/tmp/mab-ab-'))
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
  const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
  const sim = await startSim()
  const app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  try {
    for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
    assert.ok(log.includes('준비됨'), log.slice(-200))
    const c = await send({ op: 'tab-create', url: `${sim.app}/slow/leave` })
    const tab = c.data.id
    await sleep(300)
    const R = (args) => send({ op: 'run', tab, args })
    assert.equal((await R(['fill', '#f', '메모 합성'])).ok, true)
    assert.equal((await R(['click', '#arm'])).ok, true)
    const url0 = (await R(['get', 'url'])).data?.url
    const t0 = Date.now()
    const r = await R(['open', `${sim.app}/slow/fast`])
    const ms = Date.now() - t0
    console.log(`leave_blocked 걸린 ${ms}ms`, JSON.stringify(r))
    assert.equal(r.code, 'leave_blocked', JSON.stringify(r))
    assert.ok(ms < 1000, `${ms}ms`)
    assert.ok(r.url.includes('/slow/leave'))
    assert.equal((await R(['get', 'url'])).data?.url, url0)
    assert.equal((await R(['get', 'value', '#f'])).data?.value ?? (await R(['get', 'value', '#f'])).data?.result, '메모 합성')
    const click = await R(['click', '#arm'])
    assert.equal(click.ok, true, JSON.stringify(click))
    await send({ op: 'tab-close', tab })
  } finally {
    app.kill('SIGTERM')
    await sleep(2500)
    if (app.exitCode === null) app.kill('SIGKILL')
    await sim.close()
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
  }
})
