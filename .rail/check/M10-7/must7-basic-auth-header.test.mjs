// M10-7 must 7 재현 (실제 앱): 기본 인증(401 + WWW-Authenticate)이 입력을 기다리는 탭의 snapshot 은 첫 줄에 탭·작업 공간 머리말(`[탭 …`)이 있어야 한다.
// [지금 실패해야 함] 지금은 첫 줄이 '기본 인증을 기다리는 중' 으로 시작한다. 인증 글자는 넣지 않는다(읽기만).
// [지금도 통과] 대조: 일반 탭 snapshot 은 첫 줄이 머리말이다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => {
    if (q.url.startsWith('/basic')) { r.writeHead(401, { 'www-authenticate': 'Basic realm="x"', 'content-type': 'text/html' }); return r.end('denied') }
    r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end('<!doctype html><title>p</title><body><button>B</button></body>')
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m107g')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
const base = () => `http://127.0.0.1:${srv.address().port}`
test('기본 인증 대기 탭 snapshot 의 첫 줄은 탭 머리말이어야 한다', async () => {
  const t = await env.open(base() + '/basic'); await sleep(800)
  const info = (await env.send({ op: 'tab-list' })).data.tabs.find((x) => x.id === t)
  assert.ok(info?.humanTurn?.auth, '기본 인증 대기 상태가 아님: ' + JSON.stringify(info))
  const r = await env.run(t, ['snapshot'])
  assert.equal(r.ok, true, JSON.stringify(r))
  const first = snapText(r).split('\n')[0]
  console.log(`  [사실] 첫 줄 앞 12자: ${first.slice(0, 12)}`)
  assert.match(first, /^\[탭 /, '첫 줄이 머리말이 아님: ' + first.slice(0, 40))
})
test('대조: 일반 탭 snapshot 첫 줄은 머리말', async () => {
  const t = await env.open(base() + '/'); await sleep(500)
  assert.match(snapText(await env.run(t, ['snapshot'])).split('\n')[0], /^\[탭 /)
})
