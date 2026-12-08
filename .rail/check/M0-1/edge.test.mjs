import assert from 'node:assert/strict'
import net from 'node:net'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import WebSocket from 'ws'
import { CdpWsProxy } from '../../../src/vendor/orca/cdp-ws-proxy.mjs'

function fake() {
  const d = new EventEmitter(); let a = false
  d.isAttached = () => a; d.attach = () => { a = true }; d.detach = () => { a = false }
  d.sendCommand = async () => ({})
  return { id: 1, debugger: d, isDestroyed: () => false, getTitle: () => 't', getURL: () => 'about:blank' }
}
const raw = (port, req) => new Promise((res) => {
  const s = net.connect(port, '127.0.0.1', () => s.write(req))
  let b = ''; s.on('data', (c) => (b += c)); s.on('close', () => res(b)); setTimeout(() => { s.destroy() }, 500)
})
const status = (r) => Number(r.split(' ')[1])

test('경계: 토큰 변형·빈 Origin·Host 변형은 모두 거절', async (t) => {
  const p = new CdpWsProxy(fake()); t.after(() => p.stop())
  const ep = await p.start(); const u = new URL(ep); const port = u.port; const tok = u.pathname.slice(1)
  const H = `Host: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`
  assert.equal(status(await raw(port, `GET /${tok}/json/version HTTP/1.1\r\n${H}`)), 200)
  assert.notEqual(status(await raw(port, `GET /${tok.toUpperCase()}/json/version HTTP/1.1\r\n${H}`)), 200)
  assert.notEqual(status(await raw(port, `GET /${tok.slice(0, 63)}/json/version HTTP/1.1\r\n${H}`)), 200)
  assert.notEqual(status(await raw(port, `GET //${tok}/json/version HTTP/1.1\r\n${H}`)), 200)
  assert.notEqual(status(await raw(port, `GET /json/version?x=/${tok} HTTP/1.1\r\n${H}`)), 200)
  assert.equal(status(await raw(port, `GET /${tok}/json/version HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: \r\nConnection: close\r\n\r\n`)), 403)
  assert.equal(status(await raw(port, `GET /${tok}/json/version HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`)), 403)
  assert.equal(status(await raw(port, `GET /${tok}/json/version HTTP/1.1\r\nHost: 127.0.0.1:${port}.evil.test\r\nConnection: close\r\n\r\n`)), 403)
})

test('멈춘 뒤에는 접속 거절, 두 번째 접속은 첫 접속을 밀어낸다(여럿 동시 아님)', async (t) => {
  const p = new CdpWsProxy(fake())
  const ep = await p.start()
  const a = new WebSocket(ep); await new Promise((r) => a.once('open', r))
  const closed = new Promise((r) => a.once('close', r))
  const b = new WebSocket(ep); await new Promise((r) => b.once('open', r))
  await closed
  b.close(); await p.stop()
  const c = await new Promise((r) => { const w = new WebSocket(ep); w.once('open', () => r('open')); w.once('error', () => r('refused')) })
  assert.equal(c, 'refused')
})

test('안 열린 다리는 포트 0 주소를 내보내지 않는다/시작 전 stop 후 start 는 거절', async () => {
  const p = new CdpWsProxy(fake()); await p.stop()
  await assert.rejects(() => p.start())
})
