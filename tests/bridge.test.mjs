// 다리(CdpWsProxy) 안전 약속: 127.0.0.1 에만 열림, 토큰 없는 요청·웹 페이지(Origin) 요청 거절, 앱 전체 원격 디버깅 스위치 없음.
// Electron 없이 돌도록 webContents 를 흉내 낸 가짜를 쓴다.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'
import { CdpWsProxy } from '../src/vendor/orca/cdp-ws-proxy.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function fakeWebContents(title = '가짜 탭') {
  const dbg = new EventEmitter()
  let attached = false
  dbg.isAttached = () => attached
  dbg.attach = () => { attached = true }
  dbg.detach = () => { attached = false }
  dbg.sent = []
  dbg.sendCommand = async (method, params) => {
    dbg.sent.push(method)
    if (method === 'Runtime.evaluate') return { result: { type: 'string', value: `${title}:${params.expression}` } }
    return {}
  }
  return { id: 1, debugger: dbg, isDestroyed: () => false, getTitle: () => title, getURL: () => 'https://example.test/' }
}

function get(port, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: urlPath, headers }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c))
      res.on('end', () => resolve({ status: res.statusCode, body }))
    }).on('error', reject)
  })
}

function wsOpen(url, headers = {}) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers })
    ws.once('open', () => resolve({ ok: true, ws }))
    ws.once('unexpected-response', (_req, res) => resolve({ ok: false, status: res.statusCode }))
    ws.once('error', (e) => resolve({ ok: false, error: e.message }))
  })
}

test('다리 주소는 127.0.0.1 과 64자 토큰이다', async (t) => {
  const proxy = new CdpWsProxy(fakeWebContents())
  t.after(() => proxy.stop())
  const endpoint = await proxy.start()
  assert.match(endpoint, /^ws:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{64}$/)
})

test('토큰이 없거나 틀리면 HTTP 도 웹소켓도 거절한다', async (t) => {
  const proxy = new CdpWsProxy(fakeWebContents())
  t.after(() => proxy.stop())
  const endpoint = await proxy.start()
  const { port, pathname } = new URL(endpoint)
  assert.equal((await get(port, '/json/version')).status, 404)
  assert.equal((await get(port, `/${'0'.repeat(64)}/json/version`)).status, 404)
  const good = await get(port, `${pathname}/json/version`)
  assert.equal(good.status, 200)
  assert.equal(JSON.parse(good.body).webSocketDebuggerUrl, endpoint)
  const bad = await wsOpen(`ws://127.0.0.1:${port}/`)
  assert.equal(bad.ok, false)
})

test('웹 페이지에서 온 요청(Origin 머리)과 다른 Host 는 403 으로 거절한다', async (t) => {
  const proxy = new CdpWsProxy(fakeWebContents())
  t.after(() => proxy.stop())
  const endpoint = await proxy.start()
  const { port, pathname } = new URL(endpoint)
  assert.equal((await get(port, `${pathname}/json/version`, { Origin: 'https://evil.test' })).status, 403)
  assert.equal((await get(port, `${pathname}/json/version`, { Host: `evil.test:${port}` })).status, 403)
  const ws = await wsOpen(endpoint, { Origin: 'https://evil.test' })
  assert.equal(ws.ok, false)
})

test('토큰이 맞으면 명령이 그 탭 디버거로만 간다(탭 둘이 섞이지 않음)', async (t) => {
  const a = fakeWebContents('탭A')
  const b = fakeWebContents('탭B')
  const pa = new CdpWsProxy(a)
  const pb = new CdpWsProxy(b)
  t.after(() => Promise.all([pa.stop(), pb.stop()]))
  const [ea, eb] = await Promise.all([pa.start(), pb.start()])
  assert.notEqual(ea, eb)
  const ask = async (endpoint) => {
    const { ws } = await wsOpen(endpoint)
    const reply = new Promise((resolve) => ws.on('message', (m) => resolve(JSON.parse(m))))
    ws.send(JSON.stringify({ id: 7, method: 'Runtime.evaluate', params: { expression: 'document.title' } }))
    const r = await reply
    ws.close()
    return r.result.result.value
  }
  assert.equal(await ask(ea), '탭A:document.title')
  assert.equal(await ask(eb), '탭B:document.title')
  assert.ok(a.debugger.sent.includes('Runtime.evaluate'))
  assert.ok(!b.debugger.sent.includes('Page.navigate'))
})

test('소스 어디에도 앱 전체를 여는 원격 디버깅 스위치가 없다', () => {
  // 예외는 이름으로 하나뿐(D-18, 조정자 허락 2026-12-08): src/main/strict.mjs 의 "모든 탭에서 거절" 칸, 엔진 connect 명령의 거절 옵션 목록 한 자리.
  // 그 밖의 파일이나 같은 파일의 다른 자리에 나오면 실패한다. 글자를 쪼개거나 이어 붙여 비켜 가지 않는다.
  const WORD = 'remote-debugging-port'
  const ALLOWED = path.join('src', 'main', 'strict.mjs')
  const hits = []
  const allowedLines = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(mjs|cjs|js|json|html)$/.test(e.name)) {
        const text = fs.readFileSync(p, 'utf8')
        if (!text.includes(WORD)) continue
        const rel = path.relative(ROOT, p)
        if (rel !== ALLOWED) hits.push(rel)
        else for (const line of text.split('\n')) if (line.includes(WORD)) allowedLines.push(line)
      }
    }
  }
  for (const d of ['src', 'bin', 'scripts']) if (fs.existsSync(path.join(ROOT, d))) walk(path.join(ROOT, d))
  const pkg = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')
  if (pkg.includes(WORD)) hits.push('package.json')
  assert.deepEqual(hits, [])
  // 거절 목록 한 자리에만: 한 줄, 그 줄에 한 번, 그 줄은 connect 의 모든 탭 거절(X) 칸
  assert.ok(allowedLines.length <= 1, `${ALLOWED} 에 ${allowedLines.length}줄`)
  for (const line of allowedLines) {
    assert.equal(line.split(WORD).length - 1, 1, `${ALLOWED} 한 줄에 여러 번`)
    assert.match(line, /^\s*connect:\s*\{\s*t:\s*X\s*,\s*opts:\s*\[\s*'--remote-debugging-port'\s*\]\s*\}/, `${ALLOWED}: 거절 목록 자리 밖`)
  }
})
