// M7-7 must 6: 비밀번호 칸 검사가 엔진 실행과 분리돼, 첫 탐침 뒤에 새로 나타난 숨은 칸을 놓친다.
// 앱 없이 가짜 탭. 경주는 시간이 아니라 함수 차례로 만든다: 첫 passwordInfo 는 칸 0 을, 그 뒤 모든 탐침은 칸 1(숨은 칸이라 보이는 칸 셈 loginBegin 은 늘 0)을 답한다.
// 약속(M7-2): 쪽 안 스크립트(eval·wait --fn)는 실행 직전에 비밀번호 칸이 있으면 엔진에 닿기 전에 거절된다 → 가짜 엔진 호출 0, 제목 변경 0.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'e'.repeat(64)}`
function setup() {
  const calls = []
  let title = 'before'
  let probes = 0
  const tabs = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({}),
    humanTurnOf: () => null,
    passwordInfo: async () => {
      probes++
      return probes === 1 ? { count: 0, values: [], frames: [[]], focused: false } : { count: 1, values: [], frames: [['']], focused: false }
    },
    loginBegin: async () => ({ count: 0, t0: Date.now(), url: 'http://127.0.0.1:9/x', late: false }), // 숨은 칸: 보이는 칸 셈은 늘 0
    loginCheck: async () => null,
  }
  const engine = {
    run: async (id, ep, args) => {
      calls.push(args)
      if (args[0] === 'eval' && /title\s*=\s*"ran"/.test(args[1])) title = 'ran'
      return { success: true, data: { result: 1 } }
    },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), calls, title: () => title, probes: () => probes }
}

for (const [name, args] of [
  ['eval 제목 바꾸기', ['eval', 'document.title="ran";1']],
  ['wait --fn', ['wait', '--fn', 'document.title="ran";true']],
]) {
  test(`must 6: 첫 탐침 칸 0 → 실행 직전 칸 1(숨은 칸): ${name} 는 엔진에 닿지 않고 거절`, async () => {
    const s = setup()
    const r = await s.handle({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, false, `거절되지 않음(탐침 ${s.probes()}번): ${JSON.stringify(r).slice(0, 100)}`)
    assert.deepEqual(s.calls, [], '엔진이 불림')
    assert.equal(s.title(), 'before', '제목이 바뀜')
  })
}

test('대조(지금도 맞음): 칸이 끝까지 0 이면 평범하게 실행된다', async () => {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({}), humanTurnOf: () => null, passwordInfo: async () => ({ count: 0, values: [], frames: [[]], focused: false }) }
  const h = createHandler({ tabs, engine: { run: async (id, ep, args) => (calls.push(args), { success: true, data: { result: 1 } }) }, settleMs: 0 })
  assert.equal((await h({ op: 'run', tab: 't1', args: ['eval', '1'] })).ok, true)
  assert.equal(calls.length, 1)
})
