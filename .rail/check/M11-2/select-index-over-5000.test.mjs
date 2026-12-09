// M11-2-check must: <select> 항목이 5000개를 넘을 때 5000번 이후 순번(--index)은 항목이 있는데도 앱 안 예외("예상 밖 오류")로 죽는다.
// 앱은 항목을 앞 5000개만 읽는데(selectOptionsOf limit 상한) total 은 전체 수라, idx < total 인데 items[idx] 가 없어 it.value 에서 TypeError.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49263/${'f'.repeat(64)}`
test('항목 6000개 select 의 --index 5500 은 예외로 죽지 않고 코드 있는 답을 준다', async () => {
  const items = Array.from({ length: 5000 }, (_, i) => ({ i, value: `v${i}`, text: `Item${i}`, disabled: false }))
  const sent = []
  const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [],
    selectOptionsOf: async () => ({ n: 1, total: 6000, selectedIndex: 0, items }) }
  const h = createHandler({ tabs, engine: { run: async (...a) => { sent.push(a); return { success: true, data: {} } }, killDaemon: async () => {} }, settleMs: 0 })
  let r
  try { r = await h({ op: 'run', tab: 't1', args: ['select', '#big', '--index', '5500'] }) } catch (e) { r = { threw: String(e) } }
  assert.ok(!r.threw, `예외: ${r.threw}`)
  assert.ok(r.code, `오류 코드 없음: ${JSON.stringify(r)}`)
})
