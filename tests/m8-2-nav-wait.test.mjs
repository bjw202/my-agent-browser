// M8-2 (G21, 장면 S10): 주 문서가 이동 중인 탭에 온 명령은 한도까지 기다리다 `navigating` 한 줄로 돌아온다(엔진에 안 보냄).
// 앱 없이 가짜 탭·가짜 엔진으로 본다. 합성 글자만 쓴다. 기본 한도 5초는 --timeout 으로 줄여 시험을 짧게 한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { NAV_WAIT_DEFAULT_MS, createHandler, navWaitMs } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49221/${'d'.repeat(64)}`
const TICKET = 'ticket=' + 'cd34'.repeat(8)

// main: 주 문서 이동 중, loading: 부속 적재 포함 적재 중
function fake({ main = true, over = {}, url } = {}) {
  const st = { url: url ?? `http://127.0.0.1:9/slow?${TICKET}`, main, engineCalls: [] }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    urlOf: () => st.url,
    isLoading: () => st.main,
    mainNavigatingOf: () => st.main,
    navStartCountOf: () => 1,
    stopLoading: () => false,
    ...over,
  }
  const engine = {
    run: (id, ep, args) => {
      st.engineCalls.push(args)
      return Promise.resolve({ success: true, data: { title: 'T' } })
    },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), st }
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })

test('한도 계산: --timeout 이 없으면 5초, 있으면 그 값(30초까지)', () => {
  assert.equal(NAV_WAIT_DEFAULT_MS, 5000)
  assert.equal(navWaitMs(['get', 'title']), 5000)
  assert.equal(navWaitMs(['click', '#a', '--timeout', '800']), 800)
  assert.equal(navWaitMs(['click', '#a', '--timeout', '999999']), 30000)
})

test('이동 중 탭에 click·fill(--timeout 600): 한도 + 0.5초 안에 navigating 한 줄, 엔진 호출 0, 주소의 표는 가려짐', async () => {
  for (const args of [['click', '#a', '--timeout', '600'], ['fill', '#a', 'x', '--timeout', '600']]) {
    const { handle, st } = fake()
    const t0 = Date.now()
    const r = await run(handle, args)
    const ms = Date.now() - t0
    assert.ok(ms >= 550 && ms <= 1100, `${args[0]} ${ms}ms`)
    assert.equal(r.ok, false)
    assert.equal(r.code, 'navigating')
    assert.equal(st.engineCalls.length, 0)
    assert.ok(!r.error.includes('\n'), '한 줄')
    assert.match(r.error, /이동 중/)
    assert.match(r.error, /wait --load/)
    assert.match(r.error, /reload/)
    assert.match(r.url, /127\.0\.0\.1:9\/slow/)
    const all = JSON.stringify(r)
    assert.ok(!all.includes('cd34cd34'), `표 값이 답에 있음: ${all}`)
    assert.match(r.url, /<표 가림>/)
  }
})

test('한도 안에 이동이 끝나면 같은 명령이 엔진으로 가 성공한다', async () => {
  const { handle, st } = fake()
  setTimeout(() => (st.main = false), 300)
  const t0 = Date.now()
  const r = await run(handle, ['click', '#a', '--timeout', '3000'])
  const ms = Date.now() - t0
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(st.engineCalls.length, 1)
  assert.ok(ms >= 250 && ms < 1000, `${ms}ms`)
})

test('get title(--timeout 못 줌)은 기본 한도 5초: 5.5초 안에 navigating 한 줄', async () => {
  const { handle, st } = fake()
  const t0 = Date.now()
  const r = await run(handle, ['get', 'title'])
  const ms = Date.now() - t0
  assert.equal(r.code, 'navigating')
  assert.ok(!r.error.includes('\n'))
  assert.ok(ms >= 4950 && ms <= 5500, `${ms}ms`)
  assert.equal(st.engineCalls.length, 0)
})

test('엔진 전 거절이 먼저: 사람 차례·대화 상자·로그인한 탭은 이동 중이어도 기다리지 않고 제 거절', async () => {
  const cases = [
    ['human_turn', { humanTurnOf: () => ({ reason: 'loggedOut' }) }, ['click', '#a', '--timeout', '2000']],
    ['dialog_open', { dialogOf: () => ({ type: 'alert', message: 'm' }) }, ['click', '#a', '--timeout', '2000']],
    ['strict_tab', { strictOf: () => true }, ['eval', '1+1', '--timeout', '2000']],
  ]
  for (const [code, over, args] of cases) {
    const { handle, st } = fake({ over })
    const t0 = Date.now()
    const r = await run(handle, args)
    assert.equal(r.code, code)
    assert.ok(Date.now() - t0 < 500, `${code}: 기다리지 않음`)
    assert.equal(st.engineCalls.length, 0)
  }
})

test('open·reload·back·forward·wait 는 이 한도에 걸리지 않고 엔진으로 간다', async () => {
  for (const args of [['open', 'http://127.0.0.1:9/b'], ['reload'], ['back'], ['forward'], ['wait', '--load', 'load']]) {
    const { handle, st } = fake()
    const t0 = Date.now()
    const r = await run(handle, [...args, '--timeout', '600'])
    assert.equal(r.code, undefined, `${args[0]}: ${JSON.stringify(r)}`)
    assert.equal(r.ok, true, args[0])
    assert.equal(st.engineCalls.length, 1, args[0])
    assert.ok(Date.now() - t0 < 400, `${args[0]} 기다리지 않음`)
  }
})

test('부속 적재만 남은 탭(주 문서는 끝남)은 이동 중이 아니다', async () => {
  const { handle, st } = fake({ main: false, over: { isLoading: () => true } })
  const t0 = Date.now()
  const r = await run(handle, ['click', '#a', '--timeout', '2000'])
  assert.equal(r.ok, true)
  assert.equal(st.engineCalls.length, 1)
  assert.ok(Date.now() - t0 < 400)
})

test('앞 이동 명령이 엔진에서 돌고 있으면(탭은 아직 이동을 시작 전) 그 사이의 읽기는 기다렸다 navigating, 새 open 은 앞 것을 끊고 곧바로 간다', async () => {
  const st = { calls: [], kills: 0, stops: 0 }
  const tabs = { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], urlOf: () => 'http://127.0.0.1:9/a', isLoading: () => false, mainNavigatingOf: () => false, navStartCountOf: () => 0, stopLoading: () => (st.stops++, true) }
  let release
  const engine = {
    run: (id, ep, args) => {
      st.calls.push(args[0])
      if (args[0] === 'open' && st.calls.filter((c) => c === 'open').length === 1) return new Promise((res) => (release = () => res({ success: false, error: 'killed' })))
      return Promise.resolve({ success: true, data: {} })
    },
    killDaemon: async () => (st.kills++, release?.()),
  }
  const h = createHandler({ tabs, engine, settleMs: 0 })
  const first = run(h, ['open', 'http://127.0.0.1:9/slow', '--timeout', '8000'])
  await new Promise((r) => setTimeout(r, 100))
  const t0 = Date.now()
  const g = await run(h, ['click', '#a', '--timeout', '300'])
  assert.equal(g.code, 'navigating')
  assert.ok(Date.now() - t0 < 800)
  assert.deepEqual(st.calls, ['open'], '읽기는 엔진에 안 감')
  const o = await run(h, ['open', 'http://127.0.0.1:9/b'])
  assert.equal(o.ok, true, JSON.stringify(o))
  assert.equal(st.kills, 1)
  assert.equal(st.stops, 1)
  const f = await first
  assert.equal(f.ok, false)
  assert.match(f.error, /대신/)
})

test('이동이 끝나 새 문서가 로그인한 탭이 되었으면 기다린 명령은 엔진에 보내지 않는다', async () => {
  let gen = 1
  const { handle, st } = fake({ over: { docGenOf: () => gen, passwordInfo: async () => ({ count: gen > 1 ? 1 : 0, values: [], frames: [] }) } })
  setTimeout(() => ((gen = 2), (st.main = false)), 200)
  const r = await run(handle, ['eval', '1+1', '--timeout', '3000'])
  assert.equal(r.ok, false, JSON.stringify(r))
  assert.ok(['strict_tab', 'doc_changed', 'secret_script'].includes(r.code), JSON.stringify(r))
  assert.equal(st.engineCalls.filter((a) => a[0] === 'eval').length, 0)
})
