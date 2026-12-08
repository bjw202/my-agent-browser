// M8-5-fix: 가짜 탭·엔진. 엔진이 한참 뒤에 성공/실패로 답해도 막힘 신호가 먼저 오면 곧바로 leave_blocked, 엔진 줄은 데몬 끝내기로 푼다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49221/${'e'.repeat(64)}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function fake({ signalAfter, engineMs, engineOk, commitOnSignal = false }) {
  const st = { leave: 0, commits: 0, killed: 0 }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [],
    urlOf: () => 'http://127.0.0.1:9/leave', isLoading: () => false, mainNavigatingOf: () => false, navStartCountOf: () => 1, stopLoading: () => false,
    leaveBlockCountOf: () => st.leave, commitCountOf: () => st.commits,
    takeReceipt: () => ({ popups: [], downloads: [] }),
  }
  const engine = {
    run: async (id, ep, args) => {
      if (signalAfter !== undefined) setTimeout(() => { st.leave++; if (commitOnSignal) st.commits++ }, signalAfter)
      await sleep(engineMs)
      return engineOk ? { success: true, data: { url: 'x' } } : { success: false, data: null, error: 'Timed out' }
    },
    killDaemon: async () => { st.killed++ },
  }
  return { h: createHandler({ tabs, engine, settleMs: 0 }), st }
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })

test('엔진이 5초 걸려도 신호가 150ms 에 오면 1초 안 leave_blocked 이고 그 탭 데몬을 끝낸다', async () => {
  for (const cmd of ['reload', 'back', 'forward']) {
    const { h, st } = fake({ signalAfter: 150, engineMs: 5000, engineOk: false })
    const t0 = Date.now()
    const r = await run(h, [cmd])
    assert.ok(Date.now() - t0 < 1500)
    assert.equal(r.code, 'leave_blocked', JSON.stringify(r))
    assert.equal(st.killed, 1)
  }
})
test('엔진이 성공으로 먼저 돌아와도 신호가 늘고 새 문서가 안 섰으면 leave_blocked', async () => {
  const { h } = fake({ signalAfter: 10, engineMs: 100, engineOk: true })
  const r = await run(h, ['back'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'leave_blocked', JSON.stringify(r))
})
test('신호가 없으면 엔진 성공 답 그대로, 새 문서가 섰으면 막힘 아님', async () => {
  assert.equal((await run(fake({ engineMs: 50, engineOk: true }).h, ['reload'])).ok, true)
  const r = await run(fake({ signalAfter: 10, engineMs: 100, engineOk: true, commitOnSignal: true }).h, ['back'])
  assert.equal(r.ok, true, JSON.stringify(r))
})
test('click: 신호가 늘면 성공 답 그대로 + receipt.leaveBlocked, 아니면 없음', async () => {
  const a = await run(fake({ signalAfter: 10, engineMs: 100, engineOk: true }).h, ['click', '#lk'])
  assert.equal(a.ok, true)
  assert.equal(a.data.receipt?.leaveBlocked, true, JSON.stringify(a))
  const b = await run(fake({ engineMs: 50, engineOk: true }).h, ['click', '#lk'])
  assert.equal(b.ok, true)
  assert.equal(b.data.receipt?.leaveBlocked, undefined)
})
