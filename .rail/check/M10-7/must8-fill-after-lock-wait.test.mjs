// M10-7 must 8 재현 (실제 시험 모드 앱, 설계 결정 거리): 선택자 fill 이 탭 자물쇠를 기다리는 사이 대상 칸이 비밀번호 칸(type=password)으로 바뀌면, 기다린 fill 이 엔진에 가서 쪽에 글자가 들어가는가.
// 순서: 앞 일 `wait 1800`(자물쇠 쥠) → `keyboard type`(독점, 줄에 섬) → `fill <대상> abc`(독점 뒤라 기다림). 시험이 0.6초 뒤 서버 단계를 올려 쪽 스크립트가 대상 칸을 type=password 로 바꾼다. 앞 일이 끝난 뒤 fill 이 돈다.
// 쪽 쪽에서 값 표본(150ms 마다 /val)·input 이벤트(/v)·type 바뀜(/type)을 시험 서버로 알려 직접 센다(도구 답만 보지 않음). 넣는 글자는 아무 글자 'abc'(비밀값 아님).
// (가) 주 문서의 선택자 칸 #t   (나) 칸(iframe) 안 칸을 ref(@eN)로 고름.
// 단언: 쪽 쪽 비지 않은 값 표본 0개·input 이벤트 0번(= 입력이 쪽에 안 들어감). 실제 결과는 아래 [사실] 줄과 실패/통과로 남긴다(통과면 "지금도 통과", 실패면 "지금 실패해야 함").
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const REPORT = (sel) => `
const el = document.querySelector('${sel}')
el.addEventListener('input', () => fetch('/v?id=' + encodeURIComponent(location.pathname) + '&x=' + encodeURIComponent(el.value)))
let flipped = false
setInterval(async () => {
  const n = Number(await (await fetch('/phase')).text())
  if (n >= 2 && !flipped) { flipped = true; el.type = 'password'; fetch('/type?id=' + encodeURIComponent(location.pathname) + '&t=password') }
  fetch('/val?id=' + encodeURIComponent(location.pathname) + '&v=' + encodeURIComponent(el.value) + '&t=' + el.type)
}, 100)`
const pages = {
  '/main': `<!doctype html><title>m</title><body><input type=text id=t placeholder=mainph><script>${REPORT('#t')}</script></body>`,
  '/frame': `<!doctype html><title>fr</title><body><iframe src="/inner" style="width:400px;height:120px"></iframe></body>`,
  '/inner': `<!doctype html><title>in</title><body><input type=text id=t placeholder=innerph><script>${REPORT('#t')}</script></body>`,
}
const st = { phase: 0, vals: {}, inputs: {}, flips: {} }
let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'); const id = u.searchParams.get('id')
    if (u.pathname === '/phase') { r.writeHead(200, { 'content-type': 'text/plain' }); return r.end(String(st.phase)) }
    if (u.pathname === '/val') { (st.vals[id] ??= []).push({ v: u.searchParams.get('v'), t: u.searchParams.get('t') }); r.writeHead(204); return r.end() }
    if (u.pathname === '/v') { (st.inputs[id] ??= []).push(u.searchParams.get('x')); r.writeHead(204); return r.end() }
    if (u.pathname === '/type') { st.flips[id] ??= Date.now(); r.writeHead(204); return r.end() }
    r.writeHead(200, { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' }); r.end(pages[u.pathname] ?? '')
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m107h')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
const base = () => `http://127.0.0.1:${srv.address().port}`

async function scenario(name, path, pageId, targetOf) {
  st.phase = 0; for (const k of ['vals', 'inputs', 'flips']) st[k] = {}
  const t = await env.open(base() + path); await sleep(900)
  const target = await targetOf(t)
  const holder = env.run(t, ['wait', '1800'])
  await sleep(150)
  const kb = env.run(t, ['keyboard', 'type', 'zzz'])
  await sleep(150)
  const tSent = Date.now()
  const pending = env.run(t, ['fill', target, 'abc'])
  await sleep(500)
  st.phase = 2
  const r = await pending
  await holder; await kb
  await sleep(700)
  const vals = (st.vals[pageId] ?? []).filter((x) => x.v !== '')
  const typed = (st.inputs[pageId] ?? []).filter((x) => x !== '')
  const flippedAfter = st.flips[pageId] - tSent
  console.log(`  [사실:${name}] fill 답 ok=${r.ok} code=${r.code} · 칸이 password 로 바뀜 ${flippedAfter}ms(fill 보낸 뒤) · 값 표본 ${(st.vals[pageId] ?? []).length}개 중 비지 않은 것 ${vals.length}개 · 쪽 쪽 input 이벤트 ${typed.length}번 · 본 값 ${JSON.stringify([...new Set(vals.map((x) => x.v))])}`)
  assert.ok(flippedAfter > 0, '칸이 fill 을 보낸 뒤에 바뀌어야 함(시험 쪽 문제)')
  assert.ok((st.vals[pageId] ?? []).some((x) => x.t === 'password'), '값 표본이 password 상태를 알리지 못함(시험 쪽 문제)')
  assert.deepEqual(typed, [], `비밀번호 칸이 된 대상에 입력됨(${typed.length}번), fill ok=${r.ok}`)
  assert.deepEqual(vals, [], `비밀번호 칸 값이 바뀜(표본 ${vals.length}개)`)
}
test('(가) 주 문서의 선택자 칸이 자물쇠 대기 중 type=password 가 되면 기다린 fill 은 쪽에 글자를 넣지 않는다', async () => {
  await scenario('가', '/main', '/main', async () => '#t')
})
test('(나) 칸(iframe) 안 ref 칸이 자물쇠 대기 중 type=password 가 되면 기다린 fill 은 쪽에 글자를 넣지 않는다', async () => {
  await scenario('나', '/frame', '/inner', async (t) => {
    const s = snapText(await env.run(t, ['snapshot']))
    const m = /textbox[^\n]*\[ref=(e\d+)/.exec(s)
    assert.ok(m, 'textbox ref 없음:\n' + s)
    return '@' + m[1]
  })
})
