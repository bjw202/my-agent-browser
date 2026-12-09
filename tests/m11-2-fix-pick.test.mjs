// M11-2-fix: --index 가 disabled 항목이거나 같은 값이 겹친 항목이면 엔진에 보내지 않고 code 있는 오류. 5000개 너머 순번은 직접 읽은 항목(at)으로 고른다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49263/${'f'.repeat(64)}`
const mk = (rd) => {
  const sent = []
  const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [], selectOptionsOf: async () => rd }
  const h = createHandler({ tabs, engine: { run: async (...a) => { sent.push(a); return { success: true, data: {} } }, killDaemon: async () => {} }, settleMs: 0 })
  return { h, sent }
}
const selects = (sent) => sent.filter((a) => JSON.stringify(a).includes('"select"')).length
test('disabled 순번은 엔진 select 0회, code 있음', async () => {
  const { h, sent } = mk({ n: 1, total: 2, selectedIndex: 0, items: [{ i: 0, value: 'a', text: 'A', disabled: false }, { i: 1, value: 'b', text: 'B', disabled: true }] })
  const r = await h({ op: 'run', tab: 't1', args: ['select', '#s', '--index', '1'] })
  assert.equal(r.ok, false); assert.ok(r.code, JSON.stringify(r)); assert.equal(selects(sent), 0)
})
test('5000개 너머 순번은 직접 읽은 항목으로 골라 엔진에 그 값이 간다', async () => {
  const { h, sent } = mk({ n: 1, total: 6000, selectedIndex: 5500, items: [], at: { i: 5500, value: 'v5500', text: 'T', disabled: false, dup: 1 } })
  const r = await h({ op: 'run', tab: 't1', args: ['select', '#s', '--index', '5500'] })
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(selects(sent), 1)
  assert.ok(JSON.stringify(sent).includes('v5500'))
})
test('5000개 너머 disabled·겹침 순번도 엔진 select 0회', async () => {
  for (const at of [{ i: 5500, value: 'v', text: 'T', disabled: true, dup: 1 }, { i: 5500, value: 'v', text: 'T', disabled: false, dup: 2 }]) {
    const { h, sent } = mk({ n: 1, total: 6000, selectedIndex: 0, items: [], at })
    const r = await h({ op: 'run', tab: 't1', args: ['select', '#s', '--index', '5500'] })
    assert.equal(r.ok, false); assert.ok(r.code, JSON.stringify(r)); assert.equal(selects(sent), 0)
  }
})
test('겹친 값 순번(실제 탭의 at.dup>1)은 보내지 않고 code 있음', async () => {
  const { h, sent } = mk({ n: 1, total: 3, selectedIndex: 0, items: [{ i: 0, value: 'x', text: 'One', disabled: false }, { i: 1, value: 'x', text: 'Two', disabled: false }], at: { i: 1, value: 'x', text: 'Two', disabled: false, dup: 2 } })
  const r = await h({ op: 'run', tab: 't1', args: ['select', '#d', '--index', '1'] })
  assert.equal(r.ok, false); assert.equal(r.code, 'select_mismatch'); assert.equal(selects(sent), 0)
})
