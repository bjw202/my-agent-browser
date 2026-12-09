// M11-8 재현 (1)(2): 실패 줄에 상태. 시험 모드 실제 앱(임시 MAB_HOME·짧은 /tmp 소켓 폴더, MAB_TEST_MODE=1·MAB_QUIET=1, 127.0.0.1 서버만, 내 pid 로만 끈다).
//  지금 실패해야 함: 시험 1 — 연결 거부 주소로 open 하면 code 가 nav_failed 이고 url·committed 가 소켓 답과 명령줄 `[nav_failed …]` 줄에 있어야 한다.
//  지금 실패해야 함: 시험 2 — 없는 요소 click 은 code not_found 와 지금 url 이 소켓 답과 명령줄 `[not_found …]` 줄에 있어야 한다.
//  지금도 통과해야 함(대조): 응답 없는 서버로 open --timeout 은 nav_timeout 과 url·committed 가 줄에 있다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { deadPort, frontApp, serve, sleep, startApp } from './m11-8-app.mjs'

const front = [frontApp()]
let app, site, hang, tab
const hangSockets = new Set()
test.before(async () => {
  site = await serve((req, res, u) => {
    if (u.pathname === '/page') { res.writeHead(200, { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' }); res.end('<!doctype html><title>p</title><body><button id=b>b</button></body>'); return true }
    return false
  })
  hang = await serve((req, res) => true) // 응답을 주지 않는 서버
  hang.srv.on('connection', (s) => hangSockets.add(s))
  app = await startApp('m118a')
  front.push(frontApp())
  tab = await app.open(site.base() + '/page')
})
test.after(async () => {
  for (const s of hangSockets) s.destroy()
  hang.srv.close(); site.srv.close()
  const left = await app.stop()
  front.push(frontApp())
  console.log(`앞 앱 이름 시작 전/중/뒤: ${front.map((f) => JSON.stringify(f)).join(' / ')} · 남은 엔진 pid 파일 ${left.daemonPidFiles} · 앱 종료 ${left.exited}`)
})

test('1. 연결 거부 주소로 open: code nav_failed, url·committed 가 소켓 답과 명령줄 줄에 있다', async () => {
  const port = await deadPort()
  const url = `http://127.0.0.1:${port}/dead`
  const r = await app.run(tab, ['open', url])
  console.log(`  [사실] 소켓 답 ok=${r.ok} code=${r.code} url=${JSON.stringify(r.url)} committed=${JSON.stringify(r.committed)} error=${String(r.error).slice(0, 120)}`)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'nav_failed', `code=${r.code}`)
  assert.ok(typeof r.url === 'string' && r.url.includes(String(port)), `url=${r.url}`)
  assert.equal(typeof r.committed, 'boolean', `committed=${r.committed}`)
  const c = await app.cli(['--tab', tab, 'open', url])
  const line = c.err.replace(/\n$/, '')
  console.log(`  [사실] 명령줄 종료 ${c.code} · 줄 수 ${line.split('\n').length} · 끝 ${line.slice(-160)}`)
  assert.equal(line.split('\n').length, 1)
  assert.match(line, /\[nav_failed\b[^\]]*\burl=[^\]]*\b/, line)
  assert.match(line, /\[[^\]]*\bcommitted=(true|false)/, line)
  assert.ok(line.includes(String(port)), '줄에 지금 주소(포트)가 없음')
})
test('대조: 응답 없는 서버로 open --timeout 1500 은 지금처럼 nav_timeout 이고 줄에 url·committed 가 있다', async () => {
  const url = `${hang.base()}/slow`
  const c = await app.cli(['--tab', tab, 'open', url, '--timeout', '1500'])
  const line = c.err.replace(/\n$/, '')
  console.log(`  [사실] 명령줄 종료 ${c.code} · 끝 ${line.slice(-160)}`)
  assert.match(line, /\[nav_timeout\b[^\]]*\burl=/, line)
  assert.match(line, /\[[^\]]*\bcommitted=(true|false)/, line)
})
test('2. 없는 요소 click --timeout 1500: code not_found 와 지금 url 이 소켓 답과 명령줄 줄에 있다', async () => {
  const t = await app.open(site.base() + '/page')
  const r = await app.run(t, ['click', '#없음', '--timeout', '1500'])
  console.log(`  [사실] 소켓 답 ok=${r.ok} code=${r.code} url=${JSON.stringify(r.url)} error=${String(r.error).slice(0, 120)}`)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'not_found', `code=${r.code}`)
  assert.ok(typeof r.url === 'string' && r.url.includes(`:${site.port}/page`), `url=${r.url}`)
  const c = await app.cli(['--tab', t, 'click', '#없음', '--timeout', '1500'])
  const line = c.err.replace(/\n$/, '')
  console.log(`  [사실] 명령줄 종료 ${c.code} · 끝 ${line.slice(-160)}`)
  assert.equal(line.split('\n').length, 1)
  assert.match(line, /\[not_found\b[^\]]*\burl=[^\]]*\/page/, line)
})
