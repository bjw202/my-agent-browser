// M9-6 must 3: 연결이 바뀐 뒤 앞 연결의 늦은 setAutoAttach 답이 새 연결의 쥠 셈을 깎지 않는다(앞 연결 답은 세대가 달라 무시).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import WebSocket from 'ws'
import { CdpWsProxy } from '../src/vendor/orca/cdp-ws-proxy.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function fakeWebContents() {
  const dbg = new EventEmitter()
  let attached = false
  dbg.isAttached = () => attached
  dbg.attach = () => { attached = true }
  dbg.detach = () => { attached = false }
  dbg.resolvers = []
  dbg.sendCommand = (method) => method === 'Target.setAutoAttach' ? new Promise((res) => dbg.resolvers.push(() => res({}))) : Promise.resolve({})
  const attach = (n) => dbg.emit('message', {}, 'Target.attachedToTarget', { sessionId: `child-${n}`, targetInfo: { targetId: `T${n}`, type: 'iframe', url: `http://localhost/${n}` }, waitingForDebugger: false })
  const detach = (n) => dbg.emit('message', {}, 'Target.detachedFromTarget', { sessionId: `child-${n}` })
  return { id: 1, debugger: dbg, isDestroyed: () => false, getTitle: () => 't', getURL: () => 'http://127.0.0.1/', dbg, attach, detach }
}
async function connect(endpoint) {
  const ws = new WebSocket(endpoint); const got = []
  ws.on('message', (d) => got.push(JSON.parse(d.toString())))
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej) })
  return { ws, got }
}
const names = (got) => got.map((m) => (m.method ? `${m.method.replace('Target.', '')}:${m.params?.sessionId ?? ''}` : `result:${m.id}`))
const AA = { autoAttach: true, flatten: true }
async function setup(t) {
  const wc = fakeWebContents(); const proxy = new CdpWsProxy(wc); t.after(() => proxy.stop())
  return { wc, endpoint: await proxy.start() }
}

test('앞 연결의 늦은 setAutoAttach 답이 새 연결의 쥠 셈을 깎아 새 연결 답 전에 알림이 나가지 않는다', async (t) => {
  const { wc, endpoint } = await setup(t)
  const a = await connect(endpoint)
  a.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: AA }))
  await sleep(50)
  const b = await connect(endpoint); t.after(() => b.ws.close()) // 연결 교체
  await sleep(100)
  b.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: AA }))
  await sleep(50)
  wc.attach(1) // b 의 답 전에 온 알림 → 쥐어야 한다
  await sleep(30)
  wc.dbg.resolvers.shift()() // a 의 늦은 답이 먼저 온다(b 의 것이 아님)
  await sleep(50)
  b.ws.send(JSON.stringify({ id: 2, method: 'Browser.getVersion', params: {} }))
  await sleep(150)
  // b 의 setAutoAttach(id 1) 답은 아직 안 나갔다. 알림은 그 답보다 먼저 나가면 안 된다.
  const n = names(b.got)
  assert.ok(!n.includes('attachedToTarget:child-1') || n.includes('result:1'), `b 의 답 전에 알림이 나갔다: ${n}`)
})
