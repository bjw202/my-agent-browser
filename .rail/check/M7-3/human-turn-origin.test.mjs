// 시험 모드 앱이어도 127.0.0.1 밖 쪽에서 도우미 표지가 사람 차례를 통과하는지 본다(통과하면 이 시험이 실패한다).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49250/${'e'.repeat(64)}`
test('127.0.0.1 밖 쪽의 사람 차례 탭: 도우미 표지 click 도 엔진 전에 거절돼야 한다', async () => {
  const calls = []
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'https://the-internet.herokuapp.com/login', takeReceipt: () => ({}),
    passwordInfo: async () => ({ count: 0, values: [], focused: false }),
    humanTurnOf: () => ({ kind: 'basicAuth' }),
    humanDone: async () => ({ released: true }),
    helperOriginOf: () => 'https://the-internet.herokuapp.com/login',
  }
  const h = createHandler({ tabs, engine: { run: async (...a) => (calls.push(a), { success: true, data: {} }) }, settleMs: 0, testMode: true })
  const r = await h({ op: 'run', tab: 't1', args: ['click', '#x'], helper: true })
  assert.equal(r.ok, false, `사람 차례 통과가 밖 쪽에서 열림: ${JSON.stringify(r).slice(0, 120)}`)
  const d = await h({ op: 'human-done', tab: 't1', helper: true })
  assert.equal(d.ok, false, '밖 쪽 탭의 human-done 도우미도 거절돼야 함')
})
