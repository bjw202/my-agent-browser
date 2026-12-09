// M12-2 확인 must 1: 사람 차례·대화 상자를 기다리는 탭이 있는 작업 공간은 살아 있다. 풀린 때부터 조용한 시간을 다시 센다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { Spaces } from '../src/main/spaces.mjs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
process.env.MAB_SPACE_IDLE_MS = '150'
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
  test(`${kind} 를 기다리는 탭이 있으면 되찾기 목록에 없고 받기도 거절, 풀린 뒤 다시 센다`, async () => {
    const tabs = fakeTabs(); const spaces = new Spaces(tabs); const h = createHandler({ tabs, engine: {}, spaces })
    await h({ op: 'space-create', name: '기다림' })
    const mine = (await h({ op: 'space-create', name: '내것' })).data.space
    tabs.raw.get('t1')[kind] = on
    await sleep(300)
    assert.deepEqual((await h({ op: 'space-reclaim' })).data.reclaimable.filter((c) => c.tab === 't1'), [])
    const r = await h({ op: 'space-reclaim', ids: ['t1'], into: mine })
    assert.equal(r.ok, false); assert.equal(r.code, 'not_reclaimable')
    delete tabs.raw.get('t1')[kind]
    assert.deepEqual((await h({ op: 'space-reclaim' })).data.reclaimable.filter((c) => c.tab === 't1'), [], '풀린 직후에는 조용한 시간을 다시 세야 한다')
    await sleep(300)
    assert.equal((await h({ op: 'space-reclaim' })).data.reclaimable.filter((c) => c.tab === 't1').length, 1)
  })
}
