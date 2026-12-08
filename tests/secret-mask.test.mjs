// M4-2 (D-10 C): 비밀번호 가림과 채우기 거절. 앱 없이 가짜 탭·가짜 엔진으로 commands 의 약속만 본다.
// 진짜 탭·프레임 읽기는 앱을 띄운 `node scripts/run-tasks.mjs --only T12a` 가 본다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler, maskSecrets } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49230/${'c'.repeat(64)}`
const PW = 'FAKE-pw-for-test-0000' // 시험 전용 가짜 글자

function setup({ values = [PW], count = values.length, focused = false, engineData = {}, testMode = false, typeOf = () => 'text' } = {}) {
  const engineCalls = []
  const helperCalls = []
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/',
    passwordInfo: async () => ({ count, values, focused }),
    helperFill: async (id, sel, text) => (helperCalls.push([id, sel, text]), true),
  }
  const engine = {
    run: async (id, ep, args) => {
      engineCalls.push(args)
      if (args[0] === 'get' && args[1] === 'attr') return { success: true, data: { value: typeOf(args[2]) } }
      return { success: true, data: engineData }
    },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0, testMode }), engineCalls, helperCalls }
}
const run = (h, args, extra = {}) => h({ op: 'run', tab: 't1', args, ...extra })
const real = (calls) => calls.filter((a) => !(a[0] === 'get' && a[1] === 'attr')) // 선택자 확인용 속성 물음 말고 진짜 명령

test('답 어디서든 비밀번호가 가려진다: 스냅숏·값·eval·영수증·오류, 두 칸·특수문자·JSON 한 겹 감쌈', async () => {
  const pw2 = 'q"u\\o!te'
  const leaky = { snapshot: `textbox "비번" value="${PW}"`, result: JSON.stringify({ v: pw2 }), text: `${PW}${PW}`, nested: [{ u: `x?p=${encodeURIComponent(pw2)}` }] }
  const { handle } = setup({ values: [PW, pw2], engineData: leaky })
  const r = await run(handle, ['snapshot'])
  const out = JSON.stringify(r)
  assert.equal(r.ok, true)
  assert.equal(out.split(PW).length - 1, 0)
  assert.ok(!out.includes(pw2) && !out.includes(JSON.stringify(pw2).slice(1, -1)) && !out.includes(encodeURIComponent(pw2)))
  assert.ok(out.includes('<비밀번호 가림>'))
  // 오류·receipt
  const bad = setup({ values: [PW] })
  bad.handle = createHandler({ tabs: { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', passwordInfo: async () => ({ count: 1, values: [PW], focused: false }), takeReceipt: () => ({ popups: [`${PW}`] }) }, engine: { run: async () => ({ success: false, error: `bad ${PW}` }) }, settleMs: 0 })
  const r2 = await run(bad.handle, ['click', '#a'])
  assert.equal(r2.ok, false)
  assert.equal(JSON.stringify(r2).split(PW).length - 1, 0)
})

test('빈 비밀번호 칸은 가리지 않고, 비밀번호 칸이 없으면 아무것도 바꾸지 않는다', async () => {
  assert.deepEqual(maskSecrets({ a: 'abc' }, ['']), { a: 'abc' })
  const { handle } = setup({ values: [], count: 1, engineData: { text: 'hello' } })
  assert.deepEqual((await run(handle, ['get', 'text', 'body'])).data, { text: 'hello' })
  assert.deepEqual(maskSecrets({ n: 1, ok: true, a: null }, [PW]), { n: 1, ok: true, a: null })
})

test('명령 앞에 있던 값도 가린다(명령이 칸을 비우고 읽는 경우)', async () => {
  let n = 0
  const tabs = { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', passwordInfo: async () => ({ count: 1, values: n++ === 0 ? [PW] : [], focused: false }) }
  const handle = createHandler({ tabs, engine: { run: async () => ({ success: true, data: { result: PW } }) }, settleMs: 0 })
  assert.equal(JSON.stringify(await run(handle, ['eval', 'x'])).includes(PW), false)
})

test('비밀번호 칸 get value 는 거절(코드 secret_input)되고 엔진에 진짜 명령이 닿지 않는다', async () => {
  const { handle, engineCalls } = setup({ typeOf: (s) => (s === '#pw' ? 'password' : 'text') })
  const r = await run(handle, ['get', 'value', '#pw'])
  assert.deepEqual([r.ok, r.code], [false, 'secret_input'])
  assert.ok(!/\n/.test(r.error))
  assert.deepEqual(real(engineCalls), [])
  assert.equal((await run(handle, ['get', 'value', '#user'])).ok, true)
})

test('에이전트의 비밀번호 칸 채우기(fill·type·find text·text=·키 입력)는 엔진에 닿기 전에 거절', async () => {
  const typeOf = (s) => (s === '#pw' ? 'password' : 'text')
  for (const args of [['fill', '#pw', 'x'], ['type', '#pw', 'x'], ['fill', 'text=비밀번호', 'x'], ['find', 'label', '비밀번호', 'fill', 'x'], ['find', 'text', '비밀번호', 'type', 'x']]) {
    const { handle, engineCalls } = setup({ typeOf })
    const r = await run(handle, args)
    assert.deepEqual([r.ok, r.code], [false, 'secret_input'], args.join(' '))
    assert.match(r.error, /^비밀번호는 사람이 직접 넣습니다/)
    assert.deepEqual(real(engineCalls), [], args.join(' '))
  }
  for (const args of [['keyboard', 'type', 'abc'], ['keyboard', 'inserttext', 'abc'], ['press', 'a'], ['press', 'Shift+A'], ['keydown', 'b']]) {
    const { handle, engineCalls } = setup({ focused: true })
    const r = await run(handle, args)
    assert.deepEqual([r.ok, r.code], [false, 'secret_input'], args.join(' '))
    assert.deepEqual(engineCalls, [], args.join(' '))
  }
  // 초점이 비밀번호 칸이 아니면, 글자 없는 키는 초점이 거기여도 통과
  assert.equal((await run(setup({ focused: false }).handle, ['keyboard', 'type', 'abc'])).ok, true)
  assert.equal((await run(setup({ focused: true }).handle, ['press', 'Enter'])).ok, true)
  assert.equal((await run(setup({ focused: true }).handle, ['press', 'Tab'])).ok, true)
  // 다른 칸 채우기는 지나간다
  const ok = setup({ typeOf })
  assert.equal((await run(ok.handle, ['fill', '#user', 'kim'])).ok, true)
  assert.deepEqual(real(ok.engineCalls), [['fill', '#user', 'kim']])
})

test('시험 모드에서만 도우미 길이 열린다: 엔진 인자 없이 탭 디버거로, 아니면 거절', async () => {
  const on = setup({ testMode: true })
  const r = await run(on.handle, ['fill', '#pw', PW], { helper: true })
  assert.equal(r.ok, true)
  assert.deepEqual(on.helperCalls, [['t1', '#pw', PW]])
  assert.deepEqual(on.engineCalls, [])
  assert.equal(JSON.stringify(r).includes(PW), false)
  // 도우미 표시가 없으면 시험 모드여도 거절
  const noMark = setup({ testMode: true, typeOf: () => 'password' })
  assert.equal((await run(noMark.handle, ['fill', '#pw', PW])).code, 'secret_input')
  // 시험 모드가 아니면 도우미 표시가 있어도 거절, 도우미 길·엔진 둘 다 안 닿음
  const off = setup({ testMode: false, typeOf: () => 'password' })
  const r2 = await run(off.handle, ['fill', '#pw', PW], { helper: true })
  assert.deepEqual([r2.ok, r2.code], [false, 'secret_input'])
  assert.deepEqual(off.helperCalls, [])
  assert.deepEqual(real(off.engineCalls), [])
})

test('에이전트용 글(mab --help·skill·mab.mjs 오류)에 도우미 길이 보이지 않는다', async () => {
  const { HELP } = await import('../src/cli/mab.mjs')
  const { SKILL } = await import('../src/cli/skill.mjs')
  for (const t of [HELP, SKILL]) assert.ok(!/MAB_TEST_MODE|helper|도우미/.test(t))
})
