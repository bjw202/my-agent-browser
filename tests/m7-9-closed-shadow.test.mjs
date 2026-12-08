// M7-9 (리뷰 must 5): 닫힌 shadow root 안 비밀번호 칸. 쪽 스크립트 탐침은 닫힌 root 를 못 보므로 탭 디버거의 DOMSnapshot 으로 꿰뚫어 센다.
// 앱 없이: 진짜 TabManager(가짜 electron 로더, 가짜 디버거) + 진짜 핸들러(가짜 엔진). 진짜 앱에서 닫힌 root 를 본 증거는 잠긴 재현 시험 .rail/check/M7-7/m5-closed-shadow.test.mjs.
//  1) 꿰뚫는 조회에만 보이는 칸 → 칸 수 1·로그인한 탭·eval 은 엔진 전 secret_script·그 칸 쪽 fill(find) 은 secret_input
//  2) 꿰뚫는 조회가 실패(예외·이상한 답·시간 초과) → 탐침 실패: 로그인한 탭, eval 은 secret_unreadable
//  3) 칸 없는 닫힌 shadow 쪽의 평상시 eval 은 됨(엔진에 닿음)  4) 디버거가 안 붙어 있으면 붙였다 떼고, 이미 붙어 있으면 떼지 않음
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'a'.repeat(64)}`
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m79NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m79Endpoint } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m79Endpoint = EP
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })

// 가짜 DOMSnapshot 답: nodes = [[태그, {속성}], …]
const snap = (nodes) => {
  const strings = []
  const idx = (x) => (strings.includes(x) ? strings.indexOf(x) : strings.push(x) - 1)
  return { documents: [{ nodes: { nodeName: nodes.map(([n]) => idx(n)), attributes: nodes.map(([, a = {}]) => Object.entries(a).flatMap(([k, v]) => [idx(k), idx(v)])) } }], strings }
}
const st = { page: { count: 0, values: [], all: [], focused: false }, dbg: null, attached: true, calls: [], attach: 0, detach: 0 }
globalThis.__m79NewView = () => {
  const frame = { processId: 1, routingId: 1, url: 'http://127.0.0.1:9/x', frames: [], executeJavaScript: (code) => (String(code).includes('getClientRects') ? Promise.resolve({ n: 0, kids: [], zero: false }) : String(code).includes('localStorage') ? Promise.resolve([]) : Promise.resolve(st.page)) }
  const debuggerFake = loose({ isAttached: () => st.attached, attach: () => (st.attach++, (st.attached = true)), detach: () => (st.detach++, (st.attached = false)), sendCommand: async (m, p) => (st.calls.push(m), st.dbg(m, p)) })
  const wc = loose({ id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: debuggerFake, mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => frame.url, getTitle: () => 't', loadURL: async () => {} })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../src/main/tabs.mjs?m79')

async function scene(dbg, { attached = true } = {}) {
  Object.assign(st, { page: { count: 0, values: [], all: [], focused: false }, dbg, attached, calls: [], attach: 0, detach: 0 })
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  await tabs.create({ url: 'about:blank' })
  const engineCalls = []
  const engine = { run: async (id, ep, args) => (engineCalls.push(args), { success: true, data: { result: 1 } }) }
  const handle = createHandler({ tabs, engine, settleMs: 0 })
  return { tabs, engineCalls, run: (args) => handle({ op: 'run', tab: 't1', args }) }
}

const CLOSED_PW = snap([['#document'], ['HTML'], ['DIV', { id: 'h' }], ['#document-fragment'], ['INPUT', { type: 'Password', name: 'pw' }]])
const CLOSED_TEXT = snap([['#document'], ['HTML'], ['DIV', { id: 'h' }], ['#document-fragment'], ['INPUT', { type: 'text', name: 'q' }]])

test('1) 꿰뚫는 조회에만 보이는 칸: 칸 수 1·로그인한 탭·eval 은 엔진 전 secret_script·그 쪽 find fill 은 secret_input', async () => {
  const s = await scene(async () => CLOSED_PW)
  const info = await s.tabs.passwordInfo('t1')
  assert.equal(info.count, 1, '쪽 스크립트는 0 을 줬고 DOMSnapshot 이 1 을 보탬')
  assert.equal(s.tabs.strictOf('t1'), true)
  const r = await s.run(['eval', 'document.title="x"'])
  assert.equal(r.code, 'secret_script')
  const f = await s.run(['find', 'label', 'pw', 'fill', 'x'])
  assert.equal(f.code, 'secret_input')
  assert.equal(s.engineCalls.length, 0, '엔진 호출 0')
  assert.ok(st.calls.includes('DOMSnapshot.captureSnapshot'), '탭 디버거로 조회함')
})

test('1b) 쪽 스크립트가 이미 칸을 찾았으면 꿰뚫는 결과는 더하지 않아 칸 수가 겹쳐 세어지지 않는다', async () => {
  const s = await scene(async () => CLOSED_PW)
  st.page = { count: 1, values: [], all: [''], focused: false }
  assert.equal((await s.tabs.passwordInfo('t1')).count, 1)
})

test('2) 꿰뚫는 조회 실패(예외·이상한 답·시간 초과)는 탐침 실패: 로그인한 탭, eval 은 secret_unreadable, 엔진 호출 0', async () => {
  for (const [name, dbg] of [
    ['예외', async () => { throw new Error('boom') }],
    ['이상한 답', async () => ({})],
    ['디버거 명령 없음 답(undefined)', async () => undefined],
    ['시간 초과', () => new Promise(() => {})],
  ]) {
    const s = await scene(dbg)
    const info = await s.tabs.passwordInfo('t1', 150)
    assert.equal(info, null, name)
    assert.equal(s.tabs.strictOf('t1'), true, name)
    const r = await s.run(['eval', '1'])
    assert.equal(r.code, 'secret_unreadable', name)
    assert.equal(s.engineCalls.length, 0, name)
  }
})

test('3) 칸 없는 닫힌 shadow 쪽: 로그인한 탭이 아니고 평상시 eval 은 엔진에 닿는다', async () => {
  const s = await scene(async () => CLOSED_TEXT)
  assert.equal((await s.tabs.passwordInfo('t1')).count, 0)
  assert.equal(s.tabs.strictOf('t1'), false)
  const r = await s.run(['eval', '1'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(s.engineCalls.length, 1)
})

test('4) 디버거가 안 붙어 있으면 붙였다 떼고, 이미 붙어 있으면 떼지 않는다', async () => {
  const a = await scene(async () => CLOSED_TEXT, { attached: false })
  await a.tabs.passwordInfo('t1')
  assert.ok(st.attach >= 1 && st.detach === st.attach, `붙임 ${st.attach} 뗌 ${st.detach}`)
  const b = await scene(async () => CLOSED_TEXT, { attached: true })
  await b.tabs.passwordInfo('t1')
  assert.equal(st.attach, 0)
  assert.equal(st.detach, 0)
})
