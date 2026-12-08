// M9-1 (가) 다리 단위: Target.setAutoAttach 답보다 먼저 온 자식 세션 알림(다른 출처 칸)을 쥐었다가 엔진의 다음 명령 때 받은 순서대로 내보낸다.
// 가짜 디버거(webContents)와 진짜 다리(CdpWsProxy)·진짜 웹소켓 클라이언트로 본다. 알림 내용은 그대로, 클라이언트가 바뀌면 버리고 다른 연결로 새지 않는다.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import WebSocket from 'ws'
import { CdpWsProxy } from '../src/vendor/orca/cdp-ws-proxy.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// setAutoAttach 의 답은 시험이 손으로 낸다(pendingAutoAttach 를 resolve).
function fakeWebContents() {
  const dbg = new EventEmitter()
  let attached = false
  dbg.isAttached = () => attached
  dbg.attach = () => { attached = true }
  dbg.detach = () => { attached = false }
  dbg.autoAttachResolvers = []
  dbg.sendCommand = (method) => {
    if (method === 'Target.setAutoAttach') return new Promise((resolve) => dbg.autoAttachResolvers.push(() => resolve({})))
    return Promise.resolve({})
  }
  const child = (n) => dbg.emit('message', {}, 'Target.attachedToTarget', { sessionId: `child-${n}`, targetInfo: { targetId: `T${n}`, type: 'iframe', url: `http://localhost/${n}` }, waitingForDebugger: false })
  return { id: 1, debugger: dbg, isDestroyed: () => false, getTitle: () => 't', getURL: () => 'http://127.0.0.1/', dbg, child }
}

async function connect(endpoint) {
  const ws = new WebSocket(endpoint)
  const got = []
  ws.on('message', (d) => got.push(JSON.parse(d.toString())))
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
  return { ws, got }
}
const names = (got) => got.map((m) => (m.method ? `${m.method}:${m.params?.sessionId ?? ''}` : `result:${m.id}`))

async function setup(t) {
  const wc = fakeWebContents()
  const proxy = new CdpWsProxy(wc)
  t.after(() => proxy.stop())
  const endpoint = await proxy.start()
  return { wc, proxy, endpoint }
}

test('답 전에 온 자식 알림은 쥐었다가, 답이 나가고 엔진의 다음 명령이 올 때 받은 순서대로 나간다', async (t) => {
  const { wc, endpoint } = await setup(t)
  const c = await connect(endpoint)
  t.after(() => c.ws.close())
  c.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: { autoAttach: true, waitForDebuggerOnStart: false, flatten: true } }))
  await sleep(50)
  wc.child(1)
  wc.child(2)
  await sleep(50)
  assert.deepEqual(names(c.got), [], '답 전에는 알림이 안 나간다')
  wc.dbg.autoAttachResolvers.shift()()
  await sleep(100)
  assert.deepEqual(names(c.got), ['result:1'], '답은 나갔고 알림은 아직 쥐고 있다')
  c.ws.send(JSON.stringify({ id: 2, method: 'Browser.getVersion', params: {} }))
  await sleep(150)
  assert.deepEqual(names(c.got), ['result:1', 'Target.attachedToTarget:child-1', 'Target.attachedToTarget:child-2', 'result:2'])
  const n1 = c.got.find((m) => m.params?.sessionId === 'child-1')
  assert.equal(n1.params.targetInfo.url, 'http://localhost/1', '내용은 바뀌지 않는다')
  assert.equal(n1.params.waitingForDebugger, false)
  // 한 번 내보낸 뒤에는 다시 안 나간다
  c.ws.send(JSON.stringify({ id: 3, method: 'Browser.getVersion', params: {} }))
  await sleep(100)
  assert.equal(c.got.filter((m) => m.method).length, 2)
})

test('setAutoAttach 가 없을 때 온 자식 알림은 쥐지 않고 바로 나간다(같은 출처 쪽은 달라지지 않음)', async (t) => {
  const { wc, endpoint } = await setup(t)
  const c = await connect(endpoint)
  t.after(() => c.ws.close())
  wc.child(7)
  await sleep(80)
  assert.deepEqual(names(c.got), ['Target.attachedToTarget:child-7'])
})

test('쥔 알림은 클라이언트가 바뀌면 버려져 새 연결로 새지 않는다', async (t) => {
  const { wc, endpoint } = await setup(t)
  const a = await connect(endpoint)
  a.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: { autoAttach: true, flatten: true } }))
  await sleep(50)
  wc.child(1)
  wc.dbg.autoAttachResolvers.shift()()
  await sleep(100)
  assert.deepEqual(names(a.got), ['result:1'])
  a.ws.close()
  await sleep(100)
  const b = await connect(endpoint)
  t.after(() => b.ws.close())
  b.ws.send(JSON.stringify({ id: 1, method: 'Browser.getVersion', params: {} }))
  await sleep(200)
  assert.deepEqual(names(b.got), ['result:1'], '새 연결은 이전 연결의 쥔 알림을 받지 않는다')
  assert.deepEqual(names(a.got), ['result:1'], '닫힌 연결에도 안 나간다')
})

test('답이 늦은 사이 연결이 바뀌어도(다른 연결이 새로 붙음) 늦은 답·쥔 알림이 새 연결로 가지 않는다', async (t) => {
  const { wc, endpoint } = await setup(t)
  const a = await connect(endpoint)
  a.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: { autoAttach: true, flatten: true } }))
  await sleep(50)
  wc.child(1)
  const b = await connect(endpoint) // 연결이 바뀜 — 다리가 앞 연결을 닫고 쥔 것을 비운다
  t.after(() => b.ws.close())
  await sleep(100)
  wc.dbg.autoAttachResolvers.shift()()
  b.ws.send(JSON.stringify({ id: 1, method: 'Browser.getVersion', params: {} }))
  await sleep(200)
  assert.deepEqual(names(b.got), ['result:1'], '새 연결이 받은 것은 자기 명령의 답뿐')
})

test('엔진이 다음 명령을 영영 안 보내도 쥔 알림은 안전 시계(3초)에 나가고 갇히지 않는다', { timeout: 15000 }, async (t) => {
  const { wc, endpoint } = await setup(t)
  const c = await connect(endpoint)
  t.after(() => c.ws.close())
  c.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: { autoAttach: true, flatten: true } }))
  await sleep(50)
  wc.child(1)
  wc.child(2)
  wc.dbg.autoAttachResolvers.shift()()
  await sleep(1500)
  assert.deepEqual(names(c.got), ['result:1'], '3초 전에는 아직 쥐고 있다(다음 명령을 기다림)')
  await sleep(2200)
  assert.deepEqual(names(c.got), ['result:1', 'Target.attachedToTarget:child-1', 'Target.attachedToTarget:child-2'], '다음 명령이 없어도 3초 뒤 순서대로 나간다')
})

test('답이 영영 안 와도(setAutoAttach 가 걸림) 쥔 알림은 안전 시계에 나가고, 다리를 끄면 비워져 아무것도 안 샌다', { timeout: 15000 }, async (t) => {
  const { wc, endpoint, proxy } = await setup(t)
  const c = await connect(endpoint)
  t.after(() => c.ws.close())
  c.ws.send(JSON.stringify({ id: 1, method: 'Target.setAutoAttach', params: { autoAttach: true, flatten: true } }))
  await sleep(50)
  wc.child(1)
  await sleep(3500)
  assert.deepEqual(names(c.got), ['Target.attachedToTarget:child-1'], '답이 없어도 알림은 갇히지 않는다')
  // 다리를 끄면 쥔 것과 시계가 비워진다
  wc.child(2)
  await proxy.stop()
  assert.equal(proxy.debuggerChannel.heldAttachEvents.length, 0)
  assert.equal(proxy.debuggerChannel.heldFlushTimer, null)
})
