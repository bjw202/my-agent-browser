// 화면 안에 보이는 position:fixed 단추(Help)가 기본 snapshot 에서 빠지면 AI 가 못 본다. 지금 실패해야 한다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const page = `<!doctype html><title>f</title><body style="margin:0"><div style="position:fixed;bottom:0;left:0"><button>Help</button></div><h1>Top</h1>${Array.from({ length: 40 }, (_, i) => `<p style="height:80px">para ${i} <a href="#a${i}">more</a></p>`).join('')}</body>`
let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(page) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('f10')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })

test('스크롤 0: 화면 맨 아래에 고정된 Help 단추는 화면 안이라 snapshot -i 에 남아야 한다', async () => {
  const t = await env.open(`http://127.0.0.1:${srv.address().port}/`)
  await sleep(500)
  const s = snapText(await env.run(t, ['snapshot', '-i']))
  assert.match(s, /button "Help"/, s)
})
test('스크롤 뒤: 고정 Help 단추는 여전히 화면 안이라 남아야 한다', async () => {
  const t = await env.open(`http://127.0.0.1:${srv.address().port}/`)
  await sleep(500)
  await env.run(t, ['scroll', 'down', '1500'])
  await sleep(300)
  const s = snapText(await env.run(t, ['snapshot', '-i']))
  assert.match(s, /button "Help"/, s)
})
