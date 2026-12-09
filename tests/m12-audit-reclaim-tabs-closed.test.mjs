// M12 감사 must 1: 진짜 tabs.mjs 가 탭을 닫을 때 그 공간의 waitEndedAt 을 남기고, 진짜 Spaces 가 그 값을 마지막 활동으로 센다.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import { EventEmitter } from 'node:events'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m12aNewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return "ws://127.0.0.1:49241/" + "c".repeat(64) } async stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
process.env.MAB_SPACE_IDLE_MS = '100'
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
let dbg
let wcId = 1
globalThis.__m12aNewView = () => {
  const frame = { processId: 1, routingId: 1, url: 'about:blank', frames: [], executeJavaScript: () => Promise.resolve([]) }
  dbg = Object.assign(new EventEmitter(), { isAttached: () => true, sendCommand: async () => ({}) })
  const ee = new EventEmitter(); ee.setMaxListeners(0)
  const wc = Object.assign(ee, { id: wcId++, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: dbg, mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 't', loadURL: async () => {} })
  const wcp = new Proxy(wc, { get: (t, k) => (k in t ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : k === 'then' ? undefined : () => {}) })
  return loose({ webContents: wcp })
}
const { TabManager } = await import('../src/main/tabs.mjs?m12a')
const { Spaces } = await import('../src/main/spaces.mjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const mk = async () => {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win); tabs.log = () => {}
  const spaces = new Spaces(tabs)
  return { tabs, spaces }
}

test('닫힌 탭의 waitEndedAt 이 lastWaitEndedOf 에 남고, 다른 공간·없는 공간은 null', async () => {
  const { tabs, spaces } = await mk()
  const a = await spaces.create({ name: 'A', url: 'about:blank' })
  const b = await spaces.create({ name: 'B', url: 'about:blank' })
  assert.equal(tabs.lastWaitEndedOf(a.space), null)
  tabs.humanHandoff(a.tab, ''); await tabs.humanDone(a.tab, {})
  const ended = tabs.list().find((t) => t.id === a.tab).waitEndedAt
  assert.equal(typeof ended, 'number')
  assert.equal(tabs.lastWaitEndedOf(a.space), ended)
  await tabs.close(a.tab)
  assert.equal(tabs.list().some((t) => t.id === a.tab), false)
  assert.equal(tabs.lastWaitEndedOf(a.space), ended, '닫은 뒤에도 값이 남아야 함')
  assert.equal(tabs.lastWaitEndedOf(b.space), null)
})

test('진짜 탭 관리자: 사람 차례를 막 닫은 탭이 같은 때 닫혀도 남은 탭은 곧바로 주인 없음으로 나오지 않는다', async () => {
  const { tabs, spaces } = await mk()
  const a = await spaces.create({ name: 'A', url: 'about:blank' })
  const t2 = await tabs.create({ url: 'about:blank', owner: 'A', space: a.space, openedBy: 'agent' })
  await sleep(250)
  tabs.humanHandoff(a.tab, ''); await tabs.humanDone(a.tab, {})
  await tabs.close(a.tab)
  assert.deepEqual(spaces.reclaimable().map((c) => c.tab), [], '막 풀린 공간의 남은 탭이 곧바로 나옴')
  await sleep(250)
  assert.deepEqual(spaces.reclaimable().map((c) => c.tab), [t2.id], '한도 뒤에는 나와야 함')
})
