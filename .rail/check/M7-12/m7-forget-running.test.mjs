// M7-12 must 7(일부): `login forget` 이 쿠키가 아직 살아 있는 실행 중에도 분류에 쓰는 호스트 목록을 즉시 비워서, 같은 인증 세션을 쓰는 새 탭이
// 평범한 업무 화면에서 "로그인 안 한 탭"으로 분류된다. 약속: 디스크에서 잊는 목록(다음 실행에 이어질 것)과 이번 실행 동안 닫힐 때까지 유지할 보호 목록은 별개다.
// (이 파일은 "로그인에 얽힌 호스트를 빠짐없이 기록" 부분은 다루지 않는다: 범위를 주인이 정한 뒤에 쓴다.)
// 앱 없이: 진짜 TabManager(가짜 electron 로더) + 진짜 createLoginSites·createLoginKeep(임시 폴더). 흉내 사이트 대신 호스트 127.0.0.1 만 쓴다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { register } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createAppHandler } from '../../../src/main/commands.mjs'
import { createLoginKeep, createLoginSites } from '../../../src/main/login-keep.mjs'

const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m712NewView7() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m712Endpoint7 } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m712Endpoint7 = EP
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
const world = { pw: 1, url: 'http://127.0.0.1:9/login' }
globalThis.__m712NewView7 = () => {
  const frame = {
    processId: 1, routingId: 1, get url() { return world.url }, frames: [],
    executeJavaScript: (code) => (String(code).includes('getClientRects') ? Promise.resolve({ n: world.pw, kids: [], zero: false }) : String(code).includes('localStorage') ? Promise.resolve([]) : Promise.resolve({ count: world.pw, values: [], all: Array(world.pw).fill(''), focused: false })),
  }
  const wc = loose({ id: 1, session: loose({ webRequest: loose({}), cookies: loose({ get: async () => [] }) }), debugger: loose({ isAttached: () => true, sendCommand: async () => ({ documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] }) }), mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => world.url, getTitle: () => 't', loadURL: async () => {} })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?m712-7')
async function makeTabs(sites) {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  tabs.setLoginSites(sites)
  await tabs.create({ url: 'about:blank' })
  return tabs
}

test('must 7: forget 뒤에도 이번 실행 동안 같은 호스트의 새 탭은 로그인한 탭이고, 디스크 목록은 지워진다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm712-7-'))
  try {
    const file = path.join(dir, 'login-sites.json')
    const sites = createLoginSites({ file })
    const keep = createLoginKeep({ sites, cookies: { get: async () => [], set: async () => {}, on() {} }, crypto: { available: () => false, encrypt() {}, decrypt() {} }, file: path.join(dir, 'login', 'session-cookies.bin') })
    // t1: 로그인 쪽(비밀번호 칸)에서 엄격이 되고, 그 호스트가 로그인 사이트로 기록된다
    world.pw = 1
    world.url = 'http://127.0.0.1:9/login'
    const tabs = await makeTabs(sites)
    await tabs.passwordInfo('t1')
    assert.equal(tabs.strictOf('t1'), true, '장면 점검: 로그인 칸을 본 탭은 엄격')
    assert.equal(fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).includes('127.0.0.1'), true, '장면 점검: 호스트가 디스크 목록에 기록됨')
    // 같은 세션 쿠키가 살아 있는 채로 사용자가 forget
    await keep.forget()
    assert.equal(fs.existsSync(file), false, '디스크의 로그인 사이트 목록은 지워져야 한다(다음 실행에 이어지지 않음)')
    assert.equal(createLoginSites({ file }).size(), 0)
    // 이번 실행 동안: 같은 인증 세션을 쓰는 새 탭이 평범한 업무 화면(비밀번호 칸 없음)을 열었다
    world.pw = 0
    world.url = 'http://127.0.0.1:9/app/work'
    await tabs.create({ url: 'about:blank' })
    assert.equal(tabs.strictOf('t1'), true, '이미 엄격한 탭의 표지는 남는다(지금도 맞음)')
    assert.equal(tabs.strictOf('t2'), true, 'forget 뒤 같은 호스트(같은 인증 세션)의 새 탭이 로그인 안 한 탭으로 분류됨')
    // 핸들러에서 보이는 결과: 새 탭에서 eval 이 엔진에 닿지 않는다
    const calls = []
    const handle = createAppHandler({ tabs, engine: { run: async (id, ep, args) => (calls.push(args), { success: true, data: { result: 1 } }) }, loginKeep: keep, settleMs: 0 })
    const r = await handle({ op: 'run', tab: 't2', args: ['eval', 'document.cookie'] })
    assert.deepEqual(calls, [], `forget 뒤 새 탭의 eval 이 엔진에 나감(답 ${JSON.stringify(r).slice(0, 120)})`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
