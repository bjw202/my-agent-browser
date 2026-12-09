// M11-2: --index 로 고른 뒤 골라진 순번이 다르면 select_mismatch 오류(같은 값 항목이 겹칠 때)
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49263/${'f'.repeat(64)}`
const OPTS = [{ i: 0, value: 'x', text: 'One', disabled: false }, { i: 1, value: 'x', text: 'Two', disabled: false }, { i: 2, value: 'y', text: 'Three', disabled: false }]
test('나: --index 뒤 골라진 순번이 다르면 select_mismatch, 같으면 성공', async () => {
  for (const [picked, ok] of [[0, false], [1, true]]) {
    const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [],
      selectOptionsOf: async () => ({ n: 1, total: 3, selectedIndex: picked, items: OPTS }) }
    const h = createHandler({ tabs, engine: { run: async () => ({ success: true, data: {} }), killDaemon: async () => {} }, settleMs: 0 })
    const r = await h({ op: 'run', tab: 't1', args: ['select', '#d', '--index', '1'] })
    assert.equal(r.ok, ok, JSON.stringify(r))
    if (!ok) { assert.equal(r.code, 'select_mismatch'); assert.match(r.error, /순번은 0/) }
  }
})
