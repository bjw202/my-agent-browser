// M7-13 조정자 조건 1: 진짜 앱인지는 createAppHandler 가 넘기는 realTabs 표지로 가른다. strictOf 없는 탭 관리라도 앱 핸들러면
// 로그인한 탭(비밀번호 칸이 있는 탭)의 get value 는 가시성을 확인하지 못했을 때 엔진에 닿기 전에 거절한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createAppHandler, createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'a'.repeat(64)}`
function setup(make) {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({ popups: [] }), passwordInfo: async () => ({ count: 1, values: [], frames: [['']], focused: false }) }
  const engine = { run: async (id, ep, args) => (calls.push(args), args[0] === 'is' ? { success: true, data: {} } : args[1] === 'attr' ? { success: true, data: { value: 'text' } } : { success: true, data: { value: 'v' } }) }
  return { calls, handle: make({ tabs, engine, settleMs: 0 }) }
}
const run = (s) => s.handle({ op: 'run', tab: 't1', args: ['get', 'value', '#csrf'] })
const reads = (calls) => calls.filter((a) => a[0] === 'get' && a[1] === 'value')

test('앱 핸들러 + strictOf 없는 탭: 가시성 답이 {} 이면 get value 는 엔진에 안 닿고 거절된다', async () => {
  const s = setup(createAppHandler)
  const r = await run(s)
  assert.equal(reads(s.calls).length, 0, `확인 못 한 값 읽기가 엔진에 나감: ${JSON.stringify(s.calls)}`)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'strict_tab')
})

test('대조: createHandler(옛 가짜 탭)는 같은 답에서도 값 읽기가 통과한다', async () => {
  const s = setup(createHandler)
  assert.equal((await run(s)).ok, true)
  assert.equal(reads(s.calls).length, 1)
})
