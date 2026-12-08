// M8-7 (T-05 흔들림): 동작 뒤 훑기에서 탐침 한 번이 한도(300ms)에 걸려 못 읽었는데, "적재가 끝나 조용함" 으로 일찍 멈추면
// 그 뒤 새로 생긴 비밀번호 칸을 끝내 못 센다(곁 앱이 떠 있어 바쁠 때 프레임 꼴에서 5% 쯤). 진짜 TabManager + 가짜 electron·가짜 프레임.
// 약속: 마지막 읽기가 못 읽음(null)이면 "조용함" 으로 멈추지 않고 다시 읽는다(0.5초 기준은 그대로).
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m87NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return "ws://127.0.0.1:49241/" + "b".repeat(64) } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
// 읽기 순서(훑기 한 번 = 탐침 한 번): 'ok0' 칸 0개, 'hang' 끝내 안 돌아옴(한도에서 null), 'ok1' 칸 1개
let script = []
let probes = 0
globalThis.__m87NewView = () => {
  const frame = {
    processId: 1,
    routingId: 1,
    url: 'http://127.0.0.1:9/x',
    frames: [],
    executeJavaScript: (code) => {
      if (!String(code).includes('getClientRects')) return Promise.resolve([])
      probes++
      const step = script.shift() ?? 'ok1'
      if (step === 'hang') return new Promise(() => {})
      return Promise.resolve({ n: step === 'ok1' ? 1 : 0, kids: [], zero: false })
    },
  }
  const wc = loose({ id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: loose({ isAttached: () => true, sendCommand: async () => ({ documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] }) }), mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 't', loadURL: async () => {} })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../src/main/tabs.mjs?m87')

async function makeTabs() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  const info = await tabs.create({ url: 'about:blank' })
  return { tabs, id: info.id }
}

test('동작 뒤 첫 탐침이 한도에서 못 읽어도 조용함으로 멈추지 않고 다시 읽어 새 비밀번호 칸을 센다', async () => {
  const { tabs, id } = await makeTabs()
  script = ['ok0'] // 동작 앞: 칸 0개
  const begin = await tabs.loginBegin(id)
  assert.equal(begin.count, 0)
  script = ['hang', 'ok1'] // 동작 뒤: 첫 읽기는 프레임 교체 중이라 못 읽음, 다음 읽기에는 칸이 보임
  probes = 0
  const reason = await tabs.loginCheck(id, begin)
  assert.equal(reason, 'newPasswordField')
  assert.ok(probes >= 2, `못 읽은 뒤 다시 읽어야 한다(읽은 횟수 ${probes})`)
})

test('계속 못 읽는 탭은 끝내 풀림으로 치지 않는다(가짜 경보 없음)', async () => {
  const { tabs, id } = await makeTabs()
  script = ['ok0']
  const begin = await tabs.loginBegin(id)
  script = Array(20).fill('hang')
  const reason = await tabs.loginCheck(id, begin)
  assert.equal(reason, null)
})
