// M12-8 must 3 → 이번 판(주인 결정 2026-12-10): 시각 기록(waitEndedAt)을 없앴다. 진짜 tabs.mjs(가짜 electron)에서 대화 상자가 닫히고 사람 차례가 풀리는 흐름은 그대로이고, 목록 줄에 waitEndedAt 이 실리지 않는다.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import { EventEmitter } from 'node:events'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m128NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return "ws://127.0.0.1:49241/" + "c".repeat(64) } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
let dbg
globalThis.__m128NewView = () => {
  const frame = { processId: 1, routingId: 1, url: 'about:blank', frames: [], executeJavaScript: () => Promise.resolve([]) }
  dbg = Object.assign(new EventEmitter(), { isAttached: () => true, sendCommand: async () => ({}) })
  const ee = new EventEmitter(); ee.setMaxListeners(0)
  const wc = Object.assign(ee, { id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: dbg, mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 't', loadURL: async () => {} })
  const wcp = new Proxy(wc, { get: (t, k) => (k in t ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : k === 'then' ? undefined : () => {}) })
  return loose({ webContents: wcp })
}
const { TabManager } = await import('../src/main/tabs.mjs?m128')
const mk = async () => {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win); tabs.log = () => {}
  const t = await tabs.create({ url: 'about:blank' })
  return { tabs, id: t.id }
}

test('대화 상자가 닫히면 목록 줄의 dialog 가 사라지고 waitEndedAt 은 없다', async () => {
  const { tabs } = await mk()
  dbg.emit('message', {}, 'Page.javascriptDialogOpening', { type: 'confirm', message: 'x' })
  assert.ok(tabs.list()[0].dialog)
  dbg.emit('message', {}, 'Page.javascriptDialogClosed', {})
  const row = tabs.list()[0]
  assert.equal(row.dialog, undefined)
  assert.equal(row.waitEndedAt, undefined, JSON.stringify(row))
})

test('사람 차례가 풀리면 목록 줄의 humanTurn 이 사라지고 waitEndedAt 은 없다', async () => {
  const { tabs, id } = await mk()
  assert.equal(tabs.humanHandoff(id, ''), true)
  assert.ok(tabs.list()[0].humanTurn)
  await tabs.humanDone(id, {})
  const row = tabs.list()[0]
  assert.equal(row.humanTurn, undefined, JSON.stringify(row))
  assert.equal(row.waitEndedAt, undefined, JSON.stringify(row))
})
