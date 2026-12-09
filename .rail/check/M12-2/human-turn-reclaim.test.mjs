// 확인: 사람 차례를 기다리는 탭이 있는 작업 공간은 살아 있는 남의 작업 공간이다. 15분 조용하다고 되찾아 가면 안 된다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'
import { Spaces } from '../../../src/main/spaces.mjs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
process.env.MAB_SPACE_IDLE_MS = '100'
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
test('사람 차례(humanTurn)를 기다리는 탭은 조용한 작업 공간이어도 되찾기 목록에 없다', async () => {
  const tabs = fakeTabs(); const spaces = new Spaces(tabs); const h = createHandler({ tabs, engine: {}, spaces })
  await h({ op: 'space-create', name: '로그인 기다림' })
  tabs.raw.get('t1').humanTurn = { reason: 'handoff' }
  await sleep(250)
  const list = (await h({ op: 'space-reclaim' })).data.reclaimable
  assert.deepEqual(list.filter((c) => c.tab === 't1'), [], '사람 차례 기다림 중인 탭이 되찾기 목록에 나온다')
})
