// M10-5 실제 앱(시험 모드·조용한 모드·임시 MAB_HOME): 여러 개 걸림 거절·후보, 낡은/모르는 ref, 엉뚱한 칸 채우기. 앞 앱 이름이 앞뒤로 같음을 적는다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from './m9-1-env.mjs'

const pages = {
  '/multi': `<!doctype html><title>m</title><body>
<button class=b>Alpha</button><button class=b>Beta</button><button class=b style="display:none">Gamma</button>
<input class=b type=password style="display:none" aria-label="PwLabel" value="PWSECRET-7731"><input class=b type=text aria-label="Name" value="FIELDVAL-5521">
<ul><li class=it onclick="document.title='I0'">i0</li><li class=it onclick="document.title='I1'">i1</li></ul></body>`,
  '/plain': `<!doctype html><title>p</title><body>
<button class=b onclick="document.title='B0'">One</button><button class=b onclick="document.title='B1'">Two</button>
<ul><li class=it onclick="document.title='I0'">i0</li><li class=it onclick="document.title='I1'">i1</li></ul>
<a href="/dup" onclick="document.title='first';return false">Dup</a><a href="/dup" onclick="document.title='second';return false">Dup</a></body>`,
  '/fill': `<!doctype html><title>f</title><body>
<label for=nm>Name</label><input id=nm>
<p id=txt>Hello para</p>
<input id=other autofocus aria-label=other>
<label for=dd>Dis</label><input id=dd disabled>
<label for=hh>Hid</label><input id=hh style="display:none"></body>`,
  '/frames': `<!doctype html><title>fr</title><body><button onclick="document.title='OUTER'">Outer</button><iframe name=kid srcdoc="<button onclick='parent.document.title=&quot;INNER&quot;'>Inner</button>"></iframe></body>`,
}
let env, srv, base
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { const p = pages[q.url.split('?')[0]]; r.writeHead(p ? 200 : 404, { 'content-type': 'text/html;charset=utf-8' }); r.end(p ?? 'no') })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${srv.address().port}`
  env = await startEnv('m105')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0, '앞 앱 이름이 그대로') })
const title = async (t) => (await env.run(t, ['get', 'title'])).data?.title
const open = async (p) => { const t = await env.open(base + p); await sleep(500); return t }

test('여러 개 걸린 click: 1초 안 거절, 후보 셋, 비밀번호 칸·칸 값 0회, 아무것도 안 눌림', async () => {
  const t = await open('/multi')
  const t0 = Date.now()
  const r = await env.run(t, ['click', '.b'])
  assert.ok(Date.now() - t0 < 1000, `${Date.now() - t0}ms`)
  assert.equal(r.ok, false)
  const msg = JSON.stringify(r)
  assert.equal(r.code, 'ambiguous', msg)
  assert.match(r.error, /5개/)
  assert.match(r.error, /Alpha/)
  assert.match(r.error, /Beta/)
  for (const bad of ['PWSECRET-7731', 'FIELDVAL-5521', 'PwLabel']) assert.ok(!msg.includes(bad), bad)
  assert.equal(await title(t), 'm')
  await env.send({ op: 'tab-close', tab: t })
})
test('>> nth=N 으로 고르면 그 하나만 눌린다, 같은 href 둘(loc=href)도 거절', async () => {
  const t = await open('/plain')
  const r = await env.run(t, ['click', '.it'])
  assert.equal(r.code, 'ambiguous', JSON.stringify(r))
  assert.equal(await title(t), 'p')
  const ok = await env.run(t, ['click', '.it >> nth=1'])
  assert.equal(ok.ok, true, JSON.stringify(ok))
  assert.equal(await title(t), 'I1')
  const d = await env.run(t, ['click', 'loc=href:/dup', '--timeout', '1500'])
  assert.equal(d.code, 'ambiguous', JSON.stringify(d))
  assert.equal(await title(t), 'I1')
  await env.send({ op: 'tab-close', tab: t })
})
test('낡은 ref 와 모르는 ref 의 글이 다르다(주 문서·칸 안), 엉뚱한 곳은 안 눌림', async () => {
  const t = await open('/frames')
  const snap = snapText(await env.run(t, ['snapshot']))
  const outer = /button "Outer"[^\n]*ref=(e\d+)/.exec(snap)?.[1]
  const inner = /button "Inner"[^\n]*ref=(e\d+)/.exec(snap)?.[1]
  assert.ok(outer && inner, snap)
  await env.run(t, ['reload']); await sleep(600)
  const s1 = await env.run(t, ['click', '@' + outer])
  const s2 = await env.run(t, ['click', '@' + inner])
  const u1 = await env.run(t, ['click', '@e97'])
  assert.ok(!s1.ok && !s2.ok && !u1.ok)
  for (const x of [s1, s2, u1]) assert.ok(/[가-힣]/.test(x.error) && !/Unknown ref/.test(x.error), JSON.stringify(x))
  assert.match(u1.error, /나온 적 없는/)
  assert.ok(!/나온 적 없는/.test(s1.error) && !/나온 적 없는/.test(s2.error))
  assert.notEqual(s1.error, u1.error)
  assert.notEqual(s2.error, u1.error)
  assert.equal(await title(t), 'fr')
  await env.send({ op: 'tab-close', tab: t })
})
test('로그인 안 한 탭 find fill: 일반 칸은 성공, 못 채우는·숨은·꺼진 칸은 ok 아님', async () => {
  const t = await open('/fill')
  const good = await env.run(t, ['find', 'label', 'Name', 'fill', 'GOODTEXT', '--exact'])
  assert.equal(good.ok, true, JSON.stringify(good))
  assert.equal((await env.run(t, ['get', 'value', '#nm'])).data?.value, 'GOODTEXT')
  for (const args of [['find', 'text', 'Hello para', 'fill', 'WRONG1'], ['find', 'label', 'Dis', 'fill', 'WRONG2', '--exact'], ['find', 'label', 'Hid', 'fill', 'WRONG3', '--exact']]) {
    const r = await env.run(t, args)
    console.log(args.slice(0, 3).join(' '), '→', JSON.stringify(r).slice(0, 300))
    assert.equal(r.ok, false, JSON.stringify(r))
    assert.match(r.error, /엉뚱한 칸/)
    assert.ok(!JSON.stringify(r).includes(args[4]), '넣은 글자를 되풀이하지 않는다')
  }
  await env.send({ op: 'tab-close', tab: t })
})
