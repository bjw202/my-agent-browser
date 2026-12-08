// S6: 작업 공간을 끝내면 남길 탭만 사람에게 돌아가고 나머지 에이전트 탭은 닫힌다. 사람 탭은 닫지 않는다(받아 쓰기 전에는).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { HUMAN_TAB } from '../src/main/spaces.mjs'

// 탭 관리자 흉내: create·close·list·get·assign (진짜 TabManager 와 같은 꼴)
function fakeTabs() {
  const tabs = new Map()
  let n = 1
  const closed = []
  const api = {
    async create({ url, owner = null, space = null, openedBy = 'agent', opener = null }) {
      const t = { id: `t${n++}`, url, owner, space, openedBy, ...(opener ? { opener } : {}) }
      tabs.set(t.id, t)
      return { ...t }
    },
    async close(id) { closed.push(id); return tabs.delete(id) },
    list: () => [...tabs.values()].map((t) => ({ ...t })),
    get: (id) => tabs.get(id) ?? null,
    assign(id, f) { Object.assign(tabs.get(id), f); return true },
    endpointOf: () => null,
    closed,
  }
  return api
}

test('작업 공간: 탭 둘 + 새 창 하나 → finish --keep 하면 그 탭만 남고 주인이 사람으로', async () => {
  const tabs = fakeTabs()
  await tabs.create({ url: 'about:blank', openedBy: 'human' }) // t1: 앱이 사람에게 여는 첫 탭
  const h = createHandler({ tabs, engine: {} })
  const sp = (await h({ op: 'space-create', name: '책 모으기' })).data
  assert.deepEqual(sp, { space: 's1', name: '책 모으기', tab: 't2' })
  const t3 = (await h({ op: 'tab-create', url: 'https://b/', space: 's1' })).data
  assert.equal(t3.space, 's1')
  await tabs.create({ url: 'https://pop/', owner: '책 모으기', space: 's1', opener: 't3' }) // 새 창으로 생긴 t4
  assert.deepEqual((await h({ op: 'space-list' })).data.spaces, [{ id: 's1', name: '책 모으기', tabs: ['t2', 't3', 't4'] }])
  const fin = await h({ op: 'space-finish', space: 's1', keep: ['t3'] })
  assert.deepEqual(fin.data, { space: 's1', closed: ['t2', 't4'], kept: ['t3'] })
  assert.deepEqual(tabs.list().map((t) => [t.id, t.openedBy, t.space, t.owner]), [['t1', 'human', null, null], ['t3', 'human', null, null]])
  assert.deepEqual((await h({ op: 'space-list' })).data.spaces, [])
})

test('사람 탭은 tab close·finish 둘 다 닫지 않고, adopt 뒤 finish 는 닫지 않고 돌려준다', async () => {
  const tabs = fakeTabs()
  await tabs.create({ url: 'about:blank', openedBy: 'human' })
  const h = createHandler({ tabs, engine: {} })
  const no = await h({ op: 'tab-close', tab: 't1' })
  assert.deepEqual([no.ok, no.code, no.error], [false, 'usage', HUMAN_TAB('t1')])
  await h({ op: 'space-create', name: 'w' })
  assert.equal((await h({ op: 'tab-adopt', tab: 't1', space: 's1' })).ok, true)
  const fin = await h({ op: 'space-finish', space: 's1' })
  assert.deepEqual(fin.data, { space: 's1', closed: ['t2'], kept: [], returned: ['t1'] })
  assert.deepEqual(tabs.closed, ['t2'])
  assert.equal(tabs.get('t1').openedBy, 'human')
})

test('release 는 닫지 않고 사람에게, 남의 공간 탭·없는 공간·남길 탭 틀림은 거절', async () => {
  const tabs = fakeTabs()
  const h = createHandler({ tabs, engine: {} })
  await h({ op: 'space-create', name: 'A' })
  await h({ op: 'space-create', name: 'B' })
  assert.match((await h({ op: 'tab-adopt', tab: 't1', space: 's2' })).error, /다른 작업 공간\(s1\)/)
  assert.match((await h({ op: 'space-finish', space: 's1', keep: ['t2'] })).error, /작업 공간 s1 의 탭이 아닙니다/)
  assert.match((await h({ op: 'space-finish', space: 's9' })).error, /작업 공간 s9 가 없습니다/)
  assert.match((await h({ op: 'tab-create', space: 's9' })).error, /작업 공간 s9 가 없습니다/)
  assert.deepEqual((await h({ op: 'tab-release', tab: 't2' })).data, { tab: 't2', released: true })
  assert.equal(tabs.closed.length, 0)
  assert.match((await h({ op: 'space-handoff', space: 's1' })).error, /다음 판/)
})
