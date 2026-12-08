// 2판 합치기 전 Codex 리뷰 must 재현: finish 도중 돌려준 탭·새 탭, --keep 빈 값, download 누르기의 대화 상자,
// 저장 폴더를 못 만드는 내려받기, 겹친 download.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { attachDownloads } from '../src/main/downloads.mjs'
import { parseArgs } from '../src/cli/mab.mjs'

const ENDPOINT = `ws://127.0.0.1:49222/${'e'.repeat(64)}`

function slowTabs() {
  const tabs = new Map(); let n = 1; const closed = []
  let open
  const gate = new Promise((r) => (open = r))
  return {
    async create({ url, owner = null, space = null, openedBy = 'agent' }) { const t = { id: `t${n++}`, url, owner, space, openedBy }; tabs.set(t.id, t); return { ...t } },
    async close(id) { tabs.delete(id); closed.push(id); await gate }, // 데몬 정리를 기다리는 동안
    list: () => [...tabs.values()].map((t) => ({ ...t })), get: (id) => tabs.get(id) ?? null,
    assign(id, f) { Object.assign(tabs.get(id), f); return true }, endpointOf: () => null, closed, open,
  }
}

test('finish 가 닫기를 기다리는 동안 release 한 탭은 닫지 않고, 그 작업 공간에 새 탭을 만들 수 없다', async () => {
  const tabs = slowTabs()
  const h = createHandler({ tabs, engine: {} })
  await h({ op: 'space-create', name: 'w' })
  await h({ op: 'tab-create', space: 's1' })
  const fin = h({ op: 'space-finish', space: 's1' })
  await new Promise((r) => setTimeout(r, 10))
  const rel = await h({ op: 'tab-release', tab: 't2' })
  assert.equal(rel.ok, true, JSON.stringify(rel))
  const made = await h({ op: 'tab-create', space: 's1' })
  assert.equal(made.ok, false, '끝나는 작업 공간에 새 탭이 생겼다')
  tabs.open()
  const r = await fin
  assert.deepEqual(tabs.closed, ['t1'], JSON.stringify(r))
  assert.equal(tabs.get('t2').openedBy, 'human')
})

test('--keep 값을 빠뜨리거나 쉼표만 적으면 모두 닫지 않고 거절한다', () => {
  for (const argv of [['space', 'finish', 's1', '--keep'], ['space', 'finish', 's1', '--keep', ',']]) {
    const p = parseArgs(argv)
    assert.ok(p.error, JSON.stringify(p))
  }
  assert.deepEqual(parseArgs(['space', 'finish', 's1']).req.keep, [])
})

function dlFake({ engineRun, pending = null } = {}) {
  const state = { dialog: null, disarmed: 0, armed: 0 }
  const tab = { pendingDownload: pending }
  const tabs = {
    get: (id) => (id === 't1' ? tab : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    dialogOf: () => state.dialog,
    urlOf: () => 'https://a/',
    isLoading: () => false,
    takeReceipt: () => ({}),
    armDownload: () => (state.armed++, new Promise(() => {})),
    disarmDownload: () => state.disarmed++,
  }
  const engine = { run: async (_id, _ep, args) => (engineRun ? engineRun(args, state) : { success: true, data: {} }) }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), state }
}

test('download 의 누르기에서 대화 상자가 뜨면 엔진 시간 제한까지 기다리지 않고 경로를 풀고 알린다', async () => {
  const { handle, state } = dlFake({
    engineRun: (_args, st) => {
      setTimeout(() => (st.dialog = { type: 'confirm', message: 'Sure?' }), 100)
      return new Promise((r) => setTimeout(() => r({ success: false, error: 'timeout', timedOut: 30000 }), 5000))
    },
  })
  const t0 = Date.now()
  const r = await handle({ op: 'run', tab: 't1', args: ['download', '#a', '/tmp/mab-codex-x/a.txt'] })
  assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0}ms 걸림`)
  assert.equal(r.ok, false)
  assert.match(r.error, /대화 상자/)
  assert.equal(state.disarmed, 1)
})

test('같은 탭에 앞 download 가 기다리는 중이면 뒤 download 는 걸지 않고 거절한다', async () => {
  const { handle, state } = dlFake({ pending: { path: '/tmp/a', resolve: () => {} } })
  const r = await handle({ op: 'run', tab: 't1', args: ['download', '#a', '/tmp/mab-codex-x/b.txt'] })
  assert.equal(r.ok, false)
  assert.equal(state.armed, 0, '앞 약속을 덮었다')
})

test('저장 폴더를 만들 수 없는 내려받기는 신호 처리기에서 던지지 않고 곧바로 실패로 답한다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-codex-'))
  const file = path.join(dir, 'file')
  fs.writeFileSync(file, 'x')
  let got = null
  const tab = { pendingDownload: { path: path.join(file, 'sub', 'a.txt'), resolve: (rec) => (got = rec) }, downloads: [] }
  const wc = {}
  const session = new EventEmitter()
  attachDownloads(session, { tabOfContents: (w) => (w === wc ? tab : null) }, dir)
  let cancelled = false
  const item = { getFilename: () => 'a.txt', cancel: () => (cancelled = true), setSavePath: () => {}, once: () => {}, getReceivedBytes: () => 0 }
  assert.doesNotThrow(() => session.emit('will-download', {}, item, wc))
  assert.equal(cancelled, true)
  assert.equal(got?.state, 'failed')
  assert.equal(tab.pendingDownload, null)
  fs.rmSync(dir, { recursive: true, force: true })
})
