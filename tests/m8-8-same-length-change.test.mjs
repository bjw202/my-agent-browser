// M8-6 must 4 재현(진짜 앱): 글자 길이·요소 수가 같게 글자와 색만 200ms 마다 바뀌는 쪽은 "조용하지 않다". 단추가 3.2초 뒤 생기면 click 은 성공해야 하고 2초에 not_found_quiet 로 끊으면 안 된다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { startEnv, timed } from './m8-8-env.mjs'

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>SAMELEN</title></head><body><p id="t" style="color:#111">AAAA</p><div id="host"></div><script>
let i = 0
setInterval(() => { i++; const t = document.getElementById('t'); t.textContent = i % 2 ? 'BBBB' : 'AAAA'; t.style.color = i % 2 ? '#c00' : '#111' }, 200)
setTimeout(() => { const b = document.createElement('button'); b.id = 'go'; b.textContent = '단추'; b.onclick = () => { document.title = 'SAMELEN-clicked' }; document.getElementById('host').appendChild(b) }, 3200)
</script></body></html>`

test('같은 길이로 바뀌는 쪽: 2초에 not_found_quiet 로 끊지 않고 단추가 생기면 click 성공', async () => {
  const srv = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(PAGE) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const env = await startEnv('s')
  try {
    const tab = await env.open(`http://127.0.0.1:${srv.address().port}/`)
    const { r, ms } = await timed(() => env.run(tab, ['click', '#go']))
    assert.notEqual(r.code, 'not_found_quiet', `화면이 계속 바뀌는데 ${ms}ms 에 조용하다고 끊음: ${JSON.stringify(r).slice(0, 200)}`)
    assert.equal(r.ok, true, `${ms}ms ${JSON.stringify(r).slice(0, 200)}`)
  } finally { await env.stop(); srv.close() }
})
