// M12-audit3 #7: 2f5c913 에서 상주 시험과 함께 지워진 --label 회귀 단언 되살림(잠긴 재현 .rail/check/M12-audit3/b 의 사본)
// M12 재감사 must 7 (b-label-recheck): 상주 시험을 지울 때(2f5c913) 상주와 무관한 --label 회귀 단언도 함께 지워졌다. 지운 파일 tests/m12-8-resident-recheck.test.mjs 의 (다)·(라)와 대조를 옮겼다(상주 bind 쪽은 옮기지 않음).
// (다) --label 이 붙은 click 이 탭 자물쇠를 기다리는 사이 엄격·사람 차례로 바뀌면 엔진 0회·label 0번.
// (라) label 표시 직전 마지막 관문(쿠키 읽기)을 기다리는 사이 엄격·사람 차례로 바뀌면 label 0번.
// 지금 코드에서는 통과가 맞다(commands.mjs recheckFrameSend 의 label 엄격 거절 / 표시 직전 blocked() 다시 보기). 이 시험이 그 회귀를 정말 잡는지는 돌연변이로 따로 확인한다(보고 참조).
// 지금도 통과해야 함(대조): 바뀐 것이 없으면 click 엔진 1회·label 1번.
// 엄격·사람 차례 표지는 가짜 탭의 strictOf·humanTurnOf 값만 바꿔 흉내 낸다. 앱 없음.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world, ZERO } from './m12-8-support/fake.mjs'

const HOLD = 500
// t1(작업 공간 s1)의 독점을 fill 이 HOLD ms 쥔다. 그동안 기다리는 요청 req 를 보내고, FLIP 시점에 flip(st) 로 탭을 바꾼다.
async function scenario({ req, flip }) {
  const st = { strict: false, turn: null }
  const w = world({
    over: () => ({ strictOf: () => st.strict, humanTurnOf: () => st.turn, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null }),
    engineFn: async (args) => { if (args[0] === 'fill') await sleep(HOLD); return { success: true, data: { title: '쪽', ok: 1 } } },
  })
  const a = (await w.h({ op: 'space-create', name: 'a' })).data
  await w.h({ op: 'space-create', name: 'b' })
  const holder = w.h({ op: 'run', tab: a.tab, args: ['fill', '@e1', '합성글'] })
  await sleep(120)
  const waiting = w.h({ op: 'run', tab: a.tab, ...req(a) })
  await sleep(120)
  flip?.(st)
  const r = await waiting
  await holder.catch(() => {})
  return { w, r, st, a }
}
const click = () => ({ args: ['click', '@e1'], label: '합성 설명' })
const Strict = (s) => { s.strict = true }
const Turn = (s) => { s.turn = { reason: 'handoff' } }

test('대조(label): 바뀐 것이 없으면 click 엔진 1회, label 1번', async () => {
  const { w, r } = await scenario({ req: click })
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(w.count('click'), 1); assert.equal(w.labels.length, 1)
})
for (const [name, flip] of [['엄격', Strict], ['사람 차례(handoff)', Turn]]) {
  test(`(다) --label 이 붙은 click 이 자물쇠 기다리는 사이 ${name} 로 바뀌면 엔진 0회·label 없음`, async () => {
    const { w, r } = await scenario({ req: click, flip })
    console.log(`  [사실:label ${name}] ok=${r.ok} code=${r.code} click ${w.count('click')}회 label ${w.labels.length}번`)
    assert.equal(w.count('click'), 0, '바뀐 탭에 click 이 엔진까지 감'); assert.equal(w.labels.length, 0)
  })
}

// (라) 표시 직전 마지막 관문(쿠키 읽기)을 기다리는 동안 바뀌는 경우. 관문 호출 횟수는 label 없는 한 번·있는 한 번 비교로 시험이 직접 잰다.
async function labelGateRun(label, { flipAt = Infinity, flip } = {}) {
  const st = { strict: false, turn: null, calls: 0 }
  const w = world({
    over: () => ({
      strictOf: () => st.strict, humanTurnOf: () => st.turn, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null,
      cookieValuesOf: async () => { st.calls++; if (st.calls === flipAt) { await sleep(30); flip(st) } return [] },
    }),
  })
  const t = (await w.h({ op: 'space-create', name: 'a' })).data.tab
  st.calls = 0
  const r = await w.h({ op: 'run', tab: t, args: ['click', '@e1'], ...(label ? { label: '합성 설명' } : {}) })
  return { w, r, st }
}
for (const [name, flip] of [['엄격', Strict], ['사람 차례(handoff)', Turn]]) {
  test(`(라) label 표시 직전 관문을 기다리는 사이 ${name} 로 바뀌면 label 이 나가지 않는다`, async () => {
    const base = await labelGateRun(false); const withL = await labelGateRun(true)
    const first = base.st.calls + 1 // label 관문의 첫 쿠키 읽기
    assert.ok(withL.st.calls >= first, `시험 쪽 문제: label 관문이 쿠키를 읽어야 함(없음 ${base.st.calls}회·있음 ${withL.st.calls}회)`)
    assert.equal(withL.w.labels.length, 1, '시험 쪽 문제: 대조 label 1번')
    const { w, r } = await labelGateRun(true, { flipAt: first, flip })
    console.log(`  [사실:라 ${name}] ok=${r.ok} label ${w.labels.length}번 (관문 첫 읽기 ${first}째에서 바꿈)`)
    assert.equal(w.labels.length, 0, '관문 기다리는 사이 바뀐 탭에 label 이 나감')
  })
}
