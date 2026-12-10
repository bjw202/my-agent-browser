// M12-8 a-reclaim-dialog-unsampled → 이번 판(주인 결정 2026-12-10): 되찾기의 "주인 없음" 길이 꺼져 있으니, 유휴 한도를 넘긴 탭도
// 대화 상자·사람 차례가 열렸다 닫힌 탭도 되찾기 목록에 나오지 않는다. 가짜 탭은 닫힘을 예전 값(waitEndedAt)으로 알려도 달라지지 않는다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world } from '../.rail/check/M12-8/a-fake.mjs'

process.env.MAB_SPACE_IDLE_MS = '100'
process.env.MAB_SPACE_MAX_TABS = '5'
const listed = async (w) => (await w.h({ op: 'space-reclaim' })).data.reclaimable.length

test('아무 일 없던 유휴 탭도 한도 뒤 되찾기 목록에 나오지 않는다', async () => {
  const w = world(); await w.h({ op: 'space-create', name: '유휴' })
  await sleep(250)
  assert.equal(await listed(w), 0)
})
for (const [kind, on] of [['dialog', { type: 'confirm' }], ['humanTurn', { reason: 'handoff' }]]) {
  test(`${kind} 이 유휴 한도 뒤 열렸다 조회 없이 닫혀도 목록에 나오지 않는다(곧바로도, 한도 뒤에도)`, async () => {
    const w = world(); await w.h({ op: 'space-create', name: '기다림' })
    await sleep(250)
    w.raw.get('t1')[kind] = on
    await sleep(20)
    delete w.raw.get('t1')[kind]
    w.raw.get('t1').waitEndedAt = Date.now()
    assert.equal(await listed(w), 0)
    await sleep(250)
    assert.equal(await listed(w), 0)
  })
}
