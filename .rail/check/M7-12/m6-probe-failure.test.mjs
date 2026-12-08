// M7-12 must 6: "비밀번호 칸 탐침이 실패하면 그 탭은 영구 엄격(로그인한 탭)"(D-18 정의 4)이 실제 앱 길에서 빠짐없이 지켜지는가.
// 갈래 ① 실제 앱 핸들러(strictOf 있음)에서 탐침 함수가 없음  ② strictOf 가 있는데 탐침이 표지 없이 null  ③ 진짜 TabManager: 프레임 목록 열람 예외
// ④ 진짜 TabManager: 프레임 탐침이 동기로 던짐  ⑤ 진짜 TabManager: 루트 DOMSnapshot 이 일부 프레임만 담음(전체 프레임 조사 확인 못 함).
// 겉에서 보이는 결과만 단언: 복구된(탐침이 다시 칸 0 을 읽는) 뒤에도 strictOf true / 허용 목록 밖 명령의 엔진 호출 0.
// 앱 없이 가짜 탭·가짜 electron 로더(M7-8 시험과 같은 꼴).
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import { createAppHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'c'.repeat(64)}`
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m712NewView6() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m712Endpoint6 } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m712Endpoint6 = EP
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
const world = { framesThrow: false, syncThrow: false, extraFrame: false, docs: 1, url: 'http://127.0.0.1:9/x' }
globalThis.__m712NewView6 = () => {
  const mk = () => ({
    processId: 1, routingId: 1, get url() { return world.url }, frames: [],
    executeJavaScript: (code) => {
      if (String(code).includes('getClientRects')) return Promise.resolve({ n: 0, kids: [], zero: false })
      if (String(code).includes('localStorage')) return Promise.resolve([])
      if (world.syncThrow) throw new Error('Frame detached (sync)')
      return Promise.resolve({ count: 0, values: [], all: [], focused: false })
    },
  })
  const main = mk()
  const child = { ...mk(), routingId: 2 }
  const wc = loose({
    id: 1, session: loose({ webRequest: loose({}), cookies: loose({ get: async () => [] }) }),
    debugger: loose({ isAttached: () => true, sendCommand: async () => ({ documents: Array.from({ length: world.docs }, () => ({ nodes: { nodeName: [], attributes: [] } })), strings: [] }) }),
    mainFrame: { ...main, get framesInSubtree() { if (world.framesThrow) throw new Error('frame tree unavailable'); return world.extraFrame ? [main, child] : [main] } },
    isDestroyed: () => false, isLoading: () => false, getURL: () => world.url, getTitle: () => 't', loadURL: async () => {},
  })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?m712-6')
async function makeTabs() {
  Object.assign(world, { framesThrow: false, syncThrow: false, extraFrame: false, docs: 1 })
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  await tabs.create({ url: 'about:blank' })
  return tabs
}

// ── ① 실제 앱 핸들러(createAppHandler) + strictOf 가 있는 탭 관리, 탐침 함수 없음 ──
function appFake(over) {
  const st = { strict: false, calls: [] }
  const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({}), humanTurnOf: () => null, cookieValuesOf: async () => [], allCookieValues: async () => [], strictOf: () => st.strict, markStrict: () => { st.strict = true; return true }, ...over(st) }
  const engine = { run: async (id, ep, args) => (st.calls.push(args), { success: true, data: { result: 1 } }) }
  return { st, handle: createAppHandler({ tabs, engine, settleMs: 0 }) }
}
const run = (s, args) => s.handle({ op: 'run', tab: 't1', args })

test('must 6 ①: strictOf 가 있는 실제형 관리자에 탐침 함수가 없으면 그 탭은 로그인한 탭(영구)', async () => {
  const s = appFake(() => ({}))
  const r = await run(s, ['get', 'html', 'body'])
  assert.equal(r.code, 'strict_tab', `탐침 없음이 엄격으로 안 셈: ${JSON.stringify(r).slice(0, 160)}`)
  assert.deepEqual(s.st.calls, [])
})

test('must 6 ②: strictOf 가 false 인데 탐침이 표지 없이 null 이면, 복구된 뒤에도 그 탭은 계속 엄격', async () => {
  let info = null
  const s = appFake(() => ({ passwordInfo: async () => info }))
  const r1 = await run(s, ['get', 'html', 'body'])
  info = { count: 0, values: [], frames: [[]], focused: false } // 복구
  const r2 = await run(s, ['get', 'html', 'body'])
  const r3 = await run(s, ['eval', '1'])
  assert.deepEqual(s.st.calls, [], `읽지 못한 적이 있는 탭에서 허용 목록 밖 명령이 엔진에 나감: ${JSON.stringify(s.st.calls)} (답 ${JSON.stringify([r1.code, r2.code, r3.code])})`)
  assert.equal(r2.code, 'strict_tab')
})

// ── ③④⑤ 진짜 TabManager ──
test('must 6 ③: 프레임 목록 열람이 예외를 내면 표지가 남고 복구 뒤에도 strictOf true', async () => {
  const tabs = await makeTabs()
  world.framesThrow = true
  const got = await tabs.passwordInfo('t1').catch(() => 'threw')
  assert.ok(got === null || got === 'threw', `장면 점검: 읽기가 실패 꼴이어야 시험이 뜻이 있다: ${JSON.stringify(got)}`)
  world.framesThrow = false
  await tabs.passwordInfo('t1').catch(() => null)
  assert.equal(tabs.strictOf('t1'), true, '프레임 목록을 못 읽은 탭이 엄격으로 기록되지 않음')
})

test('must 6 ④: 프레임 탐침이 동기로 던져도 호출자에게 예외로 새지 않고 표지가 남는다', async () => {
  const tabs = await makeTabs()
  world.syncThrow = true
  let threw = false
  let got
  try {
    got = await tabs.passwordInfo('t1')
  } catch {
    threw = true
  }
  assert.equal(threw, false, '동기 예외가 표지 없이 호출자(핸들러)까지 전파됨')
  assert.equal(got, null)
  world.syncThrow = false
  await tabs.passwordInfo('t1').catch(() => null)
  assert.equal(tabs.strictOf('t1'), true, '동기 예외를 낸 탭이 엄격으로 기록되지 않음')
})

test('must 6 ⑤: 프레임이 둘인데 루트 DOMSnapshot 문서가 하나뿐이면(전체 프레임 조사 확인 못 함) 엄격으로 기록한다', async () => {
  const tabs = await makeTabs()
  world.extraFrame = true
  world.docs = 1
  await tabs.passwordInfo('t1').catch(() => null)
  assert.equal(tabs.strictOf('t1'), true, '조사한 문서 수가 프레임 수보다 적은데 확인 없이 칸 0 으로 확정함')
})

test('대조(지금도 맞음): 프레임 수와 문서 수가 같고 칸이 없으면 엄격이 아니다', async () => {
  const tabs = await makeTabs()
  world.extraFrame = true
  world.docs = 2
  const info = await tabs.passwordInfo('t1')
  assert.equal(info?.count, 0)
  assert.equal(tabs.strictOf('t1'), false)
})
