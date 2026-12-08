// M7-15 must 1 (나·다): 입력 대상(선택자)의 type 조회가 실패하면(예외·null·실패 답) 일반 칸으로 넘어가 엔진에 입력이 나간다.
// 약속: 비밀번호 칸이 있는 탭에서 대상이 비밀번호 칸이 아님을 확인하지 못하면 엔진 입력 호출 0, 거절 코드.
// 가짜 탭·가짜 엔진으로 createAppHandler 를 부른다(M7-12 시험과 같은 꼴). 비밀은 합성 글자만.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createAppHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'e'.repeat(64)}`
const SYNTH = 'SYNTHETIC-PW-0001'
function scene(attr) {
  const calls = []
  const st = { strict: false }
  const tabs = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({}), humanTurnOf: () => null,
    cookieValuesOf: async () => [], allCookieValues: async () => [], strictOf: () => st.strict, markStrict: () => { st.strict = true; return true },
    passwordInfo: async () => ({ count: 1, values: [], frames: [[]], focused: false }), // 이 탭에 비밀번호 칸이 있다
  }
  const engine = {
    run: async (id, ep, args) => {
      calls.push(args)
      if (args[0] === 'get' && args[1] === 'attr') return attr(args)
      return { success: true, data: { result: 1 } }
    },
  }
  const inputs = () => calls.filter((a) => a[0] === 'fill' || a[0] === 'type')
  return { handle: createAppHandler({ tabs, engine, settleMs: 0 }), inputs }
}
const fill = (s) => s.handle({ op: 'run', tab: 't1', args: ['fill', '#user', SYNTH] })

for (const [name, attr] of [
  ['조회가 예외를 던짐', async () => { throw new Error('engine down') }],
  ['조회 답이 null', async () => null],
  ['조회 답이 실패(success:false)', async () => ({ success: false, error: 'not found' })],
]) {
  test(`must 1 (나): ${name} → 엔진 입력 호출 0 + 거절`, async () => {
    const s = scene(attr)
    const r = await fill(s).catch((e) => ({ ok: false, code: 'threw', error: String(e) }))
    assert.deepEqual(s.inputs(), [], `type 을 확인하지 못했는데 입력이 엔진에 나감: ${JSON.stringify(s.inputs()).slice(0, 80)}`)
    assert.equal(r.ok, false)
    assert.ok(['secret_input', 'secret_unreadable', 'strict_tab'].includes(r.code), `거절 코드가 이상함: ${r.code}`)
  })
}

test('must 1 (다) 대조(지금도 맞음): 일반 칸(type=text)은 막지 않고 엔진 입력이 1번 나간다', async () => {
  const s = scene(async () => ({ success: true, data: { value: 'text' } }))
  const r = await fill(s)
  assert.equal(s.inputs().length, 1, JSON.stringify(r).slice(0, 120))
})
