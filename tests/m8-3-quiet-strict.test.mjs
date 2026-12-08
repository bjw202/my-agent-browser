// M8-3 보강(검토 must): 로그인한 탭의 value 속성 선택자·ref 꼴(e12)은 앱이 먼저 있음·없음을 답하지 않고 엔진 길에 맡긴다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49232/${'f'.repeat(64)}`
function fake(over = {}) {
  const st = { engineCalls: [], probes: 0 }
  const tabs = { get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [], urlOf: () => 'http://127.0.0.1:9/p', elementProbe: async () => (st.probes++, { count: 0, quietMs: 99999 }), ...over }
  const engine = { run: (id, ep, args) => (st.engineCalls.push(args), Promise.resolve({ success: true, data: {} })) }
  return { handle: createHandler({ tabs, engine, settleMs: 0, quietMs: 100 }), st }
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })

test('로그인한 탭: value 속성으로 고르는 선택자는 확인 0회, 엔진 1회', async () => {
  const { handle, st } = fake({ strictOf: () => true })
  const r = await run(handle, ['click', 'input[type=hidden][value^="a"]'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(st.probes, 0)
  assert.equal(st.engineCalls.length, 1)
})

test('로그인 안 한 탭: 같은 선택자는 일반 선택자처럼 앱이 확인한다(숨은 칸 값 문제는 로그인한 탭 몫)', async () => {
  const { handle, st } = fake()
  assert.equal((await run(handle, ['click', 'input[value^="a"]'])).code, 'not_found_quiet')
  assert.equal(st.engineCalls.length, 0)
})

test('ref 꼴 e12 는 앱이 확인하지 않고 엔진에 맡긴다', async () => {
  const { handle, st } = fake()
  assert.equal((await run(handle, ['click', 'e12'])).ok, true)
  assert.equal(st.probes, 0)
})
