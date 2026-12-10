// M12 감사 must 1 → 이번 판(주인 결정 2026-12-10): 진짜 tabs.mjs·Spaces 에서 사람 차례를 막 닫은 탭이 닫혀도, 오래 두어도 되찾기 목록은 비어 있다(주인 없음 길 꺼짐).
// 마지막 사람 활동·waitEndedAt 시각 기록은 없앴다(다음 판 설계, docs/NEXT.md).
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

test('사람 차례를 열었다 다 했음으로 풀고 닫은 탭의 작업 공간은 한도(100ms) 뒤에도 되찾기 목록에 없고, 탭 줄에 시각 기록(waitEndedAt)도 없다', async () => {
  const { tabs, spaces } = await mk()
  const a = await spaces.create({ name: 'A', url: 'about:blank' })
  const b = await spaces.create({ name: 'B', url: 'about:blank' })
  tabs.humanHandoff(a.tab, ''); await tabs.humanDone(a.tab, {})
  assert.equal(tabs.list().find((t) => t.id === a.tab).waitEndedAt, undefined)
  await tabs.close(a.tab)
  assert.equal(tabs.list().some((t) => t.id === a.tab), false)
  await sleep(250)
  assert.deepEqual(spaces.reclaimable(), [])
  const r = spaces.reclaim([a.tab, a.space], b.space)
  assert.equal(r.code, 'not_reclaimable', JSON.stringify(r))
})

test('진짜 탭 관리자: 사람 차례를 막 닫은 탭이 같은 때 닫혀도 남은 탭은 곧바로도, 한도 뒤에도 되찾기 목록에 나오지 않는다', async () => {
  const { tabs, spaces } = await mk()
  const a = await spaces.create({ name: 'A', url: 'about:blank' })
  await tabs.create({ url: 'about:blank', owner: 'A', space: a.space, openedBy: 'agent' })
  await sleep(250)
  tabs.humanHandoff(a.tab, ''); await tabs.humanDone(a.tab, {})
  await tabs.close(a.tab)
  assert.deepEqual(spaces.reclaimable().map((c) => c.tab), [])
  await sleep(250)
  assert.deepEqual(spaces.reclaimable().map((c) => c.tab), [], '주인 없음 길은 꺼져 있다')
})
