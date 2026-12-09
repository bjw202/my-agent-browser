// M11-3-fix: 파일 고르기 가로채기 탭 쪽 약속 — 켜기 약속 하나 공유(동시 begin), 켜는 도중 끝나도 켠 채 안 남음, pick 이 가져간 신호는 다른 명령이 no_file 로 오인하지 않음. 가짜 electron(진짜 TabManager).
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m113fNewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return "ws://127.0.0.1:49241/" + "b".repeat(64) } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
import { EventEmitter } from 'node:events'
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })

let cur // 마지막으로 만든 가짜 탭 { wc, dbg, sent }
globalThis.__m113fNewView = () => {
  const frame = { processId: 1, routingId: 1, url: 'http://127.0.0.1:9/x', frames: [], executeJavaScript: () => Promise.resolve([]) }
  const sent = []
  const dbg = Object.assign(new EventEmitter(), {
    isAttached: () => true,
    sendCommand: async (m, p) => { sent.push([m, p?.enabled]); return { documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] } },
  })
  const ee = new EventEmitter()
  ee.setMaxListeners(0)
  const wc = Object.assign(ee, { id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: dbg, mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 't', loadURL: async () => {} })
  const wcp = new Proxy(wc, { get: (t, k) => (k in t ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : k === 'then' ? undefined : () => {}) })
  cur = { wc, dbg, sent }
  return loose({ webContents: wcp })
}
const { TabManager } = await import('../src/main/tabs.mjs?m113f')

async function makeTabs() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  const logs = []
  tabs.log = (m) => logs.push(String(m))
  const info = await tabs.create({ url: 'about:blank' })
  return { tabs, id: info.id, t: cur, logs }
}
const states = (t) => t.sent.filter((x) => x[0] === 'Page.setInterceptFileChooserDialog').map((x) => x[1])
const open = (t, n = 7) => t.dbg.emit('message', {}, 'Page.fileChooserOpened', { backendNodeId: n, mode: 'selectSingle' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('동시에 두 명령이 begin 해도 켜기·message 리스너는 한 번만 붙고, 모두 끝나야 꺼진다', async () => {
  const { tabs, id, t } = await makeTabs()
  const base = t.dbg.listenerCount('message') // 탭 관리자가 이미 붙인 듣개
  const [a, b] = await Promise.all([tabs.chooserBegin(id), tabs.chooserBegin(id)])
  assert.deepEqual(states(t), [true], '켜기 한 번')
  assert.equal(t.dbg.listenerCount('message'), base + 1, 'message 리스너 한 번')
  open(t)
  assert.equal((await tabs.chooserEnd(id, a, 0)).length, 1)
  assert.deepEqual(states(t), [true], '겹친 명령이 남아 있으면 안 꺼진다')
  await tabs.chooserEnd(id, b, 0)
  assert.deepEqual(states(t), [true, false])
  assert.equal(t.dbg.listenerCount('message'), base)
})

test('켜는 도중에 끝난 명령도 켠 채 남기지 않는다', async () => {
  const { tabs, id, t } = await makeTabs()
  const orig = t.dbg.sendCommand
  t.dbg.sendCommand = (m, p) => (p?.enabled === true ? sleep(30).then(() => orig(m, p)) : orig(m, p))
  const a = tabs.chooserBegin(id)
  const tok = await a
  await tabs.chooserEnd(id, tok, 0)
  assert.deepEqual(states(t), [true, false])
})

test('pick 이 가져간 신호는 겹친 다른 명령의 end 가 no_file 로 오인하지 않는다', async () => {
  const { tabs, id, t } = await makeTabs()
  const cmd = await tabs.chooserBegin(id)
  const pick = await tabs.chooserBegin(id)
  setTimeout(() => open(t, 5), 20)
  const ev = await tabs.chooserWait(id, pick, 1000)
  assert.equal(ev.backendNodeId, 5)
  assert.deepEqual(await tabs.chooserEnd(id, pick, 0), [])
  assert.deepEqual(await tabs.chooserEnd(id, cmd, 0), [], '다른 명령은 이 신호를 받지 않는다')
})

test('켜기가 실패하면 던지고 셈이 어긋나지 않는다(다음 begin 이 다시 켠다)', async () => {
  const { tabs, id, t } = await makeTabs()
  const orig = t.dbg.sendCommand
  t.dbg.sendCommand = async () => { throw new Error('x') }
  await assert.rejects(() => tabs.chooserBegin(id))
  t.dbg.sendCommand = orig
  const a = await tabs.chooserBegin(id)
  assert.deepEqual(states(t), [true])
  await tabs.chooserEnd(id, a, 0)
})
