// M7-7 must 7: 프레임의 비밀번호 탐침이 시간 초과가 아니라 예외로 즉시 실패하면, 읽지 못한 프레임이 조용히 빠져 결과가 "칸 0개"로 확정된다 → 실행 전 거절이 열린다.
// 앱·Electron 없이 진짜 TabManager 를 가짜 Electron(로더 훅)으로 띄운다: 프레임 둘, 하나는 비밀번호 탐침이 즉시 거절. 다리(CdpWsProxy)도 가짜.
// 약속(M7-2): 한 프레임이라도 읽지 못했으면 passwordInfo 는 null(읽기 실패)이고, 쪽 안 스크립트 명령은 secret_unreadable 로 거절되며 엔진 호출은 없다.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m77NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m77Endpoint } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m77Endpoint = `ws://127.0.0.1:49231/${'f'.repeat(64)}`
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
const OK_PROBE = { count: 0, values: [], all: [], focused: false }
const VIS_PROBE = { n: 0, kids: [], zero: false }
function makeFrames({ rejectPassword }) {
  const frame = (routingId, rejects) => ({ processId: 1, routingId, url: 'http://127.0.0.1:9/x', frames: [], executeJavaScript: (code) => (String(code).includes('getClientRects') ? Promise.resolve(VIS_PROBE) : rejects ? Promise.reject(new Error('Script failed to execute')) : Promise.resolve(OK_PROBE)) })
  const main = frame(1, false)
  const child = frame(2, rejectPassword)
  main.frames = [child]
  return [main, child]
}
globalThis.__m77NewView = () => {
  const [main, child] = makeFrames({ rejectPassword: true })
  const wc = loose({ id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: loose({ isAttached: () => true }), mainFrame: { ...main, framesInSubtree: [main, child] }, isDestroyed: () => false, isLoading: () => false, getURL: () => 'http://127.0.0.1:9/x', getTitle: () => 't', loadURL: async () => {} })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?m7')

async function makeTabs() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  await tabs.create({ url: 'about:blank' })
  return tabs
}

test('must 7: 프레임 하나의 탐침이 즉시 거절되면 passwordInfo 는 null(읽기 실패)이어야 한다', async () => {
  const tabs = await makeTabs()
  const info = await tabs.passwordInfo('t1')
  assert.equal(info, null, `읽지 못한 프레임이 있는데 결과가 확정됨: ${JSON.stringify(info)}`)
})

test('must 7: 같은 상황에서 eval 은 secret_unreadable 로 거절되고 엔진 호출이 없다', async () => {
  const tabs = await makeTabs()
  const calls = []
  const h = createHandler({ tabs, engine: { run: async (id, ep, args) => (calls.push(args), { success: true, data: { result: 1 } }) }, settleMs: 0 })
  const r = await h({ op: 'run', tab: 't1', args: ['eval', 'document.title="ran";1'] })
  assert.equal(r.ok, false, `거절되지 않음: ${JSON.stringify(r).slice(0, 120)}`)
  assert.equal(r.code, 'secret_unreadable')
  assert.deepEqual(calls, [])
})
