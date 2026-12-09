import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'
const page = `<!doctype html><title>start</title><body>
<a href="/hid" id="vis" onclick="document.title='vis-clicked';return false">Hid</a>
<div style="display:none"><a href="/hid" onclick="document.title='hidden-clicked';return false">Hid2</a></div>
<a href="/late" onclick="document.title='first-late';return false">Late</a>
<a href="/tok?token=SECRETTOK123&x=1">Tok</a>
<a href="/a" >Same</a><a href="/b">Same</a>
<div style="height:3000px"></div><a href="/far">Far</a>
</body>`
let env, srv, base; const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(page) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${srv.address().port}`
  env = await startEnv('l104p')
})
test.after(async () => { srv.close(); await env.stop() })
test('probe', async () => {
  const t = await env.open(`${base}/`); await sleep(600)
  const snap = snapText(await env.run(t, ['snapshot']))
  console.log(snap)
  const full = snapText(await env.run(t, ['snapshot', '--full']))
  console.log('FULL', full)
  // 쪽이 바뀐 뒤 같은 href 가 둘이 됨
  await env.run(t, ['eval', `const a=document.createElement('a');a.href='/late';a.textContent='Late';a.onclick=()=>{document.title='second-late';return false};document.body.prepend(a)`])
  const r = await env.run(t, ['click', 'loc=href:/late', '--timeout', '1500'])
  console.log('CLICK-LATE', JSON.stringify(r), (await env.run(t, ['get', 'title'])).data?.title)
})
