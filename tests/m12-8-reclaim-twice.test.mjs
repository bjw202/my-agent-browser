// M12-8 a-reclaim-twice — M12-7 리뷰 must 9: finish --keep 으로 남긴 에이전트 탭을 B 가 되찾은 뒤 B 가 다시 finish --keep 하면 표지가 사라져 되찾을 수 없다.
// 지금 실패해야 함: A keep → B reclaim → B keep 뒤 C 의 reclaim 목록에 t1 이 없음(열린 주체가 계속 human 이라 두 번째 남김에 표지를 안 닮).
// 지금도 통과해야 함(대조): 사람이 직접 연 탭은(작업 공간에 받아 쓴 뒤 남겨도) 계속 목록에 없다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { world } from '../.rail/check/M12-8/a-fake.mjs'

process.env.MAB_SPACE_MAX_TABS = '5'
const ids = async (w) => (await w.h({ op: 'space-reclaim' })).data.reclaimable.map((c) => c.tab)

test('에이전트 탭을 A 가 남기고 B 가 되찾아 다시 남기면 다음 조회 목록에 다시 나온다', async () => {
  const w = world()
  const a = (await w.h({ op: 'space-create', name: 'A' })).data
  assert.equal((await w.h({ op: 'space-finish', space: a.space, keep: [a.tab] })).ok, true)
  assert.deepEqual(await ids(w), [a.tab], '시험 쪽 문제: 첫 남김 뒤 목록에 있어야 함')
  const b = (await w.h({ op: 'space-create', name: 'B' })).data
  const got = await w.h({ op: 'space-reclaim', ids: [a.tab], into: b.space })
  assert.equal(got.ok, true, JSON.stringify(got))
  const fin = await w.h({ op: 'space-finish', space: b.space, keep: [a.tab] })
  assert.equal(fin.ok, true, JSON.stringify(fin))
  assert.ok((await ids(w)).includes(a.tab), '두 번째 남김 뒤 되찾기 목록에서 탭이 사라짐')
})
test('대조: 사람이 직접 연 탭은 받아 쓰고 남겨도 목록에 없다', async () => {
  const w = world()
  const h = await w.tabs.create({ url: 'http://127.0.0.1:9/h', openedBy: 'human' })
  const a = (await w.h({ op: 'space-create', name: 'A' })).data
  assert.equal((await w.h({ op: 'tab-adopt', tab: h.id, space: a.space })).ok, true)
  assert.equal((await w.h({ op: 'space-finish', space: a.space, keep: [h.id] })).ok, true)
  assert.ok(!(await ids(w)).includes(h.id))
})
