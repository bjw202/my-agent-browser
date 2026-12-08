// M7-12 must 8: 출구마다 같은 가림 정책이 적용돼야 한다. (가) 소켓 서버가 예외 메시지를 관문 바깥에서 그대로 JSON 으로 보낸다.
// (나) 앱 기록의 TabManager.scrub 이 저장소 값·다리 토큰·주소에서 본 표 값을 가리지 않는다(응답 관문과 다름).
// 앱 없이: 진짜 startServer + createAppHandler(가짜 탭·엔진), 진짜 TabManager(가짜 electron 로더, M7-8 시험과 같은 꼴). 비밀은 합성 글자뿐, 횟수만 센다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import { register } from 'node:module'
import path from 'node:path'
import test, { mock } from 'node:test'
import { createAppHandler } from '../../../src/main/commands.mjs'
import { startServer } from '../../../src/main/server.mjs'

const count = (hay, needle) => String(hay).split(needle).length - 1
const TOKEN = 'b'.repeat(64)
const EP = `ws://127.0.0.1:49231/${TOKEN}`

// ── (가) 소켓 서버 ──
const ask = (sock, req) =>
  new Promise((resolve, reject) => {
    const c = net.connect(sock)
    let buf = ''
    c.setEncoding('utf8')
    c.on('data', (d) => (buf += d))
    c.on('end', () => resolve(buf))
    c.on('error', reject)
    c.write(JSON.stringify(req) + '\n')
  })

for (const [name, boom] of [
  ['탭 탐침이 던진 예외', (marker) => ({ passwordInfo: async () => { throw new Error(`탐침 실패 ${marker} ${EP}`) } })],
  ['엔진이 던진 예외', (marker) => ({ passwordInfo: async () => ({ count: 0, values: [], frames: [[]], focused: false }), __engineThrows: marker })],
]) {
  test(`must 8(가): 소켓 서버 — ${name} 의 메시지가 소켓 답에 원문으로 나가지 않는다(합성 표식·다리 토큰 0회)`, async () => {
    const MARK = 'SYNTHETIC-internal-4f81c9d2e7'
    const dir = fs.mkdtempSync('/tmp/m712-8-')
    const sock = path.join(dir, 's.sock')
    const extra = boom(MARK)
    const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], takeReceipt: () => ({}), humanTurnOf: () => null, cookieValuesOf: async () => [], allCookieValues: async () => [], ...extra }
    const engine = { run: async () => { if (extra.__engineThrows) throw new Error(`엔진 내부 오류 ${extra.__engineThrows} ${EP}`); return { success: true, data: {} } } }
    const server = await startServer(createAppHandler({ tabs, engine, settleMs: 0 }), { socketPath: sock })
    try {
      const raw = await ask(sock, { op: 'run', tab: 't1', args: ['get', 'text', 'body'] })
      const res = JSON.parse(raw)
      assert.equal(res.ok, false, '장면 점검: 예외가 답까지 올라와야 시험이 뜻이 있다: ' + raw.slice(0, 200))
      assert.equal(count(raw, MARK), 0, `예외 메시지 속 합성 표식이 소켓 답에 ${count(raw, MARK)}회: ${raw.slice(0, 200)}`)
      assert.equal(count(raw, TOKEN), 0, '다리 토큰이 소켓 답에 나감')
    } finally {
      await server.close()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
}

// ── (나) 앱 기록 scrub ──
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  const from = String(c.parentURL)
  if (s === 'electron' && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class WebContentsView { constructor() { return globalThis.__m712NewView() } }'), shortCircuit: true }
  if (s.endsWith('cdp-ws-proxy.mjs') && from.includes('/src/main/tabs.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export class CdpWsProxy { async start() { return globalThis.__m712Endpoint } stop() {} close() {} }'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
globalThis.__m712Endpoint = EP
const loose = (over) => new Proxy(over, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) })
const world = { storage: [], url: 'http://127.0.0.1:9/x' }
globalThis.__m712NewView = () => {
  const frame = { processId: 1, routingId: 1, get url() { return world.url }, frames: [], executeJavaScript: (code) => (String(code).includes('getClientRects') ? Promise.resolve({ n: 0, kids: [], zero: false }) : String(code).includes('localStorage') ? Promise.resolve(world.storage) : Promise.resolve({ count: 0, values: [], all: [], focused: false })) }
  const wc = loose({ id: 1, session: loose({ webRequest: loose({}), cookies: loose({ get: async () => [] }) }), debugger: loose({ isAttached: () => true, sendCommand: async () => ({ documents: [{ nodes: { nodeName: [], attributes: [] } }], strings: [] }) }), mainFrame: { ...frame, framesInSubtree: [frame] }, isDestroyed: () => false, isLoading: () => false, getURL: () => world.url, getTitle: () => 't', loadURL: async () => {} })
  return loose({ webContents: wc })
}
const { TabManager } = await import('../../../src/main/tabs.mjs?m712-8')

async function makeTabs() {
  const win = loose({ isDestroyed: () => false, getContentBounds: () => ({ width: 800, height: 600 }), contentView: loose({}) })
  const tabs = new TabManager(win)
  await tabs.create({ url: 'about:blank' })
  return tabs
}

test('must 8(나): 앱 기록 scrub 이 저장소 값·다리 토큰·주소에서 본 표 값을 가린다(응답 관문과 같은 정책)', async () => {
  const STORE = 'SYNTHETIC-store-7c2e91ab55'
  const TICKET = 'SYNTHETIC-tkt-0d3f88c1b6'
  world.storage = [STORE]
  world.url = `http://127.0.0.1:9/cb?ticket=${TICKET}&next=%2F`
  const tabs = await makeTabs()
  await tabs.storageValuesOf('t1', { fresh: true }) // 앱이 이 탭의 저장소 값을 알고 있는 상태
  assert.equal(tabs.cachedStorageValues().includes(STORE), true, '장면 점검: 탭이 저장소 값을 알고 있어야 한다')
  assert.equal(tabs.endpointOf('t1'), EP, '장면 점검: 다리 주소가 있어야 한다')
  const line = `기록 한 줄: 저장소 ${STORE} / 표 ${TICKET} / 다리 ${TOKEN}`
  const out = tabs.scrub(line)
  assert.equal(count(out, STORE), 0, `scrub 뒤 저장소 값 ${count(out, STORE)}회`)
  assert.equal(count(out, TOKEN), 0, `scrub 뒤 다리 토큰 ${count(out, TOKEN)}회`)
  assert.equal(count(out, TICKET), 0, `scrub 뒤 주소에서 본 표 값 ${count(out, TICKET)}회`)
})

test('must 8(나): 앱이 쓰는 기록 함수(tabs.log)가 내는 글에도 같은 가림이 적용된다', async () => {
  const STORE = 'SYNTHETIC-store-19be44d0aa'
  world.storage = [STORE]
  world.url = 'http://127.0.0.1:9/x'
  const tabs = await makeTabs()
  await tabs.storageValuesOf('t1', { fresh: true })
  const logged = []
  const m = mock.method(console, 'log', (...a) => logged.push(a.join(' ')))
  try {
    tabs.log(`탭 t1 이벤트 ${STORE} ${TOKEN}`)
  } finally {
    m.mock.restore()
  }
  const all = logged.join('\n')
  assert.ok(all.includes('[mab]'), '장면 점검: 기록이 한 줄 나가야 한다')
  assert.equal(count(all, STORE), 0, `앱 기록에 저장소 값 ${count(all, STORE)}회`)
  assert.equal(count(all, TOKEN), 0, '앱 기록에 다리 토큰')
})
