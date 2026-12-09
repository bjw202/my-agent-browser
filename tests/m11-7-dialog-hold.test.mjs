// M11-7(9) 다시 봄: 대화 상자를 연 명령이 가로채기를 이어 두면 dialog 명령은 멈춘 쪽에 새 켜기를 보내지 않는다 (원 재현 (가짜 electron·가짜 디버거 위의 진짜 TabManager + 진짜 createHandler, 운영체제 창 없음, 실제 앱의 고르기는 열지 않는다):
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
  const st = { intercept: false, atResume: [], sent: [], sets: [], dialogOpen: false, release: [] }
  const dbg = Object.assign(new EventEmitter(), {
    isAttached: () => true,
    sendCommand: async (m, p) => {
      st.sent.push(m)
      if (m === 'Page.setInterceptFileChooserDialog') {
        st.sets.push([p?.enabled === true, st.dialogOpen])
        if (st.dialogOpen) await new Promise((r) => st.release.push(r)) // 대화 상자가 뜬 쪽(렌더러 멈춤)은 켜기·끄기 답이 대화 상자가 풀려야 온다
        st.intercept = p?.enabled === true
      }
      if (m === 'Page.handleJavaScriptDialog') { st.atResume.push(st.intercept); st.dialogOpen = false; st.release.splice(0).forEach((r) => r()) } // 쪽이 다시 도는 순간의 가로채기 상태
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
const { TabManager } = await import('../src/main/tabs.mjs?m117')
const { createHandler } = await import('../src/main/commands.mjs')


async function setup() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  const info = await tabs.create({ url: 'about:blank' })
  const t = cur
  // click 은 엔진에서 alert 를 띄우고(쪽이 멈춘 꼴) 대화 상자가 풀릴 때까지 안 돌아온다
  const engine = {
    run: async (_id, _ep, args) => {
      if (args[0] === 'click') {
        t.st.dialogOpen = true
        t.dbg.emit('message', {}, 'Page.javascriptDialogOpening', { type: 'alert', message: 'x' })
        await new Promise((r) => { const iv = setInterval(() => { if (!t.st.dialogOpen) { clearInterval(iv); r() } }, 20) })
      }
      return { success: true, data: { ok: 1 } }
    },
    killDaemon: async () => {},
  }
  const handle = createHandler({ tabs, engine, settleMs: 0 })
  return { handle, id: info.id, t }
}
const enables = (t) => t.st.sets.filter((x) => x[0]).length
const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms))

test('대화 상자를 연 click 뒤 dialog accept 는 새 켜기를 보내지 않고 이어 둔 가로채기로 재개하며, 끝나면 끈다', async () => {
  const { handle, id, t } = await setup()
  const c = await handle({ op: 'run', tab: id, args: ['click', '#b'], cwd: '/tmp' })
  assert.equal(c.data?.receipt?.dialog?.type, 'alert', JSON.stringify(c).slice(0, 200))
  const enablesBefore = enables(t)
  const t0 = Date.now()
  const r = await handle({ op: 'run', tab: id, args: ['dialog', 'accept'], cwd: '/tmp' })
  console.log(`  [사실] ok=${r.ok} · click 전 켜기 ${enablesBefore}회 · dialog 가 보낸 켜기 ${enables(t) - enablesBefore}회 · 재개 순간 ${JSON.stringify(t.st.atResume)} · ${Date.now() - t0}ms`)
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200))
  assert.equal(enables(t), enablesBefore, 'dialog 명령이 멈춘 쪽에 새로 켜기를 보냄')
  assert.deepEqual(t.st.atResume, [true])
  await settle()
  assert.equal(t.st.sets.filter((x) => !x[0]).length >= 1, true, '끝난 뒤 끄기가 가지 않음')
  assert.equal(t.st.intercept, false)
})
test('이어 둔 가로채기는 대화 상자가 명령 없이 사라지면(닫힘) 꺼진다', async () => {
  const { handle, id, t } = await setup()
  await handle({ op: 'run', tab: id, args: ['click', '#b'], cwd: '/tmp' })
  t.st.dialogOpen = false // 쪽이 스스로 풀림
  t.st.release.splice(0).forEach((r) => r())
  t.dbg.emit('message', {}, 'Page.javascriptDialogClosed', { result: true })
  await settle(200)
  assert.equal(t.st.sets.filter((x) => !x[0]).length >= 1, true, '명령 없이 닫혔는데 끄기가 가지 않음')
  assert.equal(t.st.intercept, false)
})
