// M7-12 must 2: 엄격 탭의 허용 읽기가 타입·가시성 조회 실패를 허용하고, 보호 속성(value)에 의존한 질의가 엔진까지 간다.
// 앱 없이 가짜 탭·가짜 엔진(createHandler). 약속(D-18): 로그인한 탭에서 비밀번호 칸이 아닌 "보이는 칸"의 값만 읽는다. 확인하지 못하면 거절한다(헷갈리면 엄격한 쪽).
// 겉으로 보이는 결과만 단언한다: 엔진에 나간 `get value` 호출 수, 답의 ok.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'a'.repeat(64)}`
const probe = (count) => ({ count, values: [], frames: [[]], focused: false })
function setup(answer) {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({ popups: [] }), cookieValuesOf: async () => [], allCookieValues: async () => [], strictOf: () => true, passwordInfo: async () => probe(0) }
  const engine = { run: async (id, ep, args) => (calls.push(args), answer(args)) }
  return { calls, handle: createHandler({ tabs, engine, settleMs: 0 }) }
}
const run = (s, args) => s.handle({ op: 'run', tab: 't1', args })
const SECRET = 'SYNTHETIC-hidden-csrf-91ab33cd'
const reads = (calls) => calls.filter((a) => a[0] === 'get' && a[1] === 'value')

// 장면 점검: 조회가 모두 성공하고 보이는 일반 칸이면 읽힌다(시험이 뜻이 있으려면 통과 길이 열려 있어야 한다)
test('대조: 가시성·타입 조회가 성공하고 보이는 text 칸이면 get value 가 통과한다', async () => {
  const s = setup((a) => (a[0] === 'is' ? { success: true, data: { visible: true } } : a[1] === 'attr' ? { success: true, data: { value: 'text' } } : { success: true, data: { value: 'v' } }))
  const r = await run(s, ['get', 'value', '#user'])
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 150))
  assert.equal(reads(s.calls).length, 1)
})

for (const [name, answer] of [
  ['가시성 조회(is visible)가 실패', (a) => (a[0] === 'is' ? { success: false, error: '가짜: 조회 실패' } : a[1] === 'attr' ? { success: true, data: { value: 'text' } } : { success: true, data: { value: SECRET } })],
  ['타입 조회(get attr type)가 실패', (a) => (a[0] === 'is' ? { success: true, data: { visible: true } } : a[1] === 'attr' ? { success: false, error: '가짜: 조회 실패' } : { success: true, data: { value: SECRET } })],
  ['둘 다 실패', (a) => (a[0] === 'is' || a[1] === 'attr' ? { success: false, error: '가짜: 조회 실패' } : { success: true, data: { value: SECRET } })],
  ['가시성 조회 답이 비어 모양을 알 수 없음', (a) => (a[0] === 'is' ? { success: true, data: {} } : a[1] === 'attr' ? { success: true, data: { value: 'text' } } : { success: true, data: { value: SECRET } })],
  ['타입 조회 답이 비어 모양을 알 수 없음', (a) => (a[0] === 'is' ? { success: true, data: { visible: true } } : a[1] === 'attr' ? { success: true, data: {} } : { success: true, data: { value: SECRET } })],
]) {
  test(`must 2: ${name} → 값 읽기 호출 0, 거절(확인 못 하면 엄격한 쪽)`, async () => {
    const s = setup(answer)
    const r = await run(s, ['get', 'value', '#csrf'])
    assert.equal(reads(s.calls).length, 0, `조회가 실패했는데 실제 값 읽기가 엔진에 나감: ${JSON.stringify(s.calls)}`)
    assert.equal(r.ok, false)
    assert.ok(!JSON.stringify(r).includes(SECRET))
  })
}

// 보호 속성(value)에 의존한 읽기 질의: 성공·실패·개수 자체가 숨은 칸의 값을 알려 준다(한 글자씩 맞히기). 누르기·기다리기(버튼 value="저장" 같은 평범한 쓰임)는 주인이 정할 일이라 여기서 다루지 않는다.
for (const args of [
  ['get', 'count', 'input[value^="a"]'],
  ['get', 'count', 'input[type=hidden][value*=ab]'],
  ['get', 'text', 'input[value$=zz]'],
  ['get', 'box', '[value="x"]'],
]) {
  test(`must 2: 보호 속성 value 에 기댄 선택자는 엔진에 닿지 않고 거절: ${args.join(' ')}`, async () => {
    const s = setup(() => ({ success: true, data: { count: 1, visible: true } }))
    const r = await run(s, args)
    assert.deepEqual(s.calls, [], `value 속성 선택자가 엔진에 나감: ${JSON.stringify(s.calls[0])}`)
    assert.equal(r.ok, false)
  })
}

test('대조: value 속성이 아닌 평범한 선택자는 지금도 엔진에 닿는다', async () => {
  const s = setup(() => ({ success: true, data: { count: 1 } }))
  assert.equal((await run(s, ['get', 'count', 'input[name=user]'])).ok, true)
  assert.equal(s.calls.length, 1)
})
