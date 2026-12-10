// M12 감사3b 시험 공용(M12-audit2/real-tabs.mjs 복사)(시험 아님): 진짜 tabs.mjs 의 TabManager 를 가짜 electron 뷰·가짜 다리 프록시로 붙인다. 앱·창 없음.
// (tests/m12-audit-reclaim-tabs-closed.test.mjs 와 같은 방식.) 이 파일을 가져오면 모듈 가로채기가 등록된다.
import { EventEmitter } from 'node:events'
import { register } from 'node:module'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__a2NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return "ws://127.0.0.1:49241/" + "c".repeat(64) } async stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
let wcId = 1
globalThis.__a2NewView = () => {
  const frame = { processId: 1, routingId: 1, url: 'about:blank', frames: [], executeJavaScript: () => Promise.resolve([]) }
  const dbg = Object.assign(new EventEmitter(), { isAttached: () => true, sendCommand: async () => ({}) })
  const ee = new EventEmitter(); ee.setMaxListeners(0)
  const wc = Object.assign(ee, { id: wcId++, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: dbg, mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 't', loadURL: async () => {} })
  const wcp = new Proxy(wc, { get: (t, k) => (k in t ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : k === 'then' ? undefined : () => {}) })
  return loose({ webContents: wcp })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?audit3b')
const { Spaces } = await import('../../../src/main/spaces.mjs')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export async function mk() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win); tabs.log = () => {}
  return { tabs, spaces: new Spaces(tabs) }
}
