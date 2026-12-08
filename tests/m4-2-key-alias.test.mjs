// 초점이 비밀번호 칸일 때 press 의 별칭 key(엔진이 받는 같은 동작)로 글자를 넣으면 엔진에 닿는다 (지금 실패해야 함)
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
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

// 같은 기준의 다른 입력 계열: 별칭·키 내리기·붙이기
for (const cmd of [['keydown', 'a'], ['keyboard', 'type', 'ab'], ['keyboard', 'inserttext', 'ab'], ['press', 'Control+v']]) {
  test(`초점이 비밀번호 칸일 때 ${cmd.join(' ')} 도 거절된다`, async () => {
    const calls = []
    const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', passwordInfo: async () => ({ count: 1, values: [], focused: true }) }
    const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
    const r = await createHandler({ tabs, engine, settleMs: 0 })({ op: 'run', tab: 't1', args: cmd })
    assert.equal(r.code, 'secret_input')
    assert.deepEqual(calls, [])
  })
}

// 비밀번호 칸 정보를 읽지 못할 때(null): 입력 계열은 거절, 가림은 마지막으로 읽은 값으로
const PW = 'zq9-lastseen-value'
const unreadableTabs = () => ({ get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', passwordInfo: async () => null, lastSecretsOf: () => [PW] })
test('정보를 읽지 못하면 입력 계열 명령은 잠시 뒤 다시 한 줄로 거절된다', async () => {
  const calls = []
  const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
  for (const args of [['fill', '#a', 'x'], ['key', 'a'], ['clipboard', 'paste'], ['get', 'value', '#a']]) {
    const r = await createHandler({ tabs: unreadableTabs(), engine, settleMs: 0 })({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, false)
    assert.match(r.error, /잠시 뒤 다시/)
  }
  assert.deepEqual(calls, [])
})
test('정보를 읽지 못해도 입력이 아닌 명령은 통과하고 마지막으로 읽은 값은 가려진다', async () => {
  const engine = { run: async () => ({ success: true, data: { text: `내용 ${PW} 끝` } }) }
  const r = await createHandler({ tabs: unreadableTabs(), engine, settleMs: 0 })({ op: 'run', tab: 't1', args: ['get', 'text', 'body'] })
  assert.equal(r.ok, true)
  assert.ok(!JSON.stringify(r).includes(PW))
})
