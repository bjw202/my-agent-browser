// M2 리허설: `mab skill` 이 알려 주는 text= 선택자는 한 줄 명령에서도 돼야 한다(mab js 만 되던 것).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler, textSelector } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49222/${'e'.repeat(64)}`

test('한 줄 click·fill 의 text= 는 엔진의 find text 로 바뀌고, 바뀐 인자로 막기 검사를 한다', async () => {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'https://a/' }
  const handle = createHandler({ tabs, engine: { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }, settleMs: 0 })
  assert.equal((await handle({ op: 'run', tab: 't1', args: ['click', 'text=Click for JS Confirm'] })).ok, true)
  assert.equal((await handle({ op: 'run', tab: 't1', args: ['fill', 'text="Name"', 'Kim'] })).ok, true)
  assert.deepEqual(calls, [['find', 'text', 'Click for JS Confirm', 'click'], ['find', 'text', 'Name', 'fill', 'Kim']])
  const bad = await handle({ op: 'run', tab: 't1', args: ['click', 'text=x', '--cdp', '9222'] })
  assert.deepEqual([bad.ok, bad.code], [false, 'usage'])
  assert.equal(calls.length, 2)
  assert.deepEqual(textSelector(['get', 'text', 'text=x']), ['get', 'text', 'text=x'])
})
