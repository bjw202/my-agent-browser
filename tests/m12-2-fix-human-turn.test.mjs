// M12-2 확인 must 1 → 이번 판(주인 결정 2026-12-10): 사람 차례·대화 상자를 기다리는 탭의 작업 공간은 되찾기 목록에 없고 받기도 거절이며,
// 풀린 뒤 조용한 시간이 지나도 "주인 없음" 길이 꺼져 있어 여전히 목록에 없다(끝냄 길만 있다).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { Spaces } from '../src/main/spaces.mjs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
process.env.MAB_SPACE_IDLE_MS = '150' // 예전 한도 환경 변수가 남아 있어도 아무 효과가 없어야 한다
process.env.MAB_SPACE_MAX_TABS = '5'
function fakeTabs() {
  const tabs = new Map(); let n = 1
  return {
    async create({ url, owner = null, space = null, openedBy = 'agent', title = '' }) { const t = { id: `t${n++}`, url, title, owner, space, openedBy }; tabs.set(t.id, t); return { ...t } },
    async close(id) { return tabs.delete(id) },
    list: () => [...tabs.values()].map((t) => ({ ...t })),
    get: (id) => tabs.get(id) ?? null,
    assign(id, f) { Object.assign(tabs.get(id), f); return true },
    endpointOf: () => null, raw: tabs,
  }
}
for (const [kind, on] of [['humanTurn', { reason: 'handoff' }], ['dialog', { type: 'confirm' }]]) {
  test(`${kind} 를 기다리는 탭이 있으면 되찾기 목록에 없고 받기도 거절, 풀린 뒤 시간이 지나도 목록에 없다(주인 없음 길 꺼짐)`, async () => {
    const tabs = fakeTabs(); const spaces = new Spaces(tabs); const h = createHandler({ tabs, engine: {}, spaces })
    await h({ op: 'space-create', name: '기다림' })
    const mine = (await h({ op: 'space-create', name: '내것' })).data.space
    tabs.raw.get('t1')[kind] = on
    await sleep(300)
    assert.deepEqual((await h({ op: 'space-reclaim' })).data.reclaimable.filter((c) => c.tab === 't1'), [])
    const r = await h({ op: 'space-reclaim', ids: ['t1'], into: mine })
    assert.equal(r.ok, false); assert.equal(r.code, 'not_reclaimable')
    delete tabs.raw.get('t1')[kind]
    assert.deepEqual((await h({ op: 'space-reclaim' })).data.reclaimable, [])
    await sleep(300)
    assert.deepEqual((await h({ op: 'space-reclaim' })).data.reclaimable, [], '풀린 뒤 시간이 지나도 주인 없음 길은 꺼져 있다')
    const r2 = await h({ op: 'space-reclaim', ids: ['t1'], into: mine })
    assert.deepEqual([r2.ok, r2.code], [false, 'not_reclaimable'])
  })
}
