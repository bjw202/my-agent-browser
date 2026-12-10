// M12 감사 must 8 (a-reclaim-ownerless-kept) → 이번 판(주인 결정 2026-12-10): "주인 없음" 길은 꺼졌다. 남기는 뜻은 끝냄 길의 표지다:
// A 가 finish --keep 한 에이전트 탭을 B 가 되찾은 뒤 B 가 다시 finish --keep 하면 또 "끝냄" 으로 되찾을 수 있다(spaces 가 에이전트 탭임을 기억).
// 사람이 직접 연 탭은 받아 쓰다 finish --keep 해도 목록에 없다. B 가 주인 없이 오래 남아도 목록에 없다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world } from '../.rail/check/M12-8/a-fake.mjs'

process.env.MAB_SPACE_IDLE_MS = '100'
process.env.MAB_SPACE_MAX_TABS = '5'
const rows = async (w) => (await w.h({ op: 'space-reclaim' })).data.reclaimable
test('A 가 남기고 B 가 되찾은 에이전트 탭은 B 가 다시 finish --keep 하면 또 "끝냄" 으로 나오고, B 가 오래 남아도 주인 없음으로는 안 나온다', async () => {
  const w = world()
  const a = (await w.h({ op: 'space-create', name: 'A' })).data
  assert.equal((await w.h({ op: 'space-finish', space: a.space, keep: [a.tab] })).ok, true)
  const b = (await w.h({ op: 'space-create', name: 'B' })).data
  const got = await w.h({ op: 'space-reclaim', ids: [a.tab], into: b.space })
  assert.equal(got.ok, true, JSON.stringify(got))
  await sleep(250) // B 는 끝내지 않고 조용히 한도를 넘김
  assert.deepEqual(await rows(w), [], 'B 가 주인 없이 남아도 목록에 없다')
  assert.equal((await w.h({ op: 'space-finish', space: b.space, keep: [a.tab] })).ok, true)
  assert.deepEqual((await rows(w)).map((r) => [r.tab, r.reason, r.space]), [[a.tab, '끝냄', b.space]])
})
test('대조: 사람이 직접 연 탭은 받아 쓰다 finish --keep 해도 되찾기 목록에 없다', async () => {
  const w = world()
  const h = await w.tabs.create({ url: 'http://127.0.0.1:9/h', openedBy: 'human' })
  const b = (await w.h({ op: 'space-create', name: 'B' })).data
  assert.equal((await w.h({ op: 'tab-adopt', tab: h.id, space: b.space })).ok, true)
  await sleep(250)
  assert.ok(!(await rows(w)).some((r) => r.tab === h.id))
  assert.equal((await w.h({ op: 'space-finish', space: b.space, keep: [h.id, b.tab] })).ok, true)
  const own = (await rows(w)).map((r) => r.tab)
  assert.deepEqual(own, [b.tab], '받아 쓴 사람 탭은 빠지고 B 가 만든 탭만 끝냄으로 나온다')
})
