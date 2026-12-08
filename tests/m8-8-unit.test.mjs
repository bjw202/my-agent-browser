// M8-8 가짜 탭 단위 시험: 소수 --timeout 올림, find 로 바뀐 동작의 이동 한도, 엔진이 다른 오류로 먼저 돌아온 eval 끊기, 엔진 직전 사람 차례 다시 보기.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ceilTimeoutArgs, createHandler, evalLimitMs, navLimitMs, navVerb } from '../src/main/commands.mjs'
import { commandTimeout } from '../src/main/engine.mjs'

test('소수 --timeout 은 정수로 올린다(두 꼴 모두), 글자 인자는 건드리지 않는다', () => {
  assert.deepEqual(ceilTimeoutArgs(['eval', '1+1', '--timeout', '1500.5']), ['eval', '1+1', '--timeout', '1501'])
  assert.deepEqual(ceilTimeoutArgs(['wait', '--url', 'x', '--timeout=99.1']), ['wait', '--url', 'x', '--timeout=100'])
  assert.deepEqual(ceilTimeoutArgs(['fill', '#a', '12.5']), ['fill', '#a', '12.5'])
  assert.equal(evalLimitMs(['eval', '1', '--timeout', '1500.5']), 1501)
  assert.equal(commandTimeout(['x', '--timeout', '1500.5']), 6501)
})

test('find text 로 바뀐 click 도 --timeout 이 있으면 이동 한도를 탄다', () => {
  assert.equal(navVerb(['find', 'text', 'click', 'hover']), undefined) // 찾는 글 자리의 낱말(click)은 동작이 아니다
  assert.equal(navLimitMs(['find', 'text', 'Slow link', 'click', '--timeout', '1000']), 1000)
  assert.equal(navLimitMs(['find', 'text', 'Slow link', 'fill', 'x', '--timeout', '1000']), null)
  assert.equal(navLimitMs(['find', 'text', 'Slow link', 'click']), null)
})

const base = (extra) => {
  const calls = []
  const tabs = { get: (id) => (id === 't1' ? {} : null), endpointOf: () => 'ws://127.0.0.1:9/x', list: () => [], urlOf: () => 'http://127.0.0.1:9/p', ...extra }
  return { calls, handle: createHandler({ tabs, engine: { run: async (...a) => (calls.push(a[2]), { success: false, data: null, error: 'Resource temporarily unavailable' }), killDaemon: async () => true }, settleMs: 0 }) }
}

test('eval 이 엔진의 다른 오류로 먼저 끝나도 쪽 코드가 돌고 있으면 끊고 eval_timeout·late', async () => {
  let ended = 0
  const { handle } = base({ scriptRunningOf: async () => true, terminateScript: async () => (ended++, true) })
  const r = await handle({ op: 'run', tab: 't1', args: ['eval', 'while(true){}'] })
  assert.equal(r.code, 'eval_timeout', JSON.stringify(r))
  assert.equal(r.late, true)
  assert.equal(ended, 1)
})

test('eval 이 엔진 오류로 끝났고 쪽 코드가 돌고 있지 않으면 엔진 오류 그대로(끊지 않음)', async () => {
  let ended = 0
  const { handle } = base({ scriptRunningOf: async () => false, terminateScript: async () => (ended++, true) })
  const r = await handle({ op: 'run', tab: 't1', args: ['eval', 'throw 1'] })
  assert.notEqual(r.code, 'eval_timeout')
  assert.equal(ended, 0)
})

test('쪽 코드가 돌고 있는지 못 보면(null) 돌고 있다고 보고 끊는다', async () => {
  const { handle } = base({ scriptRunningOf: async () => null, terminateScript: async () => false })
  const r = await handle({ op: 'run', tab: 't1', args: ['eval', '1'] })
  assert.equal(r.code, 'eval_timeout')
})

test('요소를 기다리는 사이 사람 차례가 새로 생기면(handoff 포함) 엔진에 보내지 않는다', async () => {
  let turn = null
  let probes = 0
  const { handle, calls } = base({
    humanTurnOf: () => turn,
    elementProbe: async () => ((probes++ === 1 && (turn = { reason: 'handoff' })), { count: probes > 2 ? 1 : 0, quietMs: 0 }),
  })
  const r = await handle({ op: 'run', tab: 't1', args: ['click', '#late'] })
  assert.equal(r.code, 'human_turn', JSON.stringify(r))
  assert.equal(calls.length, 0)
})

test('mab js: nav_timeout 은 던지고 e.committed·e.stopped·e.url 을 싣되, 주소의 표(ticket) 값은 가려진 채다', async () => {
  const { makeApi, MabError } = await import('../src/cli/script.mjs')
  const TICKET = 'ticket=' + 'cd34'.repeat(8)
  const tabs = {
    get: (id) => (id === 't1' ? {} : null), endpointOf: () => 'ws://127.0.0.1:9/x', list: () => [{ id: 't1' }], urlOf: () => `http://127.0.0.1:9/p?${TICKET}`,
    isLoading: () => true, stopLoading: () => true,
  }
  const handle = createHandler({ tabs, engine: { run: () => new Promise(() => {}), killDaemon: async () => true }, settleMs: 0 })
  const api = makeApi({ send: handle })
  const e = await api.tab('t1').act('click', 'text=Slow link', '--timeout', '300').then(() => null, (x) => x)
  assert.ok(e instanceof MabError, String(e))
  assert.equal(e.code, 'nav_timeout')
  assert.equal(e.stopped, true)
  assert.equal(typeof e.committed, 'boolean')
  assert.ok(!(e.url + e.message).includes('cd34cd34'), `표 값이 새 나감: ${e.url} ${e.message}`)
  assert.match(e.url, /<표 가림>/)
})
