// M12-6-fix3 재현(탭 관리자, 가짜 electron): 다리 붙이기가 한 번 실패하면 앱이 다시 붙여 보고, 끝내 못 하면 그 탭을 남기지 않는다.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__f3NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { if (globalThis.__f3Fails-- > 0) throw new Error("attach failed"); return "ws://127.0.0.1:49241/" + "b".repeat(64) } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
import { EventEmitter } from 'node:events'
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
globalThis.__f3Fails = 0
globalThis.__f3NewView = () => {
  const frame = { processId: 1, routingId: 1, url: 'about:blank', frames: [], executeJavaScript: () => Promise.resolve([]) }
  const dbg = Object.assign(new EventEmitter(), { isAttached: () => true, sendCommand: async () => ({}) })
  const ee = new EventEmitter()
  ee.setMaxListeners(0)
  const wc = Object.assign(ee, { id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: dbg, mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 't', loadURL: async () => {} })
  const wcp = new Proxy(wc, { get: (t, k) => (k in t ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : k === 'then' ? undefined : () => {}) })
  return loose({ webContents: wcp })
}
const { TabManager } = await import('../src/main/tabs.mjs?f3')
const mk = () => {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  return tabs
}

test('다리 붙이기가 한 번 실패해도 앱이 다시 붙여 탭이 열린다', async () => {
  globalThis.__f3Fails = 1
  const tabs = mk()
  const info = await tabs.create({ url: 'about:blank' })
  assert.ok(tabs.endpointOf(info.id), '다리 주소가 있어야 함')
})

test('끝내 못 붙이면 만들기가 실패하고 쓸 수 없는 탭을 남기지 않는다', async () => {
  globalThis.__f3Fails = 99
  const tabs = mk()
  await assert.rejects(() => tabs.create({ url: 'about:blank' }))
  assert.deepEqual(tabs.list(), [], 'not_ready 로 영영 남는 탭')
})
