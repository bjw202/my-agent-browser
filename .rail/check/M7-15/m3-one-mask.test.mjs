// M7-15 must 3: 앱 기록 출구(tabs.scrub)와 응답 출구(createAppHandler 의 관문)가 같은 글을 다르게 가리는가.
// 같은 합성 글을 두 출구로 보내 비밀 글자의 남은 수를 견준다(범위를 넓히라는 시험이 아니다: 응답이 가리는 것을 기록도 가려야 한다).
// 앱 없이 가짜 electron·가짜 다리 로더, 진짜 TabManager + 진짜 createAppHandler + 가짜 엔진(M7-12 시험과 같은 꼴). 비밀은 합성 글자만.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import { createAppHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m715NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m715Endpoint } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m715Endpoint = EP
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
const world = { url: 'http://127.0.0.1:9/x', cookies: [] }
globalThis.__m715NewView = () => {
  const main = {
    processId: 1, routingId: 1, get url() { return world.url }, frames: [],
    executeJavaScript: (code) => {
      if (String(code).includes('getClientRects')) return Promise.resolve({ n: 0, kids: [], zero: false })
      if (String(code).includes('localStorage')) return Promise.resolve([])
      return Promise.resolve({ count: 0, values: [], all: [], focused: false })
    },
  }
  const wc = loose({
    id: 1, session: loose({ webRequest: loose({}), cookies: loose({ get: async () => world.cookies }) }),
    debugger: loose({ isAttached: () => true, sendCommand: async () => ({ documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] }) }),
    mainFrame: { ...main, get framesInSubtree() { return [main] } },
    isDestroyed: () => false, isLoading: () => false, getURL: () => world.url, getTitle: () => 't', loadURL: async () => {},
  })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?m715-3')
async function scene({ url = 'http://127.0.0.1:9/x', cookies = [], text }) {
  Object.assign(world, { url, cookies })
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  await tabs.create({ url: 'about:blank' })
  const engine = { run: async () => ({ success: true, data: { text } }) }
  const handle = createAppHandler({ tabs, engine, settleMs: 0 })
  const answer = JSON.stringify(await handle({ op: 'run', tab: 't1', args: ['get', 'text', 'body'] })) // 응답 출구
  const log = JSON.stringify(tabs.scrub(text)) // 앱 기록 출구(응답이 쿠키를 읽어 둔 뒤)
  return { answer, log }
}
const count = (s, needle) => s.split(needle).length - 1

test('must 3 ①: 쿠키 문맥 — 흔한 낱말 값의 로그인 쿠키 `이름=값` 을 응답이 가리면 앱 기록도 가린다', async () => {
  const SECRET = 'sessionid=true'
  const { answer, log } = await scene({
    cookies: [{ name: 'sessionid', value: 'true', httpOnly: true }],
    text: `Cookie: ${SECRET}; theme=dark`,
  })
  assert.equal(count(answer, SECRET), 0, `장면 점검: 응답 출구는 가려야 시험이 뜻이 있다: ${answer}`)
  assert.equal(count(log, SECRET), 0, `응답은 가렸는데 앱 기록에는 그대로 남음: ${log}`)
})

test('must 3 ②: 표 — 같은 글에서 `?ticket=값` 으로 나온 값이 맨몸으로 또 나오면 응답이 가리는 만큼 앱 기록도 가린다', async () => {
  const T = 'SYNTHETIC-TICKET-4f9a2c71'
  const { answer, log } = await scene({ text: `이동: http://127.0.0.1:9/p?ticket=${T} 그리고 따로 ${T} 도 있음` })
  assert.equal(count(answer, T), 0, `장면 점검: 응답 출구는 가려야 시험이 뜻이 있다: ${answer}`)
  assert.equal(count(log, T), 0, `응답은 가렸는데 앱 기록에는 표 값이 남음: ${log}`)
})

test('대조(지금도 맞음): 탭 주소의 ticket 값은 두 출구 모두 가린다', async () => {
  const T = 'SYNTHETIC-URLTKT-7b3d90e5'
  const { answer, log } = await scene({ url: `http://127.0.0.1:9/x?ticket=${T}`, text: `본문 ${T}` })
  assert.equal(count(answer, T), 0)
  assert.equal(count(log, T), 0)
})
