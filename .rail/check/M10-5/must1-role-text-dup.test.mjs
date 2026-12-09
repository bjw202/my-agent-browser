// 확인 M10-5 must: 쪽이 바뀌어 같은 이름 요소가 둘이 된 뒤 `click loc=role:…`·`click text=…` 가 여러 개 걸림 거절 없이 첫 일치를 누른다(앞 snapshot 에서 가리킨 것이 아님).
// 완료 기준: 여러 개 걸린 동작은 곧바로 거절 + 후보 셋(G15), 엉뚱한 곳 누르기 0. 지금은 실패해야 한다(M10-4 의 loc=href 와 같은 꼴).
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'
const page = `<!doctype html><title>a</title><body><button id=only onclick="document.title='ORIGINAL'">Solo</button></body>`
let env, srv, base; const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(page) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${srv.address().port}`
  env = await startEnv('m105m1')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
const title = async (t) => (await env.run(t, ['get', 'title'])).data?.title
test('같은 이름이 둘이 된 뒤 loc=role·text= 는 거절돼야 한다(앞 것을 말없이 누르면 안 됨)', async () => {
  const t = await env.open(`${base}/`); await sleep(700)
  const s = snapText(await env.run(t, ['snapshot']))
  const loc = /button "Solo"[^\n]*loc=(role:[^\]]*\])/.exec(s)?.[1] ?? /button "Solo"[^\n]*loc=(css:[^\]]*)/.exec(s)?.[1]
  assert.ok(loc, s)
  await env.run(t, ['eval', `const b=document.createElement('button');b.textContent='Solo';b.onclick=()=>{document.title='DUP'};document.body.prepend(b)`])
  const sameText = (await env.run(t, ['click', 'text=Solo', '--timeout', '1500']))
  const t1 = await title(t)
  assert.equal(sameText.ok, false, `text=Solo 가 둘에 걸렸는데 성공: ${JSON.stringify(sameText)} title=${t1}`)
  await env.run(t, ['eval', `document.title='a'`])
  const byRole = await env.run(t, ['click', 'loc=role:button[name="Solo"]', '--timeout', '1500'])
  const t2 = await title(t)
  assert.equal(byRole.ok, false, `loc=role 이 둘에 걸렸는데 성공(title=${t2}): ${JSON.stringify(byRole)}`)
  assert.notEqual(t2, 'DUP')
})
