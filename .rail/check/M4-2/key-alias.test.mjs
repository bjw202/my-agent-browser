// 초점이 비밀번호 칸일 때 press 의 별칭 key(엔진이 받는 같은 동작)로 글자를 넣으면 엔진에 닿는다 (지금 실패해야 함)
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'
const EP = `ws://127.0.0.1:49230/${'c'.repeat(64)}`
for (const cmd of [['key', 'a'], ['clipboard', 'paste']]) {
  test(`초점이 비밀번호 칸일 때 ${cmd.join(' ')} 는 거절된다`, async () => {
    const calls = []
    const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', passwordInfo: async () => ({ count: 1, values: [], focused: true }) }
    const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
    const r = await createHandler({ tabs, engine, settleMs: 0 })({ op: 'run', tab: 't1', args: cmd })
    assert.equal(r.code, 'secret_input')
    assert.deepEqual(calls, [])
  })
}
