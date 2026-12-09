// M10-5-fix: 같은 이름이 둘이 된 뒤 loc=role·text= 는 거절(후보 셋·값 없음), 하나만 걸리면 그대로 성공. 재현 .rail/check/M10-5/must1-role-text-dup.test.mjs 와 같은 것을 본다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from './m9-1-env.mjs'
const page = `<!doctype html><title>a</title><body><button id=only onclick="document.title='ORIGINAL'">Solo</button><button style="display:none" onclick="document.title='HID'">Solo</button></body>`
let env, srv, base; const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(page) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${srv.address().port}`
  env = await startEnv('m105f')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
const title = async (t) => (await env.run(t, ['get', 'title'])).data?.title
const dup = (t) => env.run(t, ['eval', `const b=document.createElement('button');b.textContent='Solo';b.onclick=()=>{document.title='DUP'};document.body.prepend(b)`])
test('보이는 것이 하나뿐이면(숨은 것이 같은 이름이어도) text=·loc=role 은 그대로 성공', async () => {
  const t = await env.open(`${base}/`); await sleep(600)
  const a = await env.run(t, ['click', 'text=Solo', '--timeout', '1500'])
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(await title(t), 'ORIGINAL')
  await env.run(t, ['eval', `document.title='a'`])
  const b = await env.run(t, ['click', 'loc=role:button[name="Solo"]', '--timeout', '1500'])
  assert.equal(b.ok, true, JSON.stringify(b)); assert.equal(await title(t), 'ORIGINAL')
})
test('둘이 된 뒤 text= 는 거절(ambiguous)·아무것도 안 눌림', async () => {
  const t = await env.open(`${base}/`); await sleep(600); await dup(t)
  const r = await env.run(t, ['click', 'text=Solo', '--timeout', '1500'])
  assert.equal(r.ok, false); assert.equal(r.code, 'ambiguous', JSON.stringify(r))
  assert.match(r.error, /2개에 걸려/)
  assert.equal(await title(t), 'a')
})
test('둘이 된 뒤 loc=role·find role 도 거절·아무것도 안 눌림', async () => {
  const t = await env.open(`${base}/`); await sleep(600); await dup(t)
  const r = await env.run(t, ['click', 'loc=role:button[name="Solo"]', '--timeout', '1500'])
  assert.equal(r.ok, false); assert.equal(r.code, 'ambiguous', JSON.stringify(r))
  const r2 = await env.run(t, ['find', 'role', 'button', 'click', '--name', 'Solo', '--exact'])
  assert.equal(r2.code, 'ambiguous', JSON.stringify(r2))
  assert.equal(await title(t), 'a')
})
