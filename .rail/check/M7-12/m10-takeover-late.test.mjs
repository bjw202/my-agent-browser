// M7-12 must 10: handoff 되찾기(takeover)가 비밀번호 칸 수만 다시 비교한다.
//  (가) 이미 관측됐지만 늦은 검사에서 처리되지 않은 401 신호는 읽지 않고 되찾기가 풀려 버린다.
//  (나) 대화 상자가 떠 있으면 재검사 전체를 건너뛰고 되찾기가 풀려 버린다(확인 못 하면 거절해야 한다).
// 약속(M7-5·D-13·리뷰): 확인할 수 없는 경우에는 되찾기를 거절하고, 보류 중 로그인 신호로 사람 차례 이유를 먼저 갱신한다 → 사람 차례가 남고 기다리는 wait-human 이 풀리지 않는다.
// 앱 없이: 진짜 TabManager(가짜 electron 로더) + createAppHandler. 경주는 시간이 아니라 함수 차례(신호를 큐에 넣은 뒤 늦은 검사 전에 takeover 호출)로 만든다.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import { createAppHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'9'.repeat(64)}`
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m712NewView10() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m712Endpoint10 } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m712Endpoint10 = EP
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
const world = { onCompleted: null, url: 'http://127.0.0.1:9/work' }
globalThis.__m712NewView10 = () => {
  const frame = {
    processId: 1, routingId: 1, get url() { return world.url }, frames: [],
    executeJavaScript: (code) => (String(code).includes('getClientRects') ? Promise.resolve({ n: 0, kids: [], zero: false }) : String(code).includes('localStorage') ? Promise.resolve([]) : Promise.resolve({ count: 0, values: [], all: [], focused: false })),
  }
  const ses = loose({ webRequest: loose({ onCompleted: (_f, cb) => (world.onCompleted = cb) }), cookies: loose({ get: async () => [] }) })
  const wc = loose({ id: 7, session: ses, debugger: loose({ isAttached: () => true, sendCommand: async () => ({ documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] }) }), mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => world.url, getTitle: () => 't', loadURL: async () => {} })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?m712-10')

async function setup() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  await tabs.create({ url: 'about:blank' })
  const handle = createAppHandler({ tabs, engine: { run: async () => ({ success: true, data: { result: 1 } }) }, settleMs: 0 })
  // 기준: 동작 하나로 보이는 칸 0 을 잡고 handoff
  const c = await handle({ op: 'run', tab: 't1', args: ['click', '#b'] })
  assert.equal(c.ok, true, JSON.stringify(c).slice(0, 150))
  const h = await handle({ op: 'handoff', tab: 't1', note: '시험' })
  assert.equal(h.ok, true, JSON.stringify(h).slice(0, 150))
  assert.equal(tabs.humanTurnOf('t1')?.reason, 'handoff')
  return { tabs, handle }
}
const settled = (p) => { let done = false; p.then(() => (done = true)); return () => done }

test('must 10(가): handoff 중 관측된 401(칸 없음)이 늦은 검사 전에 있으면 takeover 는 거절되고 사람 차례·기다림이 남는다', async () => {
  const { tabs, handle } = await setup()
  const waiting = tabs.waitHuman('t1', 60_000)
  const waitDone = settled(waiting)
  try {
    assert.equal(typeof world.onCompleted, 'function', '장면 점검: 401 신호를 앱 신호 큐에 넣을 길(webRequest.onCompleted)이 잡혀야 한다')
    world.onCompleted({ statusCode: 401, resourceType: 'mainFrame', webContentsId: 7 }) // 앱이 이미 관측한 401 — 보이는 비밀번호 칸은 없다
    const t = await handle({ op: 'takeover', tab: 't1' })
    await new Promise((r) => setImmediate(r))
    assert.equal(t.ok, false, `401 을 못 읽고 되찾기가 풀림: ${JSON.stringify(t).slice(0, 160)}`)
    assert.ok(tabs.humanTurnOf('t1'), '사람 차례가 지워짐')
    assert.equal(waitDone(), false, '기다리던 wait-human 이 풀림')
    assert.notEqual(tabs.humanTurnOf('t1').reason, 'handoff', '보류 중 로그인 신호로 사람 차례 까닭이 갱신돼야 한다')
    const next = await handle({ op: 'run', tab: 't1', args: ['click', '#b'] })
    assert.equal(next.code, 'human_turn')
  } finally {
    await tabs.humanDone('t1', { force: true }).catch(() => {})
    await waiting
  }
})

test('must 10(나): handoff 중 대화 상자가 떠 있으면(재검사를 못 함) takeover 는 거절된다', async () => {
  const { tabs, handle } = await setup()
  const waiting = tabs.waitHuman('t1', 60_000)
  const waitDone = settled(waiting)
  try {
    tabs.get('t1').dialog = { type: 'alert', message: 'x' }
    const t = await handle({ op: 'takeover', tab: 't1' })
    await new Promise((r) => setImmediate(r))
    assert.equal(t.ok, false, `확인할 수 없는데 되찾기가 풀림: ${JSON.stringify(t).slice(0, 160)}`)
    assert.ok(tabs.humanTurnOf('t1'), '사람 차례가 지워짐')
    assert.equal(waitDone(), false, '기다리던 wait-human 이 풀림')
  } finally {
    tabs.get('t1').dialog = null
    await tabs.humanDone('t1', { force: true }).catch(() => {})
    await waiting
  }
})

test('대조(지금도 맞음): 아무 신호도 없고 칸도 그대로면 takeover 는 풀린다', async () => {
  const { tabs, handle } = await setup()
  const t = await handle({ op: 'takeover', tab: 't1' })
  assert.equal(t.ok, true, JSON.stringify(t).slice(0, 160))
  assert.equal(tabs.humanTurnOf('t1'), null)
})
