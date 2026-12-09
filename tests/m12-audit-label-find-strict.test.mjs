// M12 감사 must 2 (a-label-find-strict): --label 붙은 click 이 find 로 바뀌는 선택자(text=)면, 엔진 직전 엄격 거절이 바뀐 명령 이름(find)으로 label 유무를 판단해 엄격해진 탭에도 엔진에 닿는다.
// 지금 실패해야 함: fill 이 자물쇠를 쥔 동안 --label 붙은 `click text=…` 가 기다리고, 그사이 탭이 엄격해져도 find 1회·성공 → find 0회·strict_tab 이어야 함.
// 지금도 통과해야 함(대조): 바뀐 것이 없으면 find 1회, 같은 조건의 `click @e1 --label` 은 엄격해지면 지금도 strict_tab·엔진 click 0회.
// 엄격 표지는 가짜 탭의 strictOf 값만 바꿔 흉내 낸다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world, ZERO } from '../.rail/check/M12-8/a-fake.mjs'

const HOLD = 500
async function scenario(target, flipStrict) {
  const st = { strict: false }
  const w = world({
    over: () => ({ strictOf: () => st.strict, humanTurnOf: () => null, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null }),
    engineFn: async (args) => { if (args[0] === 'fill') await sleep(HOLD); return { success: true, data: { ok: 1 } } },
  })
  const a = (await w.h({ op: 'space-create', name: 'a' })).data
  const holder = w.h({ op: 'run', tab: a.tab, args: ['fill', '@e1', '합성글'] })
  await sleep(120)
  const waiting = w.h({ op: 'run', tab: a.tab, args: ['click', target], label: '합성 설명' })
  await sleep(120)
  if (flipStrict) st.strict = true
  const r = await waiting
  await holder.catch(() => {})
  console.log(`  [사실:${target}] ok=${r.ok} code=${r.code} find ${w.count('find')}회 click ${w.count('click')}회`)
  return { w, r }
}
test('대조: 바뀐 것이 없으면 text= click 은 기다렸다 find 1회', async () => {
  const { w, r } = await scenario('text=합성글', false)
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(w.count('find'), 1)
})
test('대조: --label @ref click 은 기다리는 사이 엄격해지면 strict_tab·엔진 0회', async () => {
  const { w, r } = await scenario('@e1', true)
  assert.equal(w.count('click'), 0); assert.equal(r.code, 'strict_tab')
})
test('--label 붙은 text= click 이 기다리는 사이 탭이 엄격해지면 엔진 0회·strict_tab', async () => {
  const { w, r } = await scenario('text=합성글', true)
  assert.equal(w.count('find'), 0, '엄격해진 탭에 find 로 바뀐 label click 이 엔진까지 감')
  assert.equal(r.ok, false); assert.equal(r.code, 'strict_tab')
})
