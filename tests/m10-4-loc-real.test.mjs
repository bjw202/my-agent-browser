// M10-4 (G12·G18) 실제 앱: 스냅숏에 나온 loc= 를 그대로 복사해 click·fill 에 넣으면 의도한 요소가 눌리고 채워진다. 시험 모드 앱(조용한 모드·임시 앱 자리), 앞 앱 이름이 앞뒤로 같다.
// 비밀번호 칸은 loc 가 없고, 그 칸을 가리키는 loc 채우기는 엔진 전에 거절된다. 로그인·제출 없음(흉내 쪽만).
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from './m9-1-env.mjs'

const FILLED = 'REALVAL-5521'
const PW = 'PWREAL-8830'
const main = `<!doctype html><title>start</title><body>
<a href="/one">Solo link</a> <a href="/dup">Twice</a> <a href="/dup">Twice</a> <a href="/dup">Twice</a>
<input name="q" placeholder="Search"> <button id="b1" onclick="document.title='b1-clicked'">Go</button> <button onclick="document.title='go2'">Go</button>
<button onclick="document.title='saved'">Save</button></body>`
const login = `<!doctype html><title>login</title><body><input name="user" placeholder="User"><input name="pw" type="password" placeholder="Pass"></body>`
let env, srv, base
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(q.url.startsWith('/login') ? login : main) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${srv.address().port}`
  env = await startEnv('l104')
})
test.after(async () => { srv.close(); const left = await env.stop(); assert.equal(left.daemonPidFiles, 0); assert.equal(frontApp(), front0) })

// 스냅숏 글에서 이름 줄의 loc 를 꺼낸다(없으면 null). 대괄호 안 `loc=` 뒤 글을 그대로(복사해 쓰는 것과 같다).
const locOfLine = (snap, needle) => {
  const l = snap.split('\n').find((x) => x.includes(needle))
  assert.ok(l, `${needle} 줄이 없음:\n${snap}`)
  return /\[ref=e\d+, loc=(.+)\]/.exec(l)?.[1] ?? null
}

test('스냅숏 loc: 한 번 나오는 링크·이름 있는 칸·id 단추·유일 이름 단추에만, 같은 링크 셋·같은 이름 단추는 없음', async () => {
  const t = await env.open(`${base}/`)
  await sleep(500)
  const snap = snapText(await env.run(t, ['snapshot']))
  assert.equal(locOfLine(snap, 'link "Solo link"'), 'href:/one')
  assert.equal(snap.split('\n').filter((l) => l.includes('link "Twice"')).length, 3)
  for (const l of snap.split('\n').filter((l) => l.includes('link "Twice"'))) assert.ok(!l.includes('loc='), l)
  assert.equal(locOfLine(snap, 'textbox "Search"'), 'css:input[name="q"]')
  const gos = snap.split('\n').filter((l) => l.includes('button "Go"'))
  assert.equal(gos.length, 2)
  assert.equal(/loc=css:#b1/.test(gos[0]), true, gos[0]) // id 가 있는 쪽
  assert.ok(!gos[1].includes('loc='), gos[1])
  assert.equal(locOfLine(snap, 'button "Save"'), 'role:button[name="Save"]')
})

test('복사해 쓰기: loc=css 로 채우고(채운 값은 loc 에 없음), loc=role·loc=css·loc=href 로 눌러 의도한 요소가 눌린다', async () => {
  const t = await env.open(`${base}/`)
  await sleep(500)
  let snap = snapText(await env.run(t, ['snapshot']))
  const q = locOfLine(snap, 'textbox "Search"')
  const f = await env.run(t, ['fill', `loc=${q}`, FILLED])
  assert.equal(f.ok, true, JSON.stringify(f))
  snap = snapText(await env.run(t, ['snapshot']))
  for (const l of snap.split('\n')) { const m = /, loc=(.+)\]/.exec(l); if (m) assert.ok(!m[1].includes(FILLED), `loc 에 값: ${l}`) }
  assert.equal(locOfLine(snap, 'textbox "Search"'), q) // 값이 들어가도 loc 는 그대로
  const save = await env.run(t, ['click', `loc=${locOfLine(snap, 'button "Save"')}`])
  assert.equal(save.ok, true, JSON.stringify(save))
  assert.equal((await env.run(t, ['get', 'title'])).data.title, 'saved')
  const b1 = await env.run(t, ['click', `loc=${/loc=(css:#b1)/.exec(snap.split('\n').find((l) => l.includes('button "Go"')))[1]}`])
  assert.equal(b1.ok, true, JSON.stringify(b1))
  assert.equal((await env.run(t, ['get', 'title'])).data.title, 'b1-clicked')
  const go = await env.run(t, ['click', `loc=${locOfLine(snap, 'link "Solo link"')}`])
  assert.equal(go.ok, true, JSON.stringify(go))
  await sleep(500)
  assert.equal((await env.run(t, ['get', 'url'])).data.url, `${base}/one`)
})

test('쪽을 다시 불러 ref 가 낡아도 loc 는 산다', async () => {
  const t = await env.open(`${base}/`)
  await sleep(500)
  const snap = snapText(await env.run(t, ['snapshot']))
  const save = locOfLine(snap, 'button "Save"')
  await env.run(t, ['reload'])
  await sleep(500)
  const r = await env.run(t, ['click', `loc=${save}`])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal((await env.run(t, ['get', 'title'])).data.title, 'saved')
})

test('못 쓰는 loc 꼴은 한 줄 usage, 없는 loc 는 엔진의 not found 계열(엉뚱한 곳을 누르지 않음)', async () => {
  const t = await env.open(`${base}/`)
  await sleep(500)
  const bad = await env.run(t, ['click', 'loc=nonsense'])
  assert.equal(bad.code, 'usage', JSON.stringify(bad))
  const none = await env.run(t, ['click', 'loc=role:button[name="없는 단추"]', '--timeout', '1500'])
  assert.equal(none.ok, false, JSON.stringify(none))
  assert.equal((await env.run(t, ['get', 'title'])).data.title, 'start')
})

test('로그인 쪽: 비밀번호 칸 줄에 loc 가 없고 값이 0회, 그 칸을 가리키는 loc 채우기는 엔진 전에 거절된다', async () => {
  const t = await env.open(`${base}/login`)
  await sleep(700)
  const done = await env.send({ op: 'run', tab: t, args: ['fill', 'input[name="pw"]', PW], helper: true })
  assert.equal(done.ok, true, JSON.stringify(done))
  const snap = snapText(await env.run(t, ['snapshot']))
  assert.ok(!snap.includes(PW), '비밀번호 값이 스냅숏에 나감')
  const pwLine = snap.split('\n').find((l) => /textbox "Pass"|\[ref=e\d+\][^\n]*name:pw|textbox.*Pass/.test(l)) ?? ''
  assert.ok(pwLine, `비밀번호 칸 줄을 못 찾음(시험이 아무것도 보지 않게 되면 안 된다):\n${snap}`)
  assert.ok(!pwLine.includes('loc='), pwLine)
  const r = await env.run(t, ['fill', 'loc=css:input[name="pw"]', 'x'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'secret_input', JSON.stringify(r))
  const r2 = await env.run(t, ['fill', 'loc=role:textbox[name="Pass"]', 'x'])
  assert.equal(r2.code, 'secret_input', JSON.stringify(r2))
  assert.ok(!JSON.stringify([r, r2]).includes(PW))
})
