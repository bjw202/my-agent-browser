// M12-3 확인: 설명 글에 자르기 표지 글자()를 끼우면 관문이 비밀 값을 못 알아보고, 자른 뒤 값이 다시 붙어 새는지 / 80자 한도를 넘는지.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'a'.repeat(64)}`
function fake() {
  const tabs = Object.assign(new EventEmitter(), { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [{ id: 't1' }], takeReceipt: () => ({ popups: [] }), cookieValuesOf: async () => [], allCookieValues: async () => [], strictOf: () => false, humanTurnOf: () => null, lastSecretsOf: () => ['zzpw-77'], passwordInfo: async () => ({ count: 0, values: [], frames: [[]], focused: false }) })
  const engine = { run: async () => ({ success: true, data: { clicked: true } }) }
  const seen = []
  tabs.on('label', (l) => seen.push(l))
  return { seen, handle: createHandler({ tabs, engine, settleMs: 0, testMode: true }) }
}
const run = (h, label) => h({ op: 'run', tab: 't1', args: ['click', '#b'], label })
test('표지 글자로 쪼갠 비밀번호도 설명에 새지 않는다', async () => {
  const s = fake()
  await run(s.handle, 'x zzpw-77 끝')
  const t = s.seen[0]?.text ?? ''
  assert.ok(!t.includes('zzpw-77'), `새어 나감: ${JSON.stringify(t)}`)
})
test('표지 글자를 끼워도 80자를 넘지 않는다', async () => {
  const s = fake()
  await run(s.handle, 'a' + '가'.repeat(300))
  assert.ok([...(s.seen[0]?.text ?? '')].length <= 81, String([...(s.seen[0]?.text ?? '')].length))
})
