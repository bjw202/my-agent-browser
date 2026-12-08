// M2-2 확인 must: `download` 의 누르기가 실패하면 걸어 둔 저장 경로를 바로 풀어야 한다.
// 남아 있으면 그 탭의 다음 평범한 click 내려받기가 몰래 그 경로로 저장되고 영수증에도 안 나온다.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { attachDownloads } from '../src/main/downloads.mjs'

const ENDPOINT = `ws://127.0.0.1:49222/${'c'.repeat(64)}`

test('download 누르기가 실패하면 걸어 둔 경로가 풀리고, 다음 click 내려받기는 영수증으로 간다', async () => {
  const tab = { pendingDownload: null, downloads: [] }
  const wc = {}
  const tabs = {
    get: (id) => (id === 't1' ? tab : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    dialogOf: () => null,
    urlOf: () => 'https://a/',
    tabOfContents: (w) => (w === wc ? tab : null),
    takeReceipt: () => {
      const downloads = tab.downloads.splice(0)
      return { downloads }
    },
    armDownload: (_id, path, _t) =>
      new Promise((resolve) => {
        tab.pendingDownload = { path, resolve }
      }),
    disarmDownload: () => {
      const p = tab.pendingDownload
      tab.pendingDownload = null
      p?.resolve(null)
    },
  }
  const session = new EventEmitter()
  attachDownloads(session, tabs, '/tmp/mab-m22-dl')
  const engine = { run: async (_id, _ep, args) => (args[1] === '#nope' ? { success: false, error: 'Element not found: #nope' } : { success: true, data: {} }) }
  const handle = createHandler({ tabs, engine, settleMs: 0 })

  const bad = await handle({ op: 'run', tab: 't1', args: ['download', '#nope', '/tmp/mab-m22-x/stale.png'] })
  assert.equal(bad.ok, false)
  assert.equal(tab.pendingDownload, null, '실패한 download 의 경로가 남아 있다')

  // 그 뒤 평범한 click 이 내려받기를 부른다
  const item = new EventEmitter()
  item.getFilename = () => 'some-file.txt'
  item.setSavePath = (p) => (item.savePath = p)
  item.getReceivedBytes = () => 3
  item.cancel = () => {}
  session.emit('will-download', {}, item, wc)
  assert.doesNotMatch(item.savePath, /stale\.png$/, '평범한 내려받기가 실패한 download 경로로 저장됐다')
  item.emit('done', {}, 'completed')
  const r = await handle({ op: 'run', tab: 't1', args: ['click', 'a.file'] })
  assert.equal(r.ok, true)
  assert.equal(r.data?.receipt?.downloads?.[0]?.file, 'some-file.txt', '영수증에 내려받기가 없다')
})

test('wait --url 에 주소를 빠뜨리면 옵션을 주소로 쓰지 않고 쓰는 법 한 줄 (M2-2 확인 nice)', async () => {
  const tabs = { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'https://a/', isLoading: () => false }
  const calls = []
  const handle = createHandler({ tabs, engine: { run: async (...a) => (calls.push(a), { success: true }) }, settleMs: 0 })
  const r = await handle({ op: 'run', tab: 't1', args: ['wait', '--url', '--timeout', '2000'] })
  assert.deepEqual([r.ok, r.code], [false, 'usage'])
  assert.equal(calls.length, 0)
})
