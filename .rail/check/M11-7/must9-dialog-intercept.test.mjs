// M11-7 must 9 재현 (가짜 electron·가짜 디버거 위의 진짜 TabManager + 진짜 createHandler, 운영체제 창 없음, 실제 앱의 고르기는 열지 않는다):
// `dialog accept` 가 멈춘 쪽을 재개하는 순간(Page.handleJavaScriptDialog 가 디버거로 가는 때) 파일 고르기 가로채기(Page.setInterceptFileChooserDialog enabled:true)가 켜져 있어야 한다.
// 쪽이 대화 상자 뒤에 input.click() 을 이어 하면 재개 직후 고르기가 열리기 때문이다(꺼져 있으면 운영체제 창이 뜬다).
// 지금 실패해야 함: dialog 명령은 가로채기를 켜지 않는다(CHOOSER_SKIP 에 dialog) → 재개 순간 가로채기 상태가 false.
// 지금도 통과해야 함(대조): 같은 가짜 디버거에서 click 은 엔진 직전에 가로채기가 켜져 있다(상태 추적이 맞는지 보는 대조), dialog accept 는 성공한다.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m117NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return "ws://127.0.0.1:49281/" + "c".repeat(64) } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
import { EventEmitter } from 'node:events'
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })

let cur
globalThis.__m117NewView = () => {
  const frame = { processId: 1, routingId: 1, url: 'http://127.0.0.1:9/x', frames: [], executeJavaScript: () => Promise.resolve([]) }
  const st = { intercept: false, atResume: [], sent: [] }
  const dbg = Object.assign(new EventEmitter(), {
    isAttached: () => true,
    sendCommand: async (m, p) => {
      st.sent.push(m)
      if (m === 'Page.setInterceptFileChooserDialog') st.intercept = p?.enabled === true
      if (m === 'Page.handleJavaScriptDialog') st.atResume.push(st.intercept) // 쪽이 다시 도는 순간의 가로채기 상태
      return { documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] }
    },
  })
  const ee = new EventEmitter()
  ee.setMaxListeners(0)
  const wc = Object.assign(ee, { id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: dbg, mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 'x', loadURL: async () => {} })
  const wcp = new Proxy(wc, { get: (t, k) => (k in t ? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) : k === 'then' ? undefined : () => {}) })
  cur = { dbg, st }
  return loose({ webContents: wcp })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?m117')
const { createHandler } = await import('../../../src/main/commands.mjs')

async function setup() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  const info = await tabs.create({ url: 'about:blank' })
  const t = cur
  const engineInterceptAtCall = []
  const engine = { run: async (_id, _ep, args) => (engineInterceptAtCall.push([args[0], t.st.intercept]), { success: true, data: { ok: 1 } }), killDaemon: async () => {} }
  const handle = createHandler({ tabs, engine, settleMs: 0 })
  return { handle, id: info.id, t, engineInterceptAtCall }
}
const openAlert = (t) => t.dbg.emit('message', {}, 'Page.javascriptDialogOpening', { type: 'alert', message: '곧 올리기 창을 엽니다' })

test('대조: click 은 엔진에 보내는 순간 가로채기가 켜져 있다(상태 추적이 맞음)', async () => {
  const { handle, id, engineInterceptAtCall } = await setup()
  const r = await handle({ op: 'run', tab: id, args: ['click', '#b'], cwd: '/tmp' })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(engineInterceptAtCall.find((x) => x[0] === 'click'), ['click', true])
})
test('dialog accept 가 쪽을 재개하는 순간 가로채기 상태는 true 여야 한다', async () => {
  const { handle, id, t } = await setup()
  openAlert(t)
  const r = await handle({ op: 'run', tab: id, args: ['dialog', 'accept'], cwd: '/tmp' })
  console.log(`  [사실] ok=${r.ok} code=${r.code} · 재개 순간 가로채기 ${JSON.stringify(t.st.atResume)} · 디버거 명령 ${JSON.stringify(t.st.sent.filter((m) => /Intercept|handleJavaScript/.test(m)))}`)
  assert.equal(r.ok, true, '시험 쪽 문제: 수락은 성공해야 함: ' + JSON.stringify(r).slice(0, 200))
  assert.equal(t.st.atResume.length, 1, '시험 쪽 문제: 재개 명령이 한 번 가야 함')
  assert.equal(t.st.atResume[0], true, '재개 순간 가로채기가 꺼져 있음')
})
test('dialog dismiss 도 재개 순간 가로채기가 켜져 있어야 한다(거절 뒤에도 쪽이 이어 도는 것은 같다)', async () => {
  const { handle, id, t } = await setup()
  openAlert(t)
  const r = await handle({ op: 'run', tab: id, args: ['dialog', 'dismiss'], cwd: '/tmp' })
  console.log(`  [사실:dismiss] ok=${r.ok} · 재개 순간 가로채기 ${JSON.stringify(t.st.atResume)}`)
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200))
  assert.equal(t.st.atResume[0], true)
})
