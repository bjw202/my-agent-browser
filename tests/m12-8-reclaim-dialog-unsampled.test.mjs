// M12-8 a-reclaim-dialog-unsampled — M12-7 리뷰 must 3: 되찾기가 사람 차례·대화 상자를 한 번도 못 본 채 열렸다 닫히면 풀린 뒤 시간을 다시 세지 않는다.
// 지금 실패해야 함: 유휴 한도를 넘긴 탭이 대화 상자(또는 사람 차례)를 열었다 닫은 직후, 그 사이 명령·조회 없이 첫 reclaim 목록에 t1 이 곧바로 나옴.
// 지금도 통과해야 함(대조): 아무 일 없던 유휴 탭은 한도 뒤 목록에 나온다.
// 약속(리더가 정함, 고칠 작업자는 이 꼴을 따름): 탭 목록 줄(tabs.list())에 마지막으로 사람 차례·대화 상자가 닫힌 시각 `waitEndedAt`(ms)이 실린다.
// 진짜 tabs.mjs 가 닫힐 때 이 값을 채우는지는 고칠 작업자가 tests/m12-8-* 에 따로 시험한다. 가짜 탭은 닫힘을 그 값으로만 알린다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world } from '../.rail/check/M12-8/a-fake.mjs'

process.env.MAB_SPACE_IDLE_MS = '100'
process.env.MAB_SPACE_MAX_TABS = '5'
const listed = async (w) => (await w.h({ op: 'space-reclaim' })).data.reclaimable.filter((c) => c.tab === 't1').length

test('대조: 아무 일 없던 유휴 탭은 한도 뒤 되찾기 목록에 나온다', async () => {
  const w = world(); await w.h({ op: 'space-create', name: '유휴' })
  await sleep(250)
  assert.equal(await listed(w), 1)
})
for (const [kind, on] of [['dialog', { type: 'confirm' }], ['humanTurn', { reason: 'handoff' }]]) {
  test(`${kind} 이 유휴 한도 뒤 열렸다 조회 없이 닫히면 첫 목록에 곧바로 나오지 않는다`, async () => {
    const w = world(); await w.h({ op: 'space-create', name: '기다림' })
    await sleep(250) // 마지막 활동에서 한도를 넘김
    w.raw.get('t1')[kind] = on // 열림 — 그 사이 명령·되찾기 조회 없음
    await sleep(20)
    delete w.raw.get('t1')[kind] // 닫힘
    w.raw.get('t1').waitEndedAt = Date.now() // 진짜 탭이 닫힘과 함께 싣는 값(위 약속)
    assert.equal(await listed(w), 0, `${kind} 이 막 닫혔는데 주인 없음으로 곧바로 나옴`)
  })
}
