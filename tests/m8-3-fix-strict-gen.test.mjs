// M8-3 고침: 로그인한 탭(strict)은 기다리는 사이 세대가 오르면 기준을 옮기지 않고 곧바로 doc_changed.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

test('로그인한 탭은 기다리는 사이 세대가 오르면 doc_changed, 엔진 호출 0', async () => {
  let gen = 1
  const calls = []
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => 'ws://127.0.0.1:9/x',
    list: () => [],
    urlOf: () => 'http://127.0.0.1:9/p',
    strictOf: () => true,
    docGenOf: () => gen,
    elementProbe: async (id, sel, { begin } = {}) => ({ count: 0, quietMs: 0 }),
  }
  const engine = { run: (id, ep, args) => (calls.push(args), Promise.resolve({ success: true, data: {} })) }
  const handle = createHandler({ tabs, engine, settleMs: 0, quietMs: 5000 })
  setTimeout(() => gen++, 300)
  const r = await handle({ op: 'run', tab: 't1', args: ['get', 'text', '#nope'] })
  assert.equal(r.code, 'doc_changed', JSON.stringify(r))
  assert.equal(calls.length, 0)
})
