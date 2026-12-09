// M12-8 (재현 이관) resident-recheck — M12-7 리뷰 must 4: 상주 실행(bind)·--label 요청의 엄격·묶기·사람 차례 검사가 요청 입구에만 있다.
// 지금 실패해야 함: 탭 자물쇠를 기다리는 동안 (가) 탭이 엄격해지거나 (나) 다른 작업 공간으로 옮겨져도 상주 get title 이 엔진에 감(1회) (다) --label 요청이 대기 중 엄격·사람 차례가 돼도 엔진에 감
//   (라) 표시 직전 마지막 관문을 기다리는 동안 엄격·사람 차례가 돼도 label 이 나감. (일부는 지금도 통과일 수 있다 — 결과는 보고에 그대로 적는다.)
// 지금도 통과해야 함(대조): 바뀐 것이 없으면 엔진 1회(label 은 1번 나감).
// 엄격 표지는 가짜 탭의 strictOf·humanTurnOf 값만 바꿔 흉내 낸다(strict.mjs·tabs 감지 함수는 안 건드림).
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world, ZERO } from './m12-8-support/fake.mjs'

const HOLD = 500
// t1(작업 공간 s1)의 독점을 fill 이 HOLD ms 쥔다. 그동안 기다리는 요청 req 를 보내고, FLIP 시점에 flip(st, w) 로 탭을 바꾼다.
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
  flip?.(st, w, a)
  const r = await waiting
  await holder.catch(() => {})
  return { w, r, st, a }
}
const bindGet = (a) => ({ args: ['get', 'title'], bind: a.space })
const click = () => ({ args: ['click', '@e1'], label: '합성 설명' })
const Strict = (s) => { s.strict = true }
const Turn = (s) => { s.turn = { reason: 'handoff' } }

test('대조(상주): 바뀐 것이 없으면 기다렸다 get title 엔진 1회', async () => {
  const { w, r } = await scenario({ req: bindGet })
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(w.count('get'), 1)
})
test('상주 get title 이 자물쇠 기다리는 사이 탭이 엄격해지면 엔진 0회', async () => {
  const { w, r } = await scenario({ req: bindGet, flip: Strict })
  console.log(`  [사실:엄격] ok=${r.ok} code=${r.code} get ${w.count('get')}회`)
  assert.equal(w.count('get'), 0, '엄격해진 탭에 상주 요청이 엔진까지 감'); assert.equal(r.ok, false)
  assert.equal(r.code, 'strict_tab', '실제 길: 엔진 직전 한 자리의 거절 코드')
})
test('상주 get title 이 자물쇠 기다리는 사이 탭이 다른 작업 공간으로 옮겨지면 엔진 0회', async () => {
  const { w, r } = await scenario({ req: bindGet, flip: (_s, w2) => w2.tabs.assign('t1', { space: 's2' }) })
  console.log(`  [사실:옮김] ok=${r.ok} code=${r.code} get ${w.count('get')}회`)
  assert.equal(w.count('get'), 0, '묶인 작업 공간 밖으로 옮겨진 탭에 엔진까지 감'); assert.equal(r.ok, false)
  assert.equal(r.code, 'bind_outside', '실제 길: 엔진 직전 한 자리의 거절 코드')
})
test('대조(label): 바뀐 것이 없으면 click 엔진 1회, label 1번', async () => {
  const { w, r } = await scenario({ req: click })
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(w.count('click'), 1); assert.equal(w.labels.length, 1)
})
for (const [name, flip] of [['엄격', Strict], ['사람 차례(handoff)', Turn]]) {
  test(`--label 이 붙은 click 이 자물쇠 기다리는 사이 ${name} 로 바뀌면 엔진 0회·label 없음`, async () => {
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
