// M9-1 확인: 쥔 자식 알림의 순서·섞임 재현. 꺼낸 작업 트리(/tmp/m91chk)에서 돌린다(상대 경로 ../../../src).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import WebSocket from 'ws'
import { CdpWsProxy } from '../../../src/vendor/orca/cdp-ws-proxy.mjs'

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

test('쥔 attach 뒤에 온 같은 세션 detach 는 attach 보다 먼저 나가면 안 된다(순서 유지)', async (t) => {
  const { wc, endpoint } = await setup(t)
  const c = await connect(endpoint); t.after(() => c.ws.close())
  c.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: AA }))
  await sleep(50)
  wc.attach(1) // 쥠
  wc.detach(1) // 쥐지 않고 바로 나감 → attach 보다 먼저 엔진에 닿는다
  await sleep(50)
  wc.dbg.resolvers.shift()()
  await sleep(50)
  c.ws.send(JSON.stringify({ id: 2, method: 'Browser.getVersion', params: {} }))
  await sleep(150)
  const n = names(c.got)
  const ia = n.indexOf('attachedToTarget:child-1'); const id = n.indexOf('detachedFromTarget:child-1')
  assert.ok(ia < 0 || id < 0 || ia < id, `attach 가 detach 보다 먼저여야 한다(혹은 둘 다 없어야): ${n}`)
})

test('64개를 넘는 알림도 받은 순서를 지킨다(65번째가 앞 64개를 앞지르지 않음)', async (t) => {
  const { wc, endpoint } = await setup(t)
  const c = await connect(endpoint); t.after(() => c.ws.close())
  c.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: AA }))
  await sleep(50)
  for (let i = 1; i <= 66; i++) wc.attach(i)
  await sleep(50)
  wc.dbg.resolvers.shift()()
  await sleep(50)
  c.ws.send(JSON.stringify({ id: 2, method: 'Browser.getVersion', params: {} }))
  await sleep(250)
  const order = c.got.filter((m) => m.method === 'Target.attachedToTarget').map((m) => Number(m.params.sessionId.split('-')[1]))
  assert.deepEqual(order, [...order].sort((a, b) => a - b), `받은 순서 1..66 이어야 함: ${order.slice(0, 5)}…`)
  assert.equal(order.length, 66, '빠지는 알림 없음')
})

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
