// 앱 없이 처리기에 가짜 답을 넣어 본다. 값 글자는 이 파일 안의 가짜 글자.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'
const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
const LS = 'FAKE-storage-VALUE-5544eeff'
const mk = (engine, cookies = []) => createHandler({ tabs: { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], cookieValuesOf: async () => cookies, allCookieValues: async () => cookies, takeReceipt: () => ({ popups: [] }) }, engine: { run: async (id, ep, args) => engine(args) }, settleMs: 0 })
const run = (h, args) => h({ op: 'run', tab: 't1', args })

test('must: localStorage 에 키 이름 key 와 value 가 둘 다 있으면 다른 항목 값이 그대로 나온다 (storage local 목록)', async () => {
  // 실제 엔진 답 꼴: { data: { data: { 키: 값 … } } }
  const h = mk(() => ({ success: true, data: { data: { key: 'k1', prefs: LS, value: 'v1' } } }))
  const r = await run(h, ['storage', 'local'])
  assert.equal(JSON.stringify(r).split(LS).length - 1, 0, '저장소 값 글자 0회여야 함')
})

test('nice: 쿠키 값이 흔한 낱말(dashboard)이면 평상시 쪽 글이 망가진다', async () => {
  const h = mk(() => ({ success: true, data: { text: 'dashboard 화면' } }), ['dashboard'])
  const r = await run(h, ['get', 'text', 'h1'])
  assert.equal(r.data.text, 'dashboard 화면')
})
