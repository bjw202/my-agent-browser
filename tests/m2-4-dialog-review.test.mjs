// M2-4 리뷰: 대화 상자는 앱이 그 탭 디버거로 바로 풀고(엔진은 대화 상자가 뜬 쪽에 붙지 못함),
// 엔진 명령 도중 뜬 대화 상자는 시간 제한까지 기다리지 않으며, 내려받기 상대 경로는 부른 쪽 폴더로 푼다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49222/${'d'.repeat(64)}`

function fake({ engineRun } = {}) {
  const state = { dialog: null, handled: [], calls: [], armed: null, url: 'https://a/' }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    dialogOf: () => state.dialog,
    urlOf: () => state.url,
    isLoading: () => false,
    takeReceipt: () => ({}),
    handleDialog: async (id, accept, text) => (state.handled.push([id, accept, text]), (state.dialog = null), true),
    armDownload: (id, p) => ((state.armed = p), Promise.resolve({ state: 'completed', path: p, file: 'f', size: 1 })),
    disarmDownload: () => {},
  }
  const engine = { run: async (id, ep, args) => (state.calls.push(args), engineRun ? engineRun(args, state) : { success: true, data: {} }) }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), state }
}

test('dialog accept·dismiss·status 는 엔진을 부르지 않고 앱이 바로 푼다', async () => {
  const { handle, state } = fake()
  state.dialog = { type: 'confirm', message: 'Sure?' }
  const st = await handle({ op: 'run', tab: 't1', args: ['dialog', 'status'] })
  assert.equal(st.data.hasDialog, true)
  const r = await handle({ op: 'run', tab: 't1', args: ['dialog', 'accept'] })
  assert.equal(r.ok, true)
  assert.deepEqual(state.handled, [['t1', true, undefined]])
  state.dialog = { type: 'alert', message: 'x' }
  await handle({ op: 'run', tab: 't1', args: ['dialog', 'dismiss'] })
  assert.deepEqual(state.handled[1], ['t1', false, undefined])
  assert.equal(state.calls.length, 0, '엔진을 불렀다')
})

test('엔진 명령 도중 대화 상자가 뜨면 시간 제한까지 기다리지 않고 영수증에 dialog 를 담아 돌아온다', async () => {
  const { handle } = fake({
    engineRun: (args, state) => {
      setTimeout(() => (state.dialog = { type: 'alert', message: 'sync' }), 100)
      return new Promise((r) => setTimeout(() => r({ success: false, error: 'timeout', timedOut: 30000 }), 5000))
    },
  })
  const t0 = Date.now()
  const r = await handle({ op: 'run', tab: 't1', args: ['eval', "alert('sync')"] })
  assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0}ms 걸림`)
  assert.equal(r.ok, true)
  assert.deepEqual(r.data.receipt.dialog, { type: 'alert', message: 'sync' })
})

test('wait --url 이 대화 상자로 끝나면 대화 상자 안내 한 줄', async () => {
  const { handle, state } = fake()
  setTimeout(() => (state.dialog = { type: 'alert', message: 'mid' }), 100)
  const r = await handle({ op: 'run', tab: 't1', args: ['wait', '--url', '**/page/9/', '--timeout', '5000'] })
  assert.equal(r.ok, false)
  assert.match(r.error, /대화 상자가 떠 있습니다 \(alert "mid"\)/)
})

test('download 의 상대 경로는 부른 쪽 폴더로 풀고, 폴더를 모르면 거절한다', async () => {
  const { handle, state } = fake()
  const r = await handle({ op: 'run', tab: 't1', cwd: '/tmp/somewhere', args: ['download', 'a.f', 'x/rel.txt'] })
  assert.equal(r.ok, true)
  assert.equal(state.armed, '/tmp/somewhere/x/rel.txt')
  const bad = await handle({ op: 'run', tab: 't1', args: ['download', 'a.f', 'rel.txt'] })
  assert.deepEqual([bad.ok, bad.code], [false, 'usage'])
})
