// M8-4-fix: `--timeout=ms` 꼴도 같은 옵션이고, 쪽 코드 명령의 엔진 상한은 앱 한도보다 늘 길다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler, engineArgsOf, evalLimitMs, engineCapMs } from '../src/main/commands.mjs'

test('eval --timeout=500 은 --timeout 500 과 같다(엔진에 코드 글자로 안 넘어감)', () => {
  assert.deepEqual(engineArgsOf(['eval', '1+1', '--timeout=500']), ['eval', '1+1'])
  assert.deepEqual(engineArgsOf(['eval', '1+1', '--timeout', '500']), ['eval', '1+1'])
  assert.equal(evalLimitMs(['eval', '1+1', '--timeout=500']), 500)
  assert.equal(evalLimitMs(['eval', '1+1', '--timeout=999999']), 60_000)
})

test('엔진 상한은 모든 쪽 코드 명령에서 앱 한도보다 길다(wait --fn 기본 포함), 다른 명령은 엔진 기본', () => {
  for (const a of [['eval', 'x'], ['eval', 'x', '--timeout', '45000'], ['wait', '--fn', 'x'], ['wait', '--fn', 'x', '--timeout', '20000'], ['wait', '--fn', 'x', '--timeout', '60000']]) {
    assert.ok(engineCapMs(a) > evalLimitMs(a), JSON.stringify(a))
    assert.ok(engineCapMs(a) <= 65_000)
  }
  assert.equal(engineCapMs(['click', '@e1']), undefined)
})

test('eval --timeout=500 이 엔진 인자·상한 모두 올바르게 나간다', async () => {
  const seen = []
  const ep = `ws://127.0.0.1:49241/${'e'.repeat(64)}`
  const tabs = {
    get: () => ({}), endpointOf: () => ep, list: () => [], urlOf: () => 'http://127.0.0.1:9/a', dialogOf: () => null,
    passwordInfo: async () => ({ count: 0, values: [], frames: [[]], focused: false }),
    terminateScript: async () => true,
  }
  const engine = { run: async (_i, _e, args, o) => (seen.push({ args, o }), { success: true, data: { result: 2 } }), killDaemon: async () => true }
  const h = createHandler({ tabs, engine, settleMs: 0 })
  const r = await h({ op: 'run', tab: 't1', args: ['eval', '1+1', '--timeout=500'] })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(seen[0].args, ['eval', '1+1'])
  assert.equal(seen[0].o.timeoutMs, 5500)
})
