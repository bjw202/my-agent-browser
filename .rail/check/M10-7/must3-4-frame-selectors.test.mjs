// M10-7 must 3·4 재현 (실제 앱). 쪽 쪽에서 클릭을 시험 서버(/hit)로 알려 직접 센다(도구 답만 보지 않음).
// must 3 [지금 실패해야 함]: 주 문서 단추의 loc=css:#shared 를 `frame @eN` 으로 칸을 고른 뒤 click 하면 안쪽 #shared 가 눌린다(안쪽 hit 0 이어야 함).
// must 4 [지금 실패해야 함]: 칸 안 `.dupe` 단추 둘일 때 `frame @eN` 뒤 click .dupe 는 거절(ok:false)이고 눌림 0 이어야 한다(지금 ok:true 로 첫 단추가 눌림).
// [지금도 통과] 대조: 칸을 고르지 않고 loc=css:#shared 를 누르면 바깥 단추만 눌린다. 칸 안에 하나뿐인 .solo 는 click 이 성공해 한 번 눌린다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const hits = []
const pages = {
  '/': `<!doctype html><title>f</title><body><button id=shared onclick="fetch('/hit?w=outer')">Outer</button><iframe src="/in" style="width:500px;height:300px"></iframe></body>`,
  '/in': `<!doctype html><title>in</title><body><button id=shared onclick="fetch('/hit?w=inner-shared')">Inner</button><button class=dupe onclick="fetch('/hit?w=dupe1')">D1</button><button class=dupe onclick="fetch('/hit?w=dupe2')">D2</button><button class=solo onclick="fetch('/hit?w=solo')">Solo</button></body>`,
}
let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x')
    if (u.pathname === '/hit') { hits.push(u.searchParams.get('w')); r.writeHead(204); return r.end() }
    r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(pages[u.pathname] ?? '')
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m107c')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
const count = (w) => hits.filter((x) => x === w).length
async function prep() {
  hits.length = 0
  const t = await env.open(`http://127.0.0.1:${srv.address().port}/`); await sleep(900)
  const s = snapText(await env.run(t, ['snapshot']))
  const f = /frame[^\n]*\[ref=(e\d+)\]/.exec(s)?.[1]
  const loc = /button "Outer"[^\n]*loc=(css:#shared)/.exec(s)?.[1]
  assert.ok(f && loc, '칸 머리 줄 또는 loc 없음:\n' + s)
  return { t, f: '@' + f, loc: 'loc=' + loc }
}

test('must 3: 주 문서에서 받은 loc=css:#shared 를 칸을 고른 뒤 쓰면 안쪽 단추를 누르면 안 된다', async () => {
  const { t, f, loc } = await prep()
  assert.equal((await env.run(t, ['frame', f])).ok, true)
  const r = await env.run(t, ['click', loc, '--timeout', '2000'])
  await sleep(500)
  await env.run(t, ['frame', 'main'])
  console.log(`  [사실] click ok=${r.ok} code=${r.code} 안쪽 hit=${count('inner-shared')} 바깥 hit=${count('outer')}`)
  assert.equal(count('inner-shared'), 0, `안쪽 #shared 가 눌림(답 ${JSON.stringify(r).slice(0, 160)})`)
})
test('대조(must 3): 칸을 고르지 않고 loc=css:#shared 를 누르면 바깥 단추만 눌린다', async () => {
  const { t, loc } = await prep()
  const r = await env.run(t, ['click', loc])
  await sleep(500)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(count('outer'), 1); assert.equal(count('inner-shared'), 0)
})
test('must 4: 칸 안 .dupe 가 둘에 맞으면 거절(후보)이고 아무것도 안 눌려야 한다', async () => {
  const { t, f } = await prep()
  assert.equal((await env.run(t, ['frame', f])).ok, true)
  const r = await env.run(t, ['click', '.dupe', '--timeout', '2000'])
  await sleep(500)
  await env.run(t, ['frame', 'main'])
  console.log(`  [사실] click .dupe ok=${r.ok} code=${r.code} dupe1=${count('dupe1')} dupe2=${count('dupe2')}`)
  assert.equal(r.ok, false, `둘에 맞는데 ok:true: ${JSON.stringify(r).slice(0, 200)}`)
  assert.equal(count('dupe1') + count('dupe2'), 0, '첫 단추가 눌림')
})
test('대조(must 4): 칸 안에 하나뿐인 .solo 는 click 이 성공해 한 번 눌린다', async () => {
  const { t, f } = await prep()
  assert.equal((await env.run(t, ['frame', f])).ok, true)
  const r = await env.run(t, ['click', '.solo', '--timeout', '3000'])
  await sleep(500)
  await env.run(t, ['frame', 'main'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(count('solo'), 1)
})
