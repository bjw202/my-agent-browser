// M3-5 리뷰: 사람 탭이 연 새 창(opener 있음)을 받아 쓴 뒤 finish 해도 사람에게 돌려준다, waitFor 의 state 는 막힌 --state 를 쓰지 않는다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { makeApi } from '../src/cli/script.mjs'

function fakeTabs() {
  const tabs = new Map(); let n = 1; const closed = []
  return {
    async create({ url, owner = null, space = null, openedBy = 'agent', opener = null }) { const t = { id: `t${n++}`, url, owner, space, openedBy, ...(opener ? { opener } : {}) }; tabs.set(t.id, t); return { ...t } },
    async close(id) { closed.push(id); return tabs.delete(id) },
    list: () => [...tabs.values()].map((t) => ({ ...t })), get: (id) => tabs.get(id) ?? null,
    assign(id, f) { Object.assign(tabs.get(id), f); return true }, endpointOf: () => null, closed,
  }
}

test('사람 탭이 연 새 창(사람 탭, opener 있음)을 받아 쓴 뒤 finish 하면 닫지 않고 돌려준다', async () => {
  const tabs = fakeTabs()
  await tabs.create({ url: 'h', openedBy: 'human' }) // t1 사람 탭
  await tabs.create({ url: 'p', openedBy: 'human', opener: 't1' }) // t2 사람 탭이 연 새 창
  const h = createHandler({ tabs, engine: {} })
  await h({ op: 'space-create', name: 'x' }) // t3
  assert.equal((await h({ op: 'tab-adopt', tab: 't2', space: 's1' })).ok, true)
  const fin = await h({ op: 'space-finish', space: 's1' })
  assert.deepEqual(fin.data.returned, ['t2'], JSON.stringify(fin))
  assert.deepEqual(tabs.closed, ['t3'])
})

test('finish --keep 으로 돌려준 새 창 탭을 다음 작업 공간이 받아 쓰고 finish 해도 돌려준다', async () => {
  const tabs = fakeTabs()
  const h = createHandler({ tabs, engine: {} })
  await h({ op: 'space-create', name: 'a' }) // t1
  await tabs.create({ url: 'p', owner: 'a', space: 's1', openedBy: 'agent', opener: 't1' }) // t2 새 창
  await h({ op: 'space-finish', space: 's1', keep: ['t2'] })
  await h({ op: 'space-create', name: 'b' }) // t3, s2
  await h({ op: 'tab-adopt', tab: 't2', space: 's2' })
  const fin = await h({ op: 'space-finish', space: 's2' })
  assert.deepEqual(fin.data.returned, ['t2'], JSON.stringify(fin))
})

test('waitFor(sel, { state: "hidden" }) 은 막힌 --state 없이 함수 기다리기로 간다', async () => {
  const sent = []
  const api = makeApi({ send: async (req) => (sent.push(req), { ok: true, data: {} }) })
  await api.tab('t1').waitFor('#spinner', { state: 'hidden', timeout: 3000 })
  await api.tab('t1').waitFor('#done')
  assert.ok(!sent[0].args.includes('--state'), JSON.stringify(sent[0].args))
  assert.deepEqual(sent[0].args.slice(0, 2), ['wait', '--fn'])
  assert.match(sent[0].args[2], /#spinner/)
  assert.deepEqual(sent[1].args, ['wait', '#done'])
})
