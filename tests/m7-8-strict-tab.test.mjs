// M7-8 (D-18): 로그인한 탭 엄격 모드. 앱 없이 가짜 탭·가짜 엔진, 진짜 TabManager(가짜 electron 로더), 진짜 main.mjs(가짜 electron 로더)로 약속을 본다.
//  1) 정의 넷 각각으로 로그인한 탭이 되고 닫힐 때까지 안 풀린다  2) 로그인한 탭에서 허용 목록 밖 명령은 엔진 호출 0  3) 분류표와 엔진 도움말 대조(실행 파일을 그 자리에서 읽음)
//  4) 로그인 안 한 탭의 평상시 eval·프레임 읽기는 됨  5) 진짜 앱 핸들러(main.mjs)에서 탐침 함수가 없으면 로그인한 탭(조건 1)  6) mab js 에 관문 밖 손잡이 없음(조건 2)
// 비밀 글자는 모두 이 파일 안의 합성 글자.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { register } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createAppHandler, createHandler } from '../src/main/commands.mjs'
import { engineBinary } from '../src/main/engine.mjs'
import { createLoginKeep, createLoginSites } from '../src/main/login-keep.mjs'
import { ALL_KNOWN_OPTIONS, COMMANDS, GLOBAL_OPTIONS, classify, tableSize } from '../src/main/strict.mjs'
import { engineView } from '../src/main/commands.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const EP = `ws://127.0.0.1:49231/${'a'.repeat(64)}`

// ── 가짜 electron: tabs.mjs 에는 WebContentsView, main.mjs 에는 느슨한 모듈, 다리는 가짜 ──
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m78NewView() } }'), shortCircuit: true }
  if (s === 'electron' && from.includes('/src/main/main.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('const loose = () => new Proxy(function () {}, { get: (t, k) => (k === "then" ? undefined : k === "userAgentFallback" ? "x" : loose()), apply: () => loose(), construct: () => loose() }); export const app = loose(), BaseWindow = loose(), ipcMain = loose(), Notification = loose(), safeStorage = { isEncryptionAvailable: () => false }, session = loose(), WebContentsView = loose()'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m78Endpoint } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m78Endpoint = EP
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
const state = { probe: { count: 0, values: [], all: [], focused: false }, reject: false, url: 'http://127.0.0.1:9/x' }
const VIS_PROBE = { n: 0, kids: [], zero: false }
globalThis.__m78NewView = () => {
  const frame = { processId: 1, routingId: 1, get url() { return state.url }, frames: [], executeJavaScript: (code) => (String(code).includes('getClientRects') ? Promise.resolve(VIS_PROBE) : String(code).includes('localStorage') ? Promise.resolve([]) : state.reject ? Promise.reject(new Error('Script failed to execute')) : Promise.resolve(state.probe)) }
  const wc = loose({ id: 1, session: loose({ webRequest: loose({}), cookies: loose({}) }), debugger: loose({ isAttached: () => true, sendCommand: async () => ({ documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] }) }), mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => state.url, getTitle: () => 't', loadURL: async () => {} })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../src/main/tabs.mjs?m78')

async function makeTabs() {
  state.probe = { count: 0, values: [], all: [''].slice(1), focused: false }
  state.reject = false
  state.url = 'http://127.0.0.1:9/x'
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  tabs.log = () => {}
  await tabs.create({ url: 'about:blank' })
  return tabs
}

// ── 가짜 탭·엔진 ──
function fake({ tabs: over = {}, answer = () => ({ success: true, data: { result: 1 } }), ...opts } = {}) {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({ popups: [] }), cookieValuesOf: async () => [], allCookieValues: async () => [], ...over }
  const engine = { run: async (id, ep, args) => (calls.push(args), answer(args)) }
  const make = opts.app ? createAppHandler : createHandler
  return { calls, handle: make({ tabs, engine, settleMs: 0 }), tabs }
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })
const probe = (count, extra = {}) => ({ count, values: [], frames: [[]], focused: false, ...extra })

// ───────────── 1) 정의 넷 ─────────────
test('정의 1: 비밀번호 칸이 한 번이라도 있었던 탭은 칸이 사라져도 로그인한 탭으로 남는다(핸들러가 같은 정의로 셈)', async () => {
  let n = 1
  const s = fake({ tabs: { passwordInfo: async () => probe(n) } })
  const r1 = await run(s.handle, ['get', 'html', 'body'])
  assert.equal(r1.code, 'strict_tab')
  n = 0 // 칸이 사라짐
  const r2 = await run(s.handle, ['get', 'html', 'body'])
  assert.equal(r2.code, 'strict_tab', '닫힐 때까지 안 풀림')
  assert.equal((await run(s.handle, ['get', 'text', 'body'])).ok, true, '읽기 허용 목록은 그대로')
  assert.deepEqual(s.calls, [['get', 'text', 'body']])
})

test('정의 2: 로그인 꼴 사람 차례가 열린 적이 있는 탭은 풀려도 로그인한 탭, handoff 는 아님', async () => {
  let turn = { reason: 'newPasswordField' }
  const s = fake({ tabs: { passwordInfo: async () => probe(0), humanTurnOf: () => turn } })
  assert.equal((await run(s.handle, ['get', 'html', 'body'])).code, 'strict_tab')
  turn = null // 사람이 다 했음
  assert.equal((await run(s.handle, ['get', 'html', 'body'])).code, 'strict_tab', '풀린 뒤에도')
  const h = fake({ tabs: { passwordInfo: async () => probe(0), humanTurnOf: () => ({ reason: 'handoff' }) } })
  assert.equal((await run(h.handle, ['get', 'html', 'body'])).ok, true, '손으로 넘기기(handoff)는 로그인 꼴이 아님')
})

test('정의 4: 탐침 함수가 있는데 못 읽은(null) 탭은 로그인한 탭, 거절 코드는 옛 코드(secret_unreadable)가 먼저', async () => {
  let info = null
  const s = fake({ tabs: { passwordInfo: async () => info } })
  assert.equal((await run(s.handle, ['eval', '1'])).code, 'secret_unreadable')
  assert.equal((await run(s.handle, ['get', 'html', 'body'])).code, 'strict_tab')
  info = probe(0)
  assert.equal((await run(s.handle, ['get', 'html', 'body'])).code, 'strict_tab', '읽게 된 뒤에도 안 풀림')
  assert.equal(s.calls.length, 0)
})

test('정의 4 의 대화 상자: 대화 상자 때문에 못 읽은 것은 탐침 실패가 아니다', async () => {
  let dlg = { type: 'alert', message: 'x' }
  const s = fake({ tabs: { passwordInfo: async () => (dlg ? null : probe(0)), dialogOf: () => dlg } })
  assert.equal((await run(s.handle, ['dialog', 'accept'])).ok, true)
  dlg = null
  assert.equal((await run(s.handle, ['get', 'html', 'body'])).ok, true, '대화 상자 한 번에 영구 엄격이 되지 않는다')
})

test('진짜 TabManager: 정의 1·2·3·4 가 각각 strictOf·목록 strict 로 보이고 닫힐 때까지 안 풀린다', async () => {
  // 안 겪은 탭: strict 키 자체가 없다
  let tabs = await makeTabs()
  await tabs.passwordInfo('t1')
  assert.equal(tabs.strictOf('t1'), false)
  assert.ok(!('strict' in tabs.list()[0]), '엄격이 아니면 키를 넣지 않는다')
  // 1: 비밀번호 칸(보이든 숨든) — 읽은 칸 수가 0 이 돼도 안 풀림
  tabs = await makeTabs()
  state.probe = { count: 1, values: [], all: [''], focused: false }
  await tabs.passwordInfo('t1')
  assert.equal(tabs.strictOf('t1'), true)
  assert.equal(tabs.list()[0].strict, true)
  state.probe = { count: 0, values: [], all: [], focused: false }
  await tabs.passwordInfo('t1')
  assert.equal(tabs.strictOf('t1'), true, '칸이 사라져도 안 풀림')
  // 2: 로그인 꼴 사람 차례(풀림), handoff 는 아님
  tabs = await makeTabs()
  tabs.human.open('t1', 'handoff', 'http://127.0.0.1:9/x')
  assert.equal(tabs.strictOf('t1'), false)
  tabs.human.open('t1', 'newPasswordField', 'http://127.0.0.1:9/x') // handoff 중 로그인 꼴로 올라감
  assert.equal(tabs.strictOf('t1'), true)
  await tabs.humanDone('t1', { force: true })
  assert.equal(tabs.humanTurnOf('t1'), null)
  assert.equal(tabs.strictOf('t1'), true, '풀려도 안 풀림')
  // 3: 로그인 사이트 목록(호스트 이름)에 있는 사이트를 연 탭
  tabs = await makeTabs()
  const added = []
  tabs.setLoginSites({ has: (h) => h === '127.0.0.1', add: (h) => (added.push(h), true) })
  assert.equal(tabs.strictOf('t1'), true)
  state.url = 'http://example.invalid/'
  assert.equal(tabs.strictOf('t1'), true, '다른 주소로 가도 안 풀림')
  // 3(쓰기): 비밀번호 칸이 보인 사이트의 호스트 이름만 목록에 더한다
  tabs = await makeTabs()
  tabs.setLoginSites({ has: () => false, add: (h) => (added.push(h), true) })
  state.probe = { count: 1, values: [], all: [''], focused: false }
  await tabs.passwordInfo('t1')
  assert.deepEqual(added, ['127.0.0.1'])
  // 4: 탐침이 즉시 거절됨(예외) — 못 읽으면 엄격
  tabs = await makeTabs()
  state.reject = true
  assert.equal(await tabs.passwordInfo('t1'), null)
  assert.equal(tabs.strictOf('t1'), true)
  state.reject = false
  assert.equal(tabs.strictOf('t1'), true, '다시 읽혀도 안 풀림')
})

test('진짜 TabManager: 대화 상자 때문에 못 읽은 탐침(null)은 엄격 표시를 하지 않는다', async () => {
  const tabs = await makeTabs()
  tabs.get('t1').dialog = { type: 'alert', message: 'x' }
  assert.equal(await tabs.passwordInfo('t1'), null)
  assert.equal(tabs.strictOf('t1'), false)
})

test('로그인 사이트 목록: 호스트 이름만 0600 파일에, 껐다 켜도 이어지고, mab login forget 이 함께 지운다(쿠키 파일이 없어도)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm78-sites-'))
  try {
    const file = path.join(dir, 'login-sites.json')
    const sites = createLoginSites({ file })
    assert.equal(sites.add('Intranet.Example'), true)
    assert.equal(sites.add('intranet.example'), false)
    assert.equal(sites.has('INTRANET.example'), true)
    assert.equal((fs.statSync(file).mode & 0o777).toString(8), '600')
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), ['intranet.example'], '호스트 이름만(쿠키·표·값 없음)')
    assert.equal(createLoginSites({ file }).has('intranet.example'), true, '다시 켜도 이어짐')
    const keep = createLoginKeep({ cookies: { get: async () => [], set: async () => {}, on() {} }, crypto: { available: () => false, encrypt() {}, decrypt() {} }, file: path.join(dir, 'login', 'session-cookies.bin'), sites })
    await keep.forget() // 쿠키 파일은 없다
    assert.equal(sites.has('intranet.example'), true) // M7-13 must 7: 이번 실행의 보호 목록은 forget 뒤에도 앱이 꺼질 때까지 유지(디스크 파일만 지운다)
    assert.equal(fs.existsSync(file), false, 'forget 이 목록 파일도 지움')
    assert.equal(createLoginSites({ file }).size(), 0)
    // 핸들러의 login-forget 요청도 같은 길
    const s2 = createLoginSites({ file })
    s2.add('a.example')
    const keep2 = createLoginKeep({ cookies: { get: async () => [], set: async () => {}, on() {} }, crypto: { available: () => false, encrypt() {}, decrypt() {} }, file: path.join(dir, 'login', 'x.bin'), sites: s2 })
    const h = createHandler({ tabs: fake().tabs, engine: {}, loginKeep: keep2, settleMs: 0 })
    assert.equal((await h({ op: 'login-forget' })).ok, true)
    assert.equal(fs.existsSync(file), false) // M7-13 must 7: 디스크 파일은 지워지고, 이번 실행의 메모리 목록(size)은 그대로다
    assert.equal(createLoginSites({ file }).size(), 0)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// ───────────── 2) 허용 목록 밖은 엔진 호출 0 ─────────────
const strictTab = () => ({ strictOf: () => true, passwordInfo: async () => probe(0) })
const OUTSIDE = [
  ['eval', '1'], ['eval', '-b', 'MQ=='], ['eval', '--stdin'], ['wait', '--fn', 'true'], ['get', 'html', 'body'], ['get', 'attr', 'a', 'href'], ['get', 'styles', 'a'],
  ['cookies'], ['cookies', 'get'], ['cookies', 'set', 'a', 'b'], ['storage', 'local'], ['storage', 'session', 'get', 'k'], ['storage', 'local', 'set', 'k', 'v'],
  ['network', 'requests'], ['network', 'route', '**', '--abort'], ['network', 'request', '1'], ['console'], ['errors'], ['is', 'visible', 'a'], ['mouse', 'move', '1', '2'],
  ['set', 'viewport', '800', '600'], ['clipboard', 'read'], ['clipboard', 'paste'], ['pdf', 'a.pdf'], ['diff', 'snapshot'], ['trace', 'start'], ['record', 'start', 'a.webm'], ['highlight', 'a'],
  ['read'], ['pushstate', '/x'], ['a11y'], ['drag', 'a', 'b'], ['webmcp', 'list'], ['flow', 'steps'], ['react', 'tree'], ['vitals'], ['skills', 'get', 'core'], ['doctor'],
  ['close'], ['removeinitscript', '1'], ['confirm', '1'], ['deny', '1'], ['profiler', 'start'], ['state', 'list'], ['plugin', 'list'], ['find', 'text', 'x', 'eval'],
  ['get', 'title', '--user-agent', 'x'], ['snapshot', '--bogus-option'], ['click', '#a', '--bogus'],
]
for (const args of OUTSIDE) {
  test(`strict 탭: ${args.join(' ')} 는 엔진 호출 0, strict_tab(종료 코드 1 꼴, 한 줄 안내)`, async () => {
    const s = fake({ tabs: strictTab() })
    const r = await run(s.handle, args)
    assert.deepEqual(s.calls, [], `엔진이 불림: ${JSON.stringify(s.calls[0])}`)
    assert.equal(r.ok, false)
    assert.equal(r.code, 'strict_tab', JSON.stringify(r).slice(0, 120))
    assert.ok(!/\n/.test(r.error) && /mab|snapshot|get text/.test(r.error), '대신 할 길 한 줄')
  })
}
const INSIDE = [
  ['snapshot', '-i', '-c'], ['snapshot', '-s', '#a', '-d', '3'], ['get', 'text', 'body'], ['get', 'title'], ['get', 'url'], ['get', 'count', 'a'], ['get', 'box', 'a'],
  ['screenshot', '/tmp/m78.png'], ['screenshot', '--full', '/tmp/m78.png'], ['open', 'http://127.0.0.1:9/y'], ['navigate', 'http://127.0.0.1:9/y'], ['goto', 'http://127.0.0.1:9/y'], ['back'], ['forward'], ['reload'],
  ['click', '#a'], ['click', '@e3'], ['dblclick', '#a'], ['hover', '#a'], ['focus', '#a'], ['scroll', 'down', '100'], ['scrollintoview', '#a'], ['fill', '#u', 'x'], ['type', '#u', 'x'], ['press', 'Enter'],
  ['select', '#s', 'v'], ['check', '#c'], ['uncheck', '#c'], ['find', 'text', 'Go', 'click'], ['find', 'role', 'button', 'click', '--name', 'OK'], ['find', 'label', 'L', 'fill', 'x'], ['find', 'nth', '2', 'li', 'click'],
  ['wait', '#a'], ['wait', '500'], ['wait', '--text', 'x'], ['wait', '--url', '**/a'], ['wait', '--load', 'load'], ['dialog', 'status'], ['frame', '#f'], ['upload', '#f', new URL(import.meta.url).pathname],
  ['keyboard', 'type', 'a'], ['key', 'Tab'],
]
for (const args of INSIDE) {
  test(`strict 탭: 허용 목록 ${args.join(' ').slice(0, 50)} 는 엔진에 닿는다`, async () => {
    const s = fake({ tabs: strictTab() })
    const r = await run(s.handle, args)
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 160))
    assert.ok(s.calls.length > 0)
  })
}

// M7-13 must 2: get value 는 가시성·타입 답이 있어야 통과하므로(확인 못 하면 거절) 허용 목록 일괄 시험에서 빼고, 보이는 칸 통과는 아래 시험이 본다
test('strict 탭에서 get value: 숨은 칸(type=hidden·보이지 않음)은 거절, 보이는 칸은 통과', async () => {
  const mk = (type, visible) =>
    fake({ tabs: strictTab(), answer: (a) => (a[0] === 'get' && a[1] === 'attr' ? { success: true, data: { value: type } } : a[0] === 'is' ? { success: true, data: { visible } } : { success: true, data: { value: 'v' } }) })
  const hid = mk('hidden', true)
  assert.equal((await run(hid.handle, ['get', 'value', '#csrf'])).code, 'strict_tab')
  assert.ok(!hid.calls.some((a) => a[0] === 'get' && a[1] === 'value'), '값을 읽는 진짜 명령은 안 나감')
  const inv = mk('text', false)
  assert.equal((await run(inv.handle, ['get', 'value', '#x'])).code, 'strict_tab')
  const ok = mk('text', true)
  assert.equal((await run(ok.handle, ['get', 'value', '#user'])).ok, true)
})

test('거절 차례: 옛 코드(secret_input·human_turn·secret_script·secret_unreadable)가 먼저, 그 밖이 strict_tab', async () => {
  const pw = fake({ tabs: { passwordInfo: async () => probe(1, { focused: true }) }, answer: () => ({ success: true, data: { value: 'password' } }) })
  assert.equal((await run(pw.handle, ['press', 'a'])).code, 'secret_input')
  assert.equal((await run(pw.handle, ['eval', '1'])).code, 'secret_script')
  assert.equal((await run(pw.handle, ['get', 'html', 'body'])).code, 'strict_tab')
  const ht = fake({ tabs: { passwordInfo: async () => probe(0), humanTurnOf: () => ({ reason: 'newPasswordField' }) } })
  assert.equal((await run(ht.handle, ['click', '#a'])).code, 'human_turn')
  assert.equal((await run(ht.handle, ['eval', '1'])).code, 'human_turn')
  assert.equal((await run(ht.handle, ['get', 'html', 'body'])).code, 'strict_tab')
  assert.equal(pw.calls.filter((a) => a[0] !== 'get').length, 0)
})

test('시험 도우미 표지(helper) 길은 그대로: 시험 모드 채우기는 엔진에 안 닿고, 표지만으로 strict 탭 제한이 풀리지 않는다', async () => {
  const s = fake({ tabs: { ...strictTab(), helperFill: async () => true, helperOriginOf: () => 'http://127.0.0.1:9/' } })
  const h = createHandler({ tabs: s.tabs, engine: { run: async (id, ep, args) => (s.calls.push(args), { success: true, data: {} }) }, settleMs: 0, testMode: true })
  assert.equal((await h({ op: 'run', tab: 't1', args: ['fill', '#pw', 'x'], helper: true })).ok, true)
  assert.deepEqual(s.calls, [])
  assert.equal((await h({ op: 'run', tab: 't1', args: ['get', 'html', 'body'], helper: true })).code, 'strict_tab')
})

// ───────────── 모든 탭 거절·표에 없는 명령 ─────────────
const ALL_TABS = [
  ['state', 'save', 'a.json'], ['state', 'load', 'a.json'], ['network', 'har', 'start'], ['network', 'har', 'stop'], ['auth', 'list'], ['auth', 'login', 'x'], ['profiles'], ['window', 'new'], ['chat', 'hi'],
  ['inspect'], ['cookies', 'set', 'a', 'b', '--curl', 'f.txt'], ['open', 'http://x/', '--restore'], ['open', 'http://x/', '--headers', '{}'], ['set', 'credentials', 'u', 'p'], ['set', 'headers', '{}'],
  ['plugin', 'add', 'x'], ['plugin', 'run', 'x', 'y'], ['get', 'title', '--restore-save=always'], ['get', 'title', '--profile', 'Default'], ['get', 'title', '--auto-connect'], ['get', 'title', '--session-name', 'x'],
  ['frobnicate'], ['har', 'stop'], ['requests'],
]
for (const args of ALL_TABS) {
  test(`모든 탭 거절: ${args.join(' ')} 는 로그인 안 한 탭에서도 엔진 호출 0`, async () => {
    const s = fake({ tabs: { passwordInfo: async () => probe(0) } })
    const r = await run(s.handle, args)
    assert.deepEqual(s.calls, [])
    assert.equal(r.ok, false)
  })
}

test('로그인 안 한 탭: 평상시 eval·wait --fn·프레임 읽기·쿠키·저장소·network requests·get html 은 지금처럼 엔진에 닿는다', async () => {
  const s = fake({ tabs: { passwordInfo: async () => probe(0), humanTurnOf: () => null } })
  const list = [['eval', '1+1'], ['eval', "document.querySelector('frame[name=body]').contentDocument.body.innerText"], ['wait', '--fn', 'true'], ['get', 'html', 'body'], ['cookies'], ['storage', 'local'], ['network', 'requests'], ['set', 'viewport', '800', '600'], ['console']]
  for (const args of list) assert.equal((await run(s.handle, args)).ok, true, args.join(' '))
  assert.equal(s.calls.length, list.length)
})

// ───────────── 5) 조건 1: 진짜 앱 핸들러 ─────────────
test('조건 1: 앱 핸들러(createAppHandler)에서는 탐침 함수가 없는 탭이 로그인한 탭, 가짜 탭용 createHandler 는 로그인 안 한 탭', async () => {
  const app = fake({ app: true })
  assert.equal((await run(app.handle, ['eval', '1'])).code, 'strict_tab')
  assert.equal((await run(app.handle, ['get', 'html', 'body'])).code, 'strict_tab')
  assert.deepEqual(app.calls, [])
  assert.equal((await run(app.handle, ['get', 'text', 'body'])).ok, true)
  const plain = fake()
  assert.equal((await run(plain.handle, ['eval', '1'])).ok, true)
  // 탐침 함수가 주입돼 있고 칸이 없으면 앱 핸들러에서도 로그인 안 한 탭
  const probed = fake({ app: true, tabs: { passwordInfo: async () => probe(0) } })
  assert.equal((await run(probed.handle, ['eval', '1'])).ok, true)
})

test('조건 1 못박기: main.mjs 의 startService 가 만든 소켓 핸들러가 앱 핸들러다(진짜 main.mjs 를 가짜 electron 으로 띄워 소켓으로 확인)', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm78m-'))
  const sock = fs.mkdtempSync('/tmp/m78m-')
  process.env.MAB_NO_AUTOSTART = '1'
  process.env.MAB_HOME = home
  const env = { ...process.env, MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock, MAB_TEST_MODE: '1', MAB_QUIET: '1' }
  assert.ok(home.startsWith(os.tmpdir()) && env.HOME === process.env.HOME)
  let svc
  try {
    const { startService } = await import('../src/main/main.mjs')
    const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({}), scrub: (t) => t, cookieValuesOf: async () => [], allCookieValues: async () => [] } // 탐침 함수 없음
    svc = await startService(tabs, env)
    const { send } = await import('../src/cli/mab.mjs')
    const r = await send({ op: 'run', tab: 't1', args: ['get', 'html', 'body'] }, { sock: path.join(home, 'mab.sock') })
    assert.equal(r.code, 'strict_tab', JSON.stringify(r).slice(0, 200))
  } finally {
    await svc?.closeAll()
    delete process.env.MAB_NO_AUTOSTART
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sock, { recursive: true, force: true })
  }
})

// ───────────── 관문 ─────────────
test('관문: 저장소 값·다리 토큰·기억한 표 값은 로그인 안 한 탭의 eval 반환·오류·탭 목록·strict 탭의 읽기 답에서도 가려진다', async () => {
  const LS = 'SYNTHETIC-store-4c19d7e0aa'
  const T = 'SYNTHETIC-tkt-91ab33cd'
  const token = 'a'.repeat(64)
  const s = fake({
    tabs: { passwordInfo: async () => probe(0), storageValuesOf: async () => [LS], list: () => [{ id: 't1' }], urlOf: () => `http://127.0.0.1:9/cb?ticket=${T}`, lastSecretsOf: () => [] },
    answer: (a) => (a[0] === 'click' ? { success: false, error: `오류 ${LS} ${EP}` } : { success: true, data: { result: `값 ${LS} 표 ${T} 주소 ${EP}` } }),
  })
  const e = await run(s.handle, ['eval', 'x'])
  const bad = await run(s.handle, ['click', '#a'])
  const list = await s.handle({ op: 'tab-list' })
  for (const r of [e, bad, list]) {
    const t = JSON.stringify(r)
    assert.ok(!t.includes(LS) && !t.includes(T) && !t.includes(token), t.slice(0, 200))
  }
  const st = fake({ tabs: { ...strictTab(), storageValuesOf: async () => [LS] }, answer: () => ({ success: true, data: { text: `x ${LS}` } }) })
  assert.ok(!JSON.stringify(await run(st.handle, ['get', 'text', 'body'])).includes(LS))
})

// ───────────── 6) 조건 2: mab js 는 관문 밖 손잡이가 없다 ─────────────
test('조건 2: mab js 의 모든 걸음은 같은 소켓 요청이고 스크립트가 받는 손잡이에 관문 밖 길(send·소켓·엔진)이 없다', async () => {
  const { makeApi } = await import('../src/cli/script.mjs')
  const reqs = []
  const send = async (req) => (reqs.push(req), { ok: true, data: { tabs: [], spaces: [{ id: 's1', name: 'n', tabs: ['t1'] }], id: 't9', space: 's1', name: 'n', tab: 't1', result: 1, snapshot: '', title: '', url: '', text: '', count: 0, value: '' } })
  const api = makeApi({ send })
  assert.deepEqual(Object.keys(api).sort(), ['MabError', 'newSpace', 'newTab', 'release', 'sleep', 'space', 'spaces', 'tab', 'tabs'].sort())
  const p = api.tab('t1')
  assert.deepEqual(Object.getOwnPropertyNames(p).sort(), ['id', 'receipt'])
  const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(p)).filter((k) => k !== 'constructor')
  for (const k of methods) assert.ok(!/^(send|socket|engine|net|raw|cdp|ws)/i.test(k), k)
  // 모든 메서드를 불러 본다: 요청 op 는 mab 한 줄 명령과 같은 것뿐
  const skip = new Set(['frame', 'fetch'])
  for (const k of methods) {
    if (skip.has(k) || typeof p[k] !== 'function') continue
    try {
      await p[k]('a', 'b')
    } catch {}
  }
  await p.frame('f').text().catch(() => {})
  await p.fetch('http://x/').catch(() => {})
  await api.newTab('http://x/')
  await api.tabs()
  await (await api.newSpace('n')).newTab()
  const OPS = new Set(['run', 'tab-create', 'tab-list', 'tab-close', 'wait-human', 'handoff', 'takeover', 'space-create', 'space-list', 'space-finish', 'tab-adopt', 'tab-release'])
  assert.ok(reqs.length > 20)
  for (const r of reqs) assert.ok(OPS.has(r.op), `관문 밖 요청: ${r.op}`)
  // 엔진 명령 걸음(eval·html·attr·fetch·frame)도 모두 run 요청 → 앱의 같은 거절·관문
  const evalReq = reqs.find((r) => r.op === 'run' && r.args[0] === 'eval')
  assert.ok(evalReq)
  assert.ok(reqs.every((r) => r.op !== 'run' || (typeof r.tab === 'string' && Array.isArray(r.args))))
})

// ───────────── 3) 분류표 ↔ 엔진 도움말 ─────────────
const IGNORED = new Set(['--no-sandbox', '--disable-features', '--ignored', '--test-threads', '-g']) // 주 도움말 예시 글(다른 프로그램의 옵션)
test('분류표 대조: 엔진 0.43.0 도움말(주 도움말·명령별 --help)의 모든 명령·하위 명령·옵션이 표에 있다', () => {
  const dir = fs.mkdtempSync('/tmp/m78h-')
  fs.writeFileSync(path.join(dir, 'c.json'), '{}')
  const env = { PATH: process.env.PATH, AGENT_BROWSER_SOCKET_DIR: dir, AGENT_BROWSER_CONFIG: path.join(dir, 'c.json'), AGENT_BROWSER_NO_VERSION_CHECK: '1' }
  const help = (args) => {
    // 읽기 실패(비정상 종료·시간 초과)는 빈 글로 삼키지 않고 시험을 실패시킨다(M7-14 must 13)
    let out
    try {
      out = execFileSync(engineBinary(), args, { env, encoding: 'utf8', timeout: 15_000, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e) {
      assert.fail(`도움말 수집 실패: agent-browser ${args.join(' ')} (종료 ${e.status ?? e.signal ?? e.code})`)
    }
    assert.ok(String(out).trim().length > 0, `도움말이 비어 있음: agent-browser ${args.join(' ')}`)
    return out
  }
  try {
    assert.match(execFileSync(engineBinary(), ['--version'], { env, encoding: 'utf8' }), /0\.43\.0/, '표는 엔진 0.43.0 기준: 판을 올리면 다시 대조')
    const main = help(['--help'])
    assert.ok(main.length > 5000, '주 도움말을 읽지 못함')
    const texts = { main }
    for (const c of Object.keys(COMMANDS)) texts[c] = help([c, '--help'])
    // 명령: 주 도움말 "Core Commands" 부터 "Setup" 까지의 절에 나온 첫 낱말
    const head = main.slice(main.indexOf('Core Commands:'), main.indexOf('Snapshot Options:'))
    const SUBWORDS = new Set(['move', 'viewport', 'offline', 'media', 'route', 'unroute', 'requests', 'har', 'device', 'geo', 'headers', 'credentials', 'text', 'role', 'label', 'placeholder', 'alt', 'title', 'testid', 'first', 'last', 'nth', 'start', 'stop', 'tree', 'inspect', 'renders', 'suspense', 'list', 'get', 'path', 'save', 'run', 'steps', 'show', 'delete', 'login', 'add', 'result', 'cancel', 'invoke', 'down', 'up', 'wheel', 'enable', 'disable', 'status', 'snapshot', 'screenshot', 'url', 'local', 'session', 'cookies', 'storage', 'new', 'close', 'with', 'still', 'explicitly', 'references', 'guessing', 'npm', 'brew', 'cargo', 'agent-browser'])
    const cmdWords = new Set()
    for (const l of head.split('\n')) {
      const m = /^ {2}([a-z][a-z0-9-]*)(?=\s|$)/.exec(l)
      if (m) cmdWords.add(m[1])
    }
    const missingCmds = [...cmdWords].filter((w) => !(w in COMMANDS) && !SUBWORDS.has(w))
    assert.deepEqual(missingCmds, [], `표에 없는 명령: ${missingCmds}`)
    // 옵션
    const known = ALL_KNOWN_OPTIONS()
    const missingOpts = new Set()
    for (const [k, t] of Object.entries(texts)) for (const m of t.matchAll(/(?<![\w-])(--[a-z][a-z0-9-]*|-[a-zA-Z])(?![\w-])/g)) if (!known.has(m[1]) && !IGNORED.has(m[1])) missingOpts.add(`${m[1]} (${k})`)
    assert.deepEqual([...missingOpts], [], `표에 없는 옵션: ${[...missingOpts]}`)
    // 하위 명령: 명령별 도움말의 Subcommands·Operations·Settings·Types 절
    for (const [c, spec] of Object.entries(COMMANDS)) {
      if (!spec.subs) continue
      const t = texts[c]
      const m = /\n(?:Subcommands|Operations|Settings|Types):\n([\s\S]*?)\n\n/.exec(t)
      if (!m) continue
      const words = [...m[1].matchAll(new RegExp(`^ {2}(?:${c} )?([a-z][a-z0-9-]*)(?=\\s|$)`, 'gm'))].map((x) => x[1])
      const missing = words.filter((w) => !(w in spec.subs))
      assert.deepEqual(missing, [], `${c}: 표에 없는 하위 명령 ${missing}`)
    }
    // 주 도움말의 "명령 하위명령" 줄(webmcp·flow·react·stream·auth·plugin 처럼 명령별 도움말이 없는 것까지)
    for (const m of main.matchAll(/^ {2}(webmcp|flow|react|stream|dashboard|auth|plugin|session|skills|record|trace|profiler|diff|network|cookies|state) ([a-z][a-z0-9-]*)(?=\s{2,}|$|\s\[)/gm)) {
      assert.ok(!COMMANDS[m[1]].subs || m[2] in COMMANDS[m[1]].subs, `${m[1]} ${m[2]} 가 표에 없음`)
    }
    // 옵션을 명령별로 대조한다(M7-14 must 13): 명령별 도움말(Global Options·Examples 앞까지)에 나온 옵션 = 표의 그 명령 칸(opts·strictOpts)이어야 한다.
    //  도움말에 있는데 칸에 없으면 실패, 칸에 있는데 그 명령 도움말에 없으면(다른 명령에만 있어도) 실패. 명령별 도움말이 따로 없는 명령은 주 도움말 글이 그대로 나온다(아래에서 이름을 고정).
    const mainFirst = main.split('\n')[0]
    const noOwnHelp = Object.keys(COMMANDS).filter((c) => texts[c].split('\n')[0] === mainFirst)
    assert.deepEqual(noOwnHelp, ['webmcp', 'flow', 'react', 'vitals', 'pushstate', 'removeinitscript'], '명령별 도움말이 따로 없는 명령 목록이 바뀜: 엔진 판을 올렸으면 표와 다시 견준다')
    const OPT_RE = /(?<![\w-])(--[a-zA-Z][\w-]*|-[a-zA-Z])(?![\w-])/g
    const optsOf = (t) => {
      let body = t
      for (const mark of ['\nGlobal Options:', '\nExamples:']) { const i = body.indexOf(mark); if (i >= 0) body = body.slice(0, i) }
      return new Set([...body.matchAll(OPT_RE)].map((m) => m[1]))
    }
    // 명령별 도움말에는 없고 주 도움말에만 나오는 그 명령의 옵션(이름을 고정하고 주 도움말에 있는지도 본다)
    const MAIN_ONLY = { network: ['--resource-type'], cookies: ['--curl'] }
    for (const [c, os] of Object.entries(MAIN_ONLY)) for (const o of os) assert.ok(main.includes(o) && !optsOf(texts[c]).has(o) && !texts[c].includes(o), `${c} ${o}: 주 도움말에만 있어야 함`)
    const perCmd = []
    for (const [c, spec] of Object.entries(COMMANDS)) {
      if (noOwnHelp.includes(c)) continue
      const inHelp = optsOf(texts[c])
      const inTable = new Set([...(spec.opts ?? []), ...(spec.strictOpts ?? [])])
      // 도움말 → 표: 그 명령 도움말 본문(공통 옵션 절·예시 앞)의 옵션은 표의 그 명령 칸에 있어야 한다. 공통 옵션 이름이 글 속에 언급만 된 것은(표 앞쪽 공통 옵션표가 맡음) 제외.
      for (const o of inHelp) if (!inTable.has(o) && !(o in GLOBAL_OPTIONS)) perCmd.push(`${c}: 도움말에 있는 ${o} 가 표의 ${c} 칸에 없음`)
      // 표 → 도움말: 표의 그 명령 칸 옵션은 그 명령 도움말(예시 글 포함)에 나와야 한다
      for (const o of inTable) if (!texts[c].includes(o) && !(MAIN_ONLY[c] ?? []).includes(o)) perCmd.push(`${c}: 표의 ${c} 칸에 있는 ${o} 가 ${c} 도움말에 없음`)
    }
    assert.deepEqual(perCmd, [], `명령별 옵션 어긋남:\n${perCmd.join('\n')}`)
    // 별칭·짧은 명령도 표에 있다(명령별 도움말이 있어 위 명령별 옵션 대조를 이미 받는다. 존재도 한 번 더 확인)
    for (const alias of ['navigate', 'goto', 'frame', 'window', 'key', 'keydown', 'keyup']) assert.ok(alias in COMMANDS, alias)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  const size = tableSize()
  console.log(`  (분류표 크기: 명령 ${size.commands}, 하위 명령 ${size.subs}, 옵션 ${size.options}; 명령·하위 칸 허용 ${size.byTier.allow}·거절(로그인한 탭) ${size.byTier.strict}·거절(모든 탭) ${size.byTier.all}; 옵션 칸 허용 ${size.optionsByTier.allow}·거절(로그인한 탭) ${size.optionsByTier.strict}·거절(모든 탭) ${size.optionsByTier.all})`)
})

test('분류 판정 표본: engineView 로 뺀 명령·위치 인자와 옵션이 칸에 맞게 나뉜다', () => {
  const c = (args) => classify(args, engineView(args)).tier
  assert.equal(c(['click', '#a']), 'allow')
  assert.equal(c(['click', '#a', '--new-tab']), 'allow')
  assert.equal(c(['get', 'html', 'body']), 'strict')
  assert.equal(c(['wait', '#a', '--timeout', '5000']), 'allow')
  assert.equal(c(['wait', '--fn', 'x']), 'strict')
  assert.equal(c(['open', 'x', '--headers', '{}']), 'all')
  assert.equal(c(['cookies', 'set', 'a', 'b', '--curl', 'f']), 'all')
  // 겹친 이름 --state(wait 의 선택자 기다리기 옵션 ↔ 엔진 공통 인증 상태 옵션): 거절 쪽으로만 푼다(M7-14 must 13)
  assert.equal(c(['wait', '#a', '--state', 'visible']), 'all')
  assert.equal(c(['wait', '#a', '--state', './auth.json']), 'all')
  // 도움말에 나오지만 로그인한 탭에서 거절하는 명령 옵션(strictOpts)은 표에 없는 옵션처럼 strict
  assert.equal(c(['type', '#a', 'x', '--clear']), 'strict')
  assert.equal(c(['open', 'x', '--frame', 'f']), 'strict')
  assert.equal(c(['nope']), 'unknown')
  assert.equal(c(['fill', '#a', '-5']), 'allow', '글자로 넣는 음수·숫자는 옵션이 아니다')
  assert.ok(Object.keys(GLOBAL_OPTIONS).length > 40)
})
