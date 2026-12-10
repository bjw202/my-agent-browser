// M12 감사 must 1 (a-reclaim-closed-waiter) → 이번 판(주인 결정 2026-12-10): 주인 없음 길이 꺼져 있어 한 공간에 탭 둘이 오래 있어도,
// 사람 차례를 막 닫은 탭이 같은 때 닫혀도 되찾기 목록은 비어 있다. (`lastWaitEndedOf` 흉내는 필요 없어 없앴다.)
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world } from '../.rail/check/M12-8/a-fake.mjs'

process.env.MAB_SPACE_IDLE_MS = '100'
process.env.MAB_SPACE_MAX_TABS = '5'
const ids = async (w) => (await w.h({ op: 'space-reclaim' })).data.reclaimable.map((c) => c.tab)
async function twoTabs() {
  const w = world()
  const a = (await w.h({ op: 'space-create', name: '공간' })).data
  const t2 = await w.tabs.create({ url: 'http://127.0.0.1:9/2', owner: '공간', space: a.space, openedBy: 'agent' })
  return { w, t1: a.tab, t2: t2.id }
}
test('아무 일 없던 유휴 공간의 탭도 한도 뒤 목록에 나오지 않는다', async () => {
  const { w } = await twoTabs()
  await sleep(250)
  assert.deepEqual(await ids(w), [])
})
test('사람 차례를 막 닫은 탭이 그 공간에 있어도 곧바로도 한도 뒤에도 목록에 나오지 않는다', async () => {
  const { w } = await twoTabs()
  await sleep(250)
  w.raw.get('t1').humanTurn = { reason: 'handoff' }; await sleep(20)
  delete w.raw.get('t1').humanTurn; w.raw.get('t1').waitEndedAt = Date.now()
  assert.deepEqual(await ids(w), [])
  await sleep(250)
  assert.deepEqual(await ids(w), [])
})
test('사람 차례를 막 닫은 탭이 같은 때 닫혀도 남은 탭은 목록에 나오지 않는다', async () => {
  const { w } = await twoTabs()
  await sleep(250)
  w.raw.get('t1').humanTurn = { reason: 'handoff' }; await sleep(20)
  delete w.raw.get('t1').humanTurn; w.raw.get('t1').waitEndedAt = Date.now()
  await w.tabs.close('t1')
  assert.deepEqual(await ids(w), [])
  await sleep(250)
  assert.deepEqual(await ids(w), [])
})
