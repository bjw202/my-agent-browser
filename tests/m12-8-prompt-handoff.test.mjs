// M12-8 (재현 이관) prompt-handoff — M12-7 리뷰 must 11: prompt 글 넣기(`dialog accept <글>`)의 넣기 직전 확인이 손으로 넘긴(handoff) 사람 차례를 예외로 둔다.
// 지금 실패해야 함: 처리를 기다리는 동안 탭이 handoff 로 바뀌어도 handleDialog 에 글이 1회 들어감 → 0회·human_turn 거절이어야 함.
// 지금도 통과해야 함(대조): 바뀐 것이 없으면 글 1회·성공.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world, ZERO } from './m12-8-support/fake.mjs'

const TEXT = '합성일반글-m128' // 비밀값 아님
const P = { type: 'prompt', message: '이름?', defaultPrompt: '기본' }
function fake(flip) {
  const st = { turn: null, handled: [] }
  const w = world({
    over: () => ({
      dialogOf: () => P, strictOf: () => false, humanTurnOf: () => st.turn, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null,
      chooserBegin: async () => { await sleep(150); flip?.(st); return { mark: 0 } }, chooserEnd: async () => [],
      handleDialog: async (_id, accept, text) => { st.handled.push({ accept, text }); return true },
    }),
  })
  return { w, st }
}
const withText = (st) => st.handled.filter((h) => h.text !== undefined).length
async function go(flip) {
  const { w, st } = fake(flip)
  const t = (await w.h({ op: 'space-create', name: 'p' })).data.tab
  const r = await w.h({ op: 'run', tab: t, args: ['dialog', 'accept', TEXT] })
  console.log(`  [사실:prompt] ok=${r.ok} code=${r.code} 글 넘김 ${withText(st)}회`)
  return { r, st }
}
test('대조: 바뀐 것이 없으면 글 1회·성공', async () => {
  const { r, st } = await go(null)
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(withText(st), 1)
})
test('처리를 기다리는 사이 탭이 handoff 사람 차례가 되면 글 0회·human_turn 거절', async () => {
  const { r, st } = await go((s) => { s.turn = { reason: 'handoff' } })
  assert.equal(withText(st), 0, '손으로 넘긴 탭의 prompt 에 새 글이 들어감')
  assert.equal(r.ok, false); assert.equal(r.code, 'human_turn')
  assert.ok(!JSON.stringify(r).includes(TEXT))
})
