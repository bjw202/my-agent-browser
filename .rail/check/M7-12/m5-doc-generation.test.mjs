// M7-12 must 5: 엄격 판정이 첫(둘째) 탐침 뒤의 값으로 고정되고, 그 뒤에 저장소 조회·엔진 실행이 따로 있다. 이동·문서 교체가 그 사이에 끼면
// "이전 문서에 승인된 작업"이 새 문서(비밀번호 칸이 생겼거나 보호 상태가 된 문서)로 전달된다.
// 앱 없이 가짜 탭(createAppHandler 와 같은 모양: strictOf·markStrict·passwordInfo). 경주는 시간이 아니라 함수 차례로 만든다:
// 탐침이 N 번째로 칸 0 을 답한 직후부터, 탭 관리 쪽 함수를 처음 건드리는 순간(저장소 조회·주소 읽기·대화 상자 확인 …) 문서가 새 문서로 바뀐다.
// 약속: 엔진이 불린 순간 문서가 이미 바뀌어 있었다면 그 실행은 "새 문서로 전달된 승인 작업"이다 → 횟수 0.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createAppHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'e'.repeat(64)}`

function setup(flipAfterProbe, armOnStrictOf = false) {
  const st = { probes: 0, armed: false, flipped: false, strict: false, deliveredAfterFlip: [], engineCalls: [] }
  const touch = () => {
    if (st.armed && !st.flipped) {
      st.flipped = true // 문서 교체: 새 문서에는 비밀번호 칸이 있다
    }
  }
  const base = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({}), humanTurnOf: () => null,
    cookieValuesOf: async () => [], allCookieValues: async () => [],
    strictOf: () => { const v = st.strict || st.flipped; if (armOnStrictOf) st.armed = true; return v }, // 판정을 읽은 직후부터 문서가 바뀔 수 있다
    markStrict: () => { st.strict = true },
    passwordInfo: async () => {
      st.probes++
      const info = st.flipped ? { count: 1, values: [], frames: [['']], focused: false } : { count: 0, values: [], frames: [[]], focused: false }
      if (st.probes === flipAfterProbe) st.armed = true
      return info
    },
    storageValuesOf: async () => [],
    loginBegin: async () => ({ count: 0, t0: Date.now(), url: 'http://127.0.0.1:9/x', late: false }),
    loginCheck: async () => null,
  }
  // 첫 탐침 이후 어떤 함수든 처음 건드리면 문서가 바뀐다(탐침 자체와 시험 쪽 읽기는 제외)
  const tabs = new Proxy(base, { get: (t, k) => { if (k !== 'passwordInfo' && k !== 'strictOf' && typeof k === 'string') touch(); return t[k] } })
  const engine = { run: async (id, ep, args) => { st.engineCalls.push(args); if (st.flipped) st.deliveredAfterFlip.push(args); return { success: true, data: { result: 1 } } } }
  return { st, handle: createAppHandler({ tabs, engine, settleMs: 0 }) }
}

test('대조(지금도 맞음): 첫 탐침 직후 바뀐 문서는 eval 직전의 둘째 탐침이 잡아 엔진 호출 0', async () => {
  const s = setup(1)
  const r = await s.handle({ op: 'run', tab: 't1', args: ['eval', 'document.title'] })
  assert.equal(r.ok, false)
  assert.equal(s.st.deliveredAfterFlip.length, 0)
})

for (const [name, args, after, onStrictOf] of [
  ['eval: 둘째 탐침 뒤(저장소 조회 등 사이)', ['eval', 'document.title'], 2],
  ['wait --fn: 둘째 탐침 뒤', ['wait', '--fn', 'document.title==="x"'], 2],
  ['get html(로그인 안 한 탭에서만 되는 읽기): 엄격 판정을 읽은 직후', ['get', 'html', 'body'], 99, true],
  ['cookies(로그인 안 한 탭에서만 되는 읽기): 엄격 판정을 읽은 직후', ['cookies'], 99, true],
]) {
  test(`must 5: ${name} 문서가 바뀌면 이전 문서에 승인된 작업이 새 문서로 전달되는 횟수 0`, async () => {
    const s = setup(after, onStrictOf)
    const r = await s.handle({ op: 'run', tab: 't1', args })
    if (!onStrictOf) assert.equal(s.st.probes >= after, true, `장면 점검: 탐침이 ${after}번 돌지 않음(${s.st.probes}) — 시험이 뜻이 없다`)
    assert.equal(s.st.flipped, true, '장면 점검: 문서 교체가 일어나야 한다')
    assert.equal(s.st.deliveredAfterFlip.length, 0, `문서가 바뀐 뒤 엔진에 ${JSON.stringify(s.st.deliveredAfterFlip[0])} 가 전달됨(답 ok=${r.ok})`)
  })
}
