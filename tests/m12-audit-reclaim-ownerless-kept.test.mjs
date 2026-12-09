// M12 감사 must 8 (a-reclaim-ownerless-kept): A 가 finish --keep 한 에이전트 탭을 B 가 reclaim 하면 탭이 openedBy=human 으로 돌아가 있어, B 가 주인 없이 남아도 "주인 없음" 목록에서 빠진다.
// 지금 실패해야 함: A keep → B reclaim, B 를 끝내지 않고 유휴 한도를 넘겨 조회하면 B 가 처음 연 탭만 나오고 A 에서 받은 탭은 안 나옴 → 둘 다 나와야 함.
// 지금도 통과해야 함(대조): 사람이 직접 연 탭은 받아 쓰고 B 가 주인 없이 남아도 목록에 없다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world } from '../.rail/check/M12-8/a-fake.mjs'

process.env.MAB_SPACE_IDLE_MS = '100'
process.env.MAB_SPACE_MAX_TABS = '5'
const rows = async (w) => (await w.h({ op: 'space-reclaim' })).data.reclaimable
test('A 가 남기고 B 가 되찾은 에이전트 탭은 B 가 주인 없이 남으면 "주인 없음" 으로 나온다', async () => {
  const w = world()
  const a = (await w.h({ op: 'space-create', name: 'A' })).data
  assert.equal((await w.h({ op: 'space-finish', space: a.space, keep: [a.tab] })).ok, true)
  const b = (await w.h({ op: 'space-create', name: 'B' })).data
  const got = await w.h({ op: 'space-reclaim', ids: [a.tab], into: b.space })
  assert.equal(got.ok, true, JSON.stringify(got))
  await sleep(250) // B 는 끝내지 않고 조용히 한도를 넘김
  const own = (await rows(w)).filter((r) => r.reason === '주인 없음').map((r) => r.tab).sort()
  assert.deepEqual(own, [a.tab, b.tab].sort(), `B 의 되찾은 탭이 주인 없음 목록에서 빠짐: ${JSON.stringify(own)}`)
})
test('대조: 사람이 직접 연 탭은 받아 쓰다 B 가 주인 없이 남아도 목록에 없다', async () => {
  const w = world()
  const h = await w.tabs.create({ url: 'http://127.0.0.1:9/h', openedBy: 'human' })
  const b = (await w.h({ op: 'space-create', name: 'B' })).data
  assert.equal((await w.h({ op: 'tab-adopt', tab: h.id, space: b.space })).ok, true)
  await sleep(250)
  const own = (await rows(w)).map((r) => r.tab)
  assert.ok(own.includes(b.tab), '시험 쪽 문제: B 의 첫 탭은 나와야 함')
  assert.ok(!own.includes(h.id))
})
