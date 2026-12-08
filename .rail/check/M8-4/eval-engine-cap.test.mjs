// 재현: eval --timeout 이 엔진 상한(30초)보다 길면 엔진이 먼저 timedOut 으로 끝나 앱이 쪽 코드를 끊지 않는다(탭이 계속 바쁨).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

test('엔진이 먼저 timedOut 으로 끝나도 끝나지 않던 eval 은 끊고 eval_timeout·late 로 답한다', async () => {
  let terminates = 0
  const ep = `ws://127.0.0.1:49241/${'e'.repeat(64)}`
  const tabs = {
    get: () => ({}), endpointOf: () => ep, list: () => [], urlOf: () => 'http://127.0.0.1:9/a', dialogOf: () => null,
    passwordInfo: async () => ({ count: 0, values: [], frames: [[]], focused: false }),
    terminateScript: async () => { terminates++; return true },
  }
  const engine = { run: async () => ({ success: false, data: null, error: '30초 안에 끝나지 않았습니다', timedOut: 30000 }), killDaemon: async () => true }
  const h = createHandler({ tabs, engine, settleMs: 0 })
  const r = await h({ op: 'run', tab: 't1', args: ['eval', 'while(true){}', '--timeout', '45000'] })
  assert.equal(r.code, 'eval_timeout', JSON.stringify(r))
  assert.equal(r.late, true)
  assert.ok(terminates >= 1, '쪽 코드를 끊지 않아 탭이 계속 바쁨')
})
