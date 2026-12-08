// M3-1 확인 must 재현(복사): 받아 쓴 사람 탭의 새 창은 finish 때 닫힘, finish --keep 사람 탭은 사람 탭 문구, --keep 공백 꼴 거절, 탭 줄 '알 수 없음'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { parseArgs } from '../src/cli/mab.mjs'

function fakeTabs() {
  const tabs = new Map(); let n = 1; const closed = []
  return {
    async create({ url, owner = null, space = null, openedBy = 'agent', opener = null }) { const t = { id: `t${n++}`, url, owner, space, openedBy, ...(opener ? { opener } : {}) }; tabs.set(t.id, t); return { ...t } },
    async close(id) { closed.push(id); return tabs.delete(id) },
    list: () => [...tabs.values()].map((t) => ({ ...t })), get: (id) => tabs.get(id) ?? null,
    assign(id, f) { Object.assign(tabs.get(id), f); return true }, endpointOf: () => null, closed,
  }
}

test('채택한 사람 탭이 연 새 창(TabManager 가 openedBy 를 물려줌)도 finish 때 닫힌다', async () => {
  const tabs = fakeTabs(); await tabs.create({ url: 'x', openedBy: 'human' })
  const h = createHandler({ tabs, engine: {} })
  await h({ op: 'space-create', name: 'w' }); await h({ op: 'tab-adopt', tab: 't1', space: 's1' })
  await tabs.create({ url: 'p', owner: 'w', space: 's1', openedBy: 'human', opener: 't1' }) // tabs.mjs setWindowOpenHandler 가 만드는 꼴
  const fin = await h({ op: 'space-finish', space: 's1' })
  assert.deepEqual(tabs.closed.sort(), ['t2', 't3'], JSON.stringify(fin))
})

test('finish --keep <사람 탭> 은 "사람 탭입니다 … mab tab adopt" 한 줄로 거절', async () => {
  const tabs = fakeTabs(); await tabs.create({ url: 'x', openedBy: 'human' })
  const h = createHandler({ tabs, engine: {} })
  await h({ op: 'space-create', name: 'w' })
  const r = await h({ op: 'space-finish', space: 's1', keep: ['t1'] })
  assert.match(r.error, /사람 탭/)
})

test('--keep t3 t4 (공백) 로 적으면 t4 를 말없이 닫지 않는다(오류이거나 둘 다 남김)', () => {
  const p = parseArgs(['space', 'finish', 's1', '--keep', 't3', 't4'])
  assert.ok(p.error || (p.req.keep.includes('t3') && p.req.keep.includes('t4')), JSON.stringify(p))
})

test('탭 줄: 주인 없는 에이전트 탭도 "알 수 없음" 이 보인다', () => {
  assert.match(fs.readFileSync(new URL('../src/main/tabbar.js', import.meta.url), 'utf8'), /알 수 없음/)
})
