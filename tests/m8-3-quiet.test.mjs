// M8-3 (G16, 장면 S10): 없는 요소를 찾는 명령은 쪽이 조용하면 기본 시간(25초)보다 일찍 끊긴다(엔진에 보내지 않고 not_found_quiet).
// 가짜 탭·가짜 엔진으로 길을 본다(합성 글자만). 실제 앱과 흉내 사이트는 tests/m8-3-app.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler, quietTarget, QUIET_MS } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49231/${'e'.repeat(64)}`
const TICKET = 'ticket=' + 'ab12'.repeat(8)

// 가짜 탭: elementProbe 는 시험이 정한 count·busy 를 돌려주고, 조용함은 "관찰 시작부터 지난 시간(바쁘면 0)" 으로 흉내 낸다.
function fake({ count = () => 0, busy = () => false, over = {}, url, calls = [] } = {}) {
  const st = { engineCalls: [], probes: calls, t0: 0 }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    urlOf: () => url ?? `http://127.0.0.1:9/p?${TICKET}`,
    elementProbe: async (id, sel, { begin } = {}) => {
      if (begin) st.t0 = Date.now()
      st.probes.push(sel)
      return { count: count(Date.now() - st.t0, sel), quietMs: busy(Date.now() - st.t0) ? 0 : Date.now() - st.t0 }
    },
    ...over,
  }
  const engine = {
    run: (id, ep, args) => {
      st.engineCalls.push(args)
      return Promise.resolve({ success: true, data: { clicked: true } })
    },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0, ...(over.__opts ?? {}) }), st }
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })

test('대상 판정: 요소를 찾는 명령만, --timeout·--frame·@ref·옵션 자리는 제외', () => {
  const q = (args) => quietTarget(args, args)
  for (const a of [['click', '#a'], ['dblclick', '#a'], ['hover', '#a'], ['focus', '#a'], ['check', '#a'], ['uncheck', '#a'], ['fill', '#a', 'x'], ['type', '#a', 'x'], ['select', '#a', 'v'], ['scrollintoview', '#a'], ['get', 'text', '#a'], ['get', 'value', '#a'], ['get', 'attr', '#a', 'href'], ['get', 'html', '#a'], ['get', 'box', '#a']]) assert.equal(q(a), '#a', a.join(' '))
  for (const a of [['click', '#a', '--timeout', '500'], ['click', '@e1'], ['wait', '#a'], ['get', 'count', '#a'], ['get', 'title'], ['get', 'text'], ['snapshot'], ['open', 'http://x/'], ['find', 'text', 'a', 'click'], ['click', '--foo'], ['click', '#a', '--frame', 'x']]) assert.equal(q(a), null, a.join(' '))
})

test('(가) 조용한 쪽 없는 요소: 3초 안에 not_found_quiet 한 줄, 엔진 호출 0 (기본 값 그대로)', async () => {
  assert.equal(QUIET_MS, 2000)
  for (const args of [['click', '#nope'], ['get', 'text', '#nope'], ['fill', '#nope', 'x']]) {
    const { handle, st } = fake()
    const t0 = Date.now()
    const r = await run(handle, args)
    const ms = Date.now() - t0
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'not_found_quiet')
    assert.ok(ms >= 1900 && ms <= 3000, `${args[0]} ${ms}ms`)
    assert.equal(st.engineCalls.length, 0, '엔진에 안 감')
    assert.ok(!r.error.includes('\n'), '한 줄')
    assert.match(r.error, /#nope/)
    assert.match(r.error, /조용했습니다/)
    assert.match(r.error, /snapshot/)
  }
})

test('(나) 늦게(0.6초 뒤) 생기는 요소: 기다렸다 엔진으로 가 성공', async () => {
  const { handle, st } = fake({ count: (ms) => (ms >= 600 ? 1 : 0) })
  const t0 = Date.now()
  const r = await run(handle, ['click', '#late'])
  const ms = Date.now() - t0
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(st.engineCalls.length, 1)
  assert.ok(ms >= 550 && ms < 1500, `${ms}ms`)
})

test('요소가 이미 있으면 곧바로 엔진으로(한 번만 확인)', async () => {
  const { handle, st } = fake({ count: () => 2 })
  const t0 = Date.now()
  const r = await run(handle, ['click', '#a'])
  assert.equal(r.ok, true)
  assert.equal(st.engineCalls.length, 1)
  assert.equal(st.probes.length, 1)
  assert.ok(Date.now() - t0 < 300)
})

test('(다) 바쁜 쪽(요청이 오가거나 화면이 바뀜)은 없는 요소여도 일찍 끊지 않는다', async () => {
  const { handle, st } = fake({ busy: () => true, over: { __opts: { quietMs: 300 } } })
  const p = run(handle, ['click', '#nope'])
  const early = await Promise.race([p.then(() => 'done'), new Promise((r) => setTimeout(() => r('waiting'), 1500))])
  assert.equal(early, 'waiting', '1.5초 뒤에도 끊지 않음(조용함 한도는 0.3초로 줄여 둠)')
  assert.equal(st.engineCalls.length, 0)
  // 쪽이 조용해지면 그때부터 한도 뒤 끊긴다
  const { handle: h2 } = fake({ busy: (ms) => ms < 800, over: { __opts: { quietMs: 300 } } })
  const t0 = Date.now()
  const r = await run(h2, ['click', '#nope'])
  assert.equal(r.code, 'not_found_quiet')
  assert.ok(Date.now() - t0 >= 790, `바쁜 동안은 안 끊김 ${Date.now() - t0}ms`)
})

test('(라) --timeout 을 준 명령·wait <선택자>·@ref·find·count 는 앱이 확인하지 않고 그대로 엔진으로', async () => {
  for (const args of [['click', '#nope', '--timeout', '800'], ['wait', '#nope'], ['wait', '#nope', '--timeout', '800'], ['click', '@e3'], ['get', 'count', '#nope'], ['find', 'text', 'x', 'click']]) {
    const { handle, st } = fake({ over: { __opts: { quietMs: 100 } } })
    const t0 = Date.now()
    const r = await run(handle, args)
    assert.equal(r.ok, true, `${args.join(' ')}: ${JSON.stringify(r)}`)
    assert.equal(st.engineCalls.length, 1, args.join(' '))
    assert.equal(st.probes.length, 0, `${args.join(' ')}: 확인 안 함`)
    assert.ok(Date.now() - t0 < 400)
  }
})

test('CSS 선택자가 아니라 판단 못 하는 것(count null)·못 읽은 탭(null)은 엔진에 맡긴다', async () => {
  for (const probe of [() => ({ count: null, quietMs: 99999 }), () => null]) {
    const { handle, st } = fake({ over: { elementProbe: async () => probe() } })
    const r = await run(handle, ['click', 'role=button'])
    assert.equal(r.ok, true)
    assert.equal(st.engineCalls.length, 1)
  }
})

test('frame 으로 들어간 탭은 frame main 까지 엔진에 맡긴다', async () => {
  const { handle, st } = fake({ over: { __opts: { quietMs: 100 } } })
  assert.equal((await run(handle, ['frame', '#f'])).ok, true)
  assert.equal((await run(handle, ['click', '#nope'])).ok, true, '프레임 안에서는 엔진이 찾는다')
  assert.equal(st.probes.length, 0)
  assert.equal((await run(handle, ['frame', 'main'])).ok, true)
  assert.equal((await run(handle, ['click', '#nope'])).code, 'not_found_quiet')
})

test('(마) 선택자에 든 합성 표·다리 토큰은 답에서 가려진다', async () => {
  const sel = `a[href="/sso?${TICKET}"]`
  const { handle } = fake({ over: { __opts: { quietMs: 100 } } })
  const r = await run(handle, ['click', sel])
  assert.equal(r.code, 'not_found_quiet')
  const all = JSON.stringify(r)
  assert.ok(!all.includes('ab12ab12'), `표 값이 답에 있음: ${all}`)
  assert.match(r.error, /<표 가림>/)
  const tok = 'e'.repeat(64)
  const r2 = await run(fake({ over: { __opts: { quietMs: 100 } } }).handle, ['click', `#x${tok}`])
  assert.ok(!JSON.stringify(r2).includes(tok), '다리 토큰이 답에 있음')
})

test('(바) 엔진 전 거절이 먼저: 사람 차례·대화 상자·로그인한 탭은 확인(기다림) 없이 제 거절', async () => {
  const cases = [
    ['human_turn', { humanTurnOf: () => ({ reason: 'loggedOut' }) }, ['click', '#nope']],
    ['dialog_open', { dialogOf: () => ({ type: 'alert', message: 'm' }) }, ['click', '#nope']],
    ['strict_tab', { strictOf: () => true }, ['eval', '1+1']],
    ['secret_input', { passwordInfo: async () => ({ count: 1, values: [], frames: [], focused: true }) }, ['press', 'a']],
  ]
  for (const [code, over, args] of cases) {
    const { handle, st } = fake({ over })
    const t0 = Date.now()
    const r = await run(handle, args)
    assert.equal(r.code, code, JSON.stringify(r))
    assert.ok(Date.now() - t0 < 500, `${code}: 기다리지 않음`)
    assert.equal(st.engineCalls.length, 0)
    assert.equal(st.probes.length, 0, `${code}: 확인 전에 거절`)
  }
})

test('로그인한 탭(strict)에서도 없는 요소는 같은 한 줄로 끊고, 답에 쪽 내용이 없다', async () => {
  const { handle, st } = fake({ over: { strictOf: () => true, __opts: { quietMs: 100 } } })
  const r = await run(handle, ['get', 'text', '#nope'])
  assert.equal(r.code, 'not_found_quiet')
  assert.equal(st.engineCalls.length, 0)
  assert.deepEqual(Object.keys(r).sort(), ['code', 'error', 'ok', 'tab'])
})

test('기다리는 사이 새 문서가 되고 보이는 비밀번호 칸이 생겼으면 doc_changed 로 보내지 않는다', async () => {
  let gen = 1
  const { handle, st } = fake({ over: { docGenOf: () => gen, passwordInfo: async () => ({ count: gen > 1 ? 1 : 0, values: [], frames: [], focused: false }), __opts: { quietMs: 5000 } } })
  setTimeout(() => gen++, 300)
  const r = await run(handle, ['click', '#nope'])
  assert.equal(r.code, 'doc_changed')
  assert.equal(st.engineCalls.length, 0)
})

test('기다리는 사이 세대만 오르고 바뀐 것이 없으면 계속 기다려 not_found_quiet', async () => {
  let gen = 1
  const { handle, st } = fake({ over: { docGenOf: () => gen, passwordInfo: async () => ({ count: 0, values: [], frames: [], focused: false }), __opts: { quietMs: 1000 } } })
  setTimeout(() => gen++, 300)
  const r = await run(handle, ['click', '#nope'])
  assert.equal(r.code, 'not_found_quiet', JSON.stringify(r))
  assert.equal(st.engineCalls.length, 0)
})
