// M8-1 (D-14 A): 이동 명령이 한도를 넘기면 앱이 이동을 멈추고 실패 답(nav_timeout)에 committed·stopped·지금 주소를 싣는다.
// 앱 없이 가짜 탭·가짜 엔진(끝나지 않는 open)으로 본다. 지금 주소는 응답 관문(가림)을 거치고, 사람 차례·대화 상자·로그인한 탭 거절은 멈춤보다 먼저다.
// 비밀 글자는 모두 이 파일 안의 합성 글자.
import assert from 'node:assert/strict'
import test from 'node:test'
import { NAV_DEFAULT_LIMIT_MS, createHandler, navLimitMs } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49221/${'c'.repeat(64)}`
const TICKET = 'ticket=' + 'ab12'.repeat(8)

// loading: 적재 중인가. commit: 멈추기 전에 새 문서가 확정되는가(주소가 새 쪽으로 바뀌고 commitCount 가 오른다)
function fake({ loading = true, commitBeforeStop = false, over = {} } = {}) {
  const st = { url: 'http://127.0.0.1:9/fast', loading, commits: 0, stops: 0, engineCalls: [] }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    urlOf: () => st.url,
    isLoading: () => st.loading,
    commitCountOf: () => st.commits,
    stopLoading: () => {
      st.stops++
      const was = st.loading
      st.loading = false
      return was
    },
    ...over,
  }
  const engine = {
    run: (id, ep, args) => {
      st.engineCalls.push(args)
      if (args[0] === 'open') {
        if (commitBeforeStop) setTimeout(() => ((st.url = `http://127.0.0.1:9/slow-body?${TICKET}`), st.commits++), 20)
        return new Promise(() => {}) // 끝나지 않는다(멈춘 이동을 흉내)
      }
      return Promise.resolve({ success: true, data: { title: 'T' } })
    },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), st }
}

test('한도 계산: open 은 기본 30초, --timeout 이 있으면 그 값, 읽기 명령은 한도 없음', () => {
  assert.equal(NAV_DEFAULT_LIMIT_MS, 30_000)
  assert.equal(navLimitMs(['open', 'http://x']), 30_000)
  assert.equal(navLimitMs(['open', 'http://x', '--timeout', '1000']), 1000)
  assert.equal(navLimitMs(['reload']), 30_000)
  assert.equal(navLimitMs(['click', '#a']), null)
  assert.equal(navLimitMs(['click', '#a', '--timeout', '800']), 800)
  assert.equal(navLimitMs(['get', 'title']), null)
  assert.equal(navLimitMs(['wait', '#a', '--timeout', '800']), null)
})

test('머리 늦음: 한도 1초 + 0.5초 안에 실패 답, committed:false stopped:true, 앞 쪽 주소', async () => {
  const { handle, st } = fake()
  const t0 = Date.now()
  const r = await handle({ op: 'run', tab: 't1', args: ['open', 'http://127.0.0.1:9/slow-head', '--timeout', '1000'] })
  const ms = Date.now() - t0
  assert.ok(ms >= 950 && ms <= 1500, `${ms}ms`)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'nav_timeout')
  assert.equal(r.committed, false)
  assert.equal(r.stopped, true)
  assert.equal(r.url, 'http://127.0.0.1:9/fast')
  assert.equal(st.stops, 1)
  // 답 한 줄만 봐도 다음 수를 안다(mab 는 오류 첫 줄만 찍는다)
  const first = r.error.split('\n')[0]
  assert.match(first, /committed:false/)
  assert.match(first, /stopped:true/)
  assert.ok(first.includes('http://127.0.0.1:9/fast'))
  // 곧바로 다음 명령은 막히지 않는다
  const g = await handle({ op: 'run', tab: 't1', args: ['get', 'title'] })
  assert.equal(g.ok, true)
})

test('본문 늦음: 새 문서가 이미 섰으면 committed:true, 지금 주소는 새 쪽, 표(ticket)는 관문에서 가려진다', async () => {
  const { handle } = fake({ commitBeforeStop: true })
  const r = await handle({ op: 'run', tab: 't1', args: ['open', 'http://127.0.0.1:9/slow-body', '--timeout', '1000'] })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'nav_timeout')
  assert.equal(r.committed, true)
  assert.equal(r.stopped, true)
  const all = JSON.stringify(r)
  assert.ok(!all.includes('ab12ab12'), `표 값이 답에 있음: ${all}`)
  assert.match(r.url, /slow-body/)
  assert.match(r.url, /<표 가림>/)
})

test('한도 안에 끝나면 멈추지 않는다', async () => {
  const { handle, st } = fake({ over: {} })
  // 곧바로 끝나는 엔진
  const h = createHandler({ tabs: { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], urlOf: () => st.url, isLoading: () => false, stopLoading: () => (st.stops++, true) }, engine: { run: async () => ({ success: true, data: { ok: 1 } }) }, settleMs: 0 })
  const r = await h({ op: 'run', tab: 't1', args: ['open', 'http://127.0.0.1:9/fast', '--timeout', '300'] })
  assert.equal(r.ok, true)
  assert.equal(st.stops, 0)
  void handle
})

test('적재 중이 아닌데 느린 click 은 끊지 않고 엔진 답을 기다린다', async () => {
  const { st } = fake({ loading: false })
  let finish
  const h = createHandler({
    tabs: { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], urlOf: () => st.url, isLoading: () => false, stopLoading: () => (st.stops++, false) },
    engine: { run: () => new Promise((res) => (finish = () => res({ success: true, data: { clicked: true } }))) },
    settleMs: 0,
  })
  const p = h({ op: 'run', tab: 't1', args: ['click', '#a', '--timeout', '200'] })
  await new Promise((r) => setTimeout(r, 450))
  finish()
  const r = await p
  assert.equal(r.ok, true)
  assert.equal(st.stops, 0)
})

test('거절이 멈춤보다 먼저: 사람 차례·대화 상자·로그인한 탭은 엔진 전 거절, 이동을 멈추지 않는다', async () => {
  const cases = [
    ['human_turn', { humanTurnOf: () => ({ reason: 'loggedOut' }) }, ['open', 'http://127.0.0.1:9/slow-head', '--timeout', '300']],
    ['dialog_open', { dialogOf: () => ({ type: 'alert', message: 'm' }) }, ['open', 'http://127.0.0.1:9/slow-head', '--timeout', '300']],
    ['strict_tab', { strictOf: () => true }, ['eval', '1+1', '--timeout', '300']],
  ]
  for (const [code, over, args] of cases) {
    const { handle, st } = fake({ over })
    const r = await handle({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, false, code)
    assert.equal(r.code, code)
    assert.equal(st.engineCalls.length, 0, `${code}: 엔진 호출 0`)
    assert.equal(st.stops, 0, `${code}: 멈춤 호출 0`)
    assert.equal(r.committed, undefined)
  }
})
