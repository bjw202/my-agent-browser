// M10-7 must 6 재현 (실제 시험 모드 앱, 설계 결정 거리): 출력 관문이 보기 전에 글을 80·40자 등으로 먼저 자르면, 경계에 걸친 합성 비밀번호는 전체와 못 맞춰 앞 조각이 응답에 남는다.
// 합성 비밀번호는 실행할 때마다 무작위로 만든 24자(진짜 비밀값 아님, 파일·로그에 글자를 남기지 않는다). 숨은 비밀번호 칸 값과 같은 합성 글을 단추 글·작업 공간 이름·대화 상자 문구·선택자에 앞 여백(글자 'q' 반복)과 함께 넣어 자르는 길이 경계에 걸치게 한다.
// 시험은 응답에서 합성 글 "전체" 와 "앞 10자 조각" 이 몇 번 나오는지만 센다. 단언: 앞 조각 0회(전체도 0회).
// [지금 실패해야 함] 자리마다 앞 조각이 남는지는 각 [사실] 줄이 보인다(남는 자리는 실패, 안 남는 자리는 지금도 통과). 대조: 경계 밖(자르지 않는 길이)에 둔 같은 합성 글은 관문이 전체를 가려 0회.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
const synth = Array.from(crypto.randomBytes(24), (b) => ALPHA[b % ALPHA.length]).join('')
const FRAG = synth.slice(0, 10)
const pad = (n) => 'q'.repeat(n)
const occ = (hay, needle) => (String(hay).split(needle).length - 1)
const dump = (r) => JSON.stringify(r)
const pw = `<input type=password value="${synth}" style="display:none">`

let env, srv
const front0 = frontApp()
const pages = {
  '/btn': (n) => `<!doctype html><title>b</title><body>${pw}<button class=dup>${pad(n)}${synth}</button><button class=dup>${pad(n)}${synth}</button></body>`,
  '/dlg': (n) => `<!doctype html><title>d</title><body>${pw}<script>setTimeout(()=>alert(${JSON.stringify(pad(n) + synth)}),200)</script></body>`,
  '/sel': (n) => `<!doctype html><title>s</title><body>${pw}<button class="${pad(n)}${synth}">A</button><button class="${pad(n)}${synth}">B</button></body>`,
  '/find': (n) => `<!doctype html><title>f</title><body>${pw}<button>${pad(n)}${synth}</button><button>${pad(n)}${synth}</button></body>`,
  '/plain': () => `<!doctype html><title>p</title><body>${pw}<button>x</button></body>`,
}
test.before(async () => {
  srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x')
    r.writeHead(200, { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' })
    r.end((pages[u.pathname] ?? (() => ''))(Number(u.searchParams.get('n') ?? 0)))
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m107f')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
const url = (p, n = 0) => `http://127.0.0.1:${srv.address().port}${p}?n=${n}`
const count = (name, r) => {
  const s = dump(r)
  const full = occ(s, synth), frag = occ(s, FRAG)
  console.log(`  [사실:${name}] 합성 전체 ${full}회 · 앞 조각 ${frag}회`)
  return { full, frag }
}

test('후보 글(여러 개 걸린 click, 80자): 앞 조각 0회', async () => {
  const t = await env.open(url('/btn', 70)); await sleep(700)
  const r = await env.run(t, ['click', '.dup', '--timeout', '1500'])
  assert.equal(r.code, 'ambiguous', '시험 쪽 문제: ' + dump(r).slice(0, 200))
  const c = count('후보 80자', r)
  assert.equal(c.full, 0); assert.equal(c.frag, 0, '후보 글에 비밀번호 앞 조각이 남음')
})
test('대조: 경계 밖(앞 여백 10자라 80자 안에 합성 글 전체가 들어감)이면 관문이 가려 0회', async () => {
  const t = await env.open(url('/btn', 10)); await sleep(700)
  const r = await env.run(t, ['click', '.dup', '--timeout', '1500'])
  assert.equal(r.code, 'ambiguous', dump(r).slice(0, 200))
  const c = count('후보 경계 밖', r)
  assert.equal(c.full, 0); assert.equal(c.frag, 0)
})
test('작업 공간 이름(머리말 40자): 앞 조각 0회', async () => {
  const made = await env.send({ op: 'space-create', name: pad(30) + synth, url: url('/plain') })
  assert.ok(made.ok, dump(made).slice(0, 200))
  const t = made.data.tab; await sleep(900)
  const r = await env.run(t, ['snapshot'])
  assert.equal(r.ok, true, dump(r).slice(0, 200))
  const head = snapText(r).split('\n')[0]
  assert.match(head, /작업 공간 s\d+/, '머리말이 작업 공간 줄이 아님')
  const c = count('작업 공간 머리말 40자', { head })
  assert.equal(c.full, 0); assert.equal(c.frag, 0, '머리말에 비밀번호 앞 조각이 남음')
})
test('대화 상자 문구(80자): 앞 조각 0회', async () => {
  const t = await env.open(url('/dlg', 70)); await sleep(1200)
  const r = await env.run(t, ['get', 'title'])
  assert.equal(r.code, 'dialog_open', '시험 쪽 문제: ' + dump(r).slice(0, 200))
  const c = count('대화 상자 80자', r)
  await env.run(t, ['dialog', 'dismiss']).catch(() => {})
  assert.equal(c.full, 0); assert.equal(c.frag, 0, '대화 상자 문구에 비밀번호 앞 조각이 남음')
})
test('선택자 80자 자르기(…>> nth=N 안내): 앞 조각 0회', async () => {
  const t = await env.open(url('/sel', 69)); await sleep(700)
  const sel = '.' + pad(69) + synth // 점 1 + 69 + 합성 앞 10자 = 80자 경계
  const r = await env.run(t, ['click', sel, '--timeout', '1500'])
  const c = count('선택자 80자(안내 문구)', r)
  assert.equal(r.code, 'ambiguous', '시험 쪽 문제: ' + dump(r).slice(0, 200))
  assert.equal(c.full, 0); assert.equal(c.frag, 0, '선택자 80자 자른 글에 비밀번호 앞 조각이 남음')
})
test('선택자 120자 자르기(첫 글): 앞 조각 0회', async () => {
  const t = await env.open(url('/sel', 109)); await sleep(700)
  const sel = '.' + pad(109) + synth // 120자 경계, 80자 자른 글에는 합성 글이 안 들어감
  const r = await env.run(t, ['click', sel, '--timeout', '1500'])
  const c = count('선택자 120자', r)
  assert.equal(r.code, 'ambiguous', '시험 쪽 문제: ' + dump(r).slice(0, 200))
  assert.equal(c.full, 0); assert.equal(c.frag, 0, '선택자 120자 자른 글에 비밀번호 앞 조각이 남음')
})
test('find text 값(80자 자르기): 앞 조각 0회', async () => {
  const t = await env.open(url('/find', 70)); await sleep(700)
  const r = await env.run(t, ['find', 'text', pad(70) + synth, 'click', '--timeout', '1500'])
  const c = count('find text 80자', r)
  assert.equal(r.code, 'ambiguous', '시험 쪽 문제: ' + dump(r).slice(0, 200))
  assert.equal(c.full, 0); assert.equal(c.frag, 0, 'find 글에 비밀번호 앞 조각이 남음')
})
