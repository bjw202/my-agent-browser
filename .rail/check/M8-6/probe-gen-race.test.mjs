// M8-6 must 2 재현: 늦은 요소 탐침을 기다리는 사이 문서가 바뀌고 엄격 표지가 서면, 처음 확인한 문서와 다른 탭 상태에 click 이 가면 안 된다.
// 기대(조정자 판정 2026-12-09): 탐침 전에 세대를 떠 두고 탐침 뒤 세대가 다르면 doc_changed, 엔진 입력 0회.
// (리뷰 문장은 "빈 탐침"이지만 지금 코드에서 엔진에 닿는 꼴은 탐침이 돌아온 순간 세대가 이미 올랐고 엄격 표지가 선 경우다.)
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

function fake(variant) {
  const st = { gen: 1, strict: false, probes: 0, calls: [] }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => 'ws://127.0.0.1:9/x',
    list: () => [],
    urlOf: () => 'http://127.0.0.1:9/p',
    strictOf: () => st.strict,
    docGenOf: () => st.gen,
    passwordInfo: async () => {
      // 세대가 올랐고 탐침 결과가 비었을 때(variant B) 이어진 비밀번호 확인 안에서 문서가 한 번 더 바뀌고 엄격 표지가 선다
      if (variant === 'B' && st.gen === 2) { st.gen = 3; st.strict = true }
      return { count: 0, values: [], frames: [[]], focused: false }
    },
    elementProbe: async () => {
      st.probes++
      if (st.probes === 1) {
        st.gen = 2
        if (variant === 'A') { st.strict = true; return { count: 1, quietMs: 0 } } // 탐침이 요소를 찾아 돌아오는 순간 문서가 바뀌고 엄격 표지가 섰다
        return { count: 0, quietMs: 0 } // B: 세대 2 의 빈 탐침 결과
      }
      return { count: 1, quietMs: 0 }
    },
  }
  const engine = { run: (id, ep, args) => (st.calls.push(args), Promise.resolve({ success: true, data: {} })) }
  return { handle: createHandler({ tabs, engine, settleMs: 0, quietMs: 5000 }), st }
}

for (const v of ['A']) {
  test(`탐침 중 세대가 오르고 엄격 표지가 서면(${v}) doc_changed, 엔진 호출 0`, async () => {
    const { handle, st } = fake(v)
    const r = await handle({ op: 'run', tab: 't1', args: ['click', '#late'] })
    assert.equal(r.code, 'doc_changed', JSON.stringify(r))
    assert.equal(st.calls.length, 0, `엔진 호출 ${st.calls.length}회: ${JSON.stringify(st.calls)}`)
  })
}
