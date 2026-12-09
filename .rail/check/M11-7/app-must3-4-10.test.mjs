// M11-7 실제 앱 시험 묶음(앱 하나, 시험 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더·MAB_QUIET=1, HOME 그대로, 127.0.0.1 http 서버만, 내 pid 로만 끈다):
//  must 3 대조: 비밀번호 칸 없는 쪽의 prompt 에 글을 넣어 수락하면 쪽이 그 글을 받는다(지금도 통과해야 함, 판정 A 고침 뒤에도 통과해야 함).
//  must 4: 관문이 이미 아는 합성 표지(실행마다 무작위 24자, 진짜 비밀값 아님, 글자는 기록하지 않고 횟수만)를 표시 상한의 자르는 경계에 걸쳐 넣으면 응답에 표지 조각이 0 이어야 한다.
//          자리: prompt 문구·기본값(탭 300자 자름·탭 미리 읽기 2000자 자름), select 항목 글(400자 자름), screenshot --clip 오류의 경로(200자 자름). 지금 실패해야 함(조각이 남는 자리는 [사실] 줄에 횟수).
//          대조: 상한 안쪽에 둔 같은 표지는 전체 0회·조각 0회로 가려진다(깨지면 경계 조각이 재현 증거가 아님).
//  must 10: 501개짜리 select 에 없는 값을 요청하면 no_option 과 잘린 항목 목록(항목 501개…)이 함께 오고 엔진 select 는 0회여야 한다(지금 실패: 엔진으로 떨어짐). 대조: 있는 값 선택은 되고 엔진 select 1회.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { frontApp, sleep, startEnv } from '../../../tests/m9-1-env.mjs'

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
const S = Array.from(crypto.randomBytes(24), (b) => ALPHA[b % ALPHA.length]).join('') // 합성 표지: 글자를 파일·로그에 남기지 않는다
const FRAG = S.slice(0, 10)
const pad = (n) => 'q'.repeat(n)
const occ = (hay, needle) => String(hay).split(needle).length - 1
const dump = (r) => JSON.stringify(r)
const PW = `<input type=password value="${S}" style="display:none">`
const TYPED = '합성일반글-m117' // must 3 대조에 넣는 글(비밀값 아님)

const front = []
let env, srv
// 비밀번호 칸이 있는 쪽(127.0.0.1)을 연 뒤에는 같은 호스트 이름의 새 탭이 로그인한 탭이 되므로, 로그인 아닌 탭은 호스트 이름 localhost(같은 127.0.0.1 서버)로 연다.
const base = (host = '127.0.0.1') => `http://${host}:${srv.address().port}`
const pages = {
  // 숨은 비밀번호 칸 + prompt(문구 m자 앞 여백·기본값 d자 앞 여백 뒤에 합성 표지)
  '/prompt': (q) => `<!doctype html><title>p</title><body>${PW}<button id=b>p</button><script>document.getElementById('b').addEventListener('click', () => { window.got = prompt(${JSON.stringify(q.get('m') === '0' ? 'q' : pad(+q.get('m')) + S)}, ${JSON.stringify(q.get('d') === '0' ? 'x' : pad(+q.get('d')) + S)}) })</script></body>`,
  // 비밀번호 칸 없는 쪽의 prompt(must 3 대조)
  '/plain': () => `<!doctype html><title>pl</title><body><button id=b onclick="window.got = prompt('이름?', '기본값')">p</button></body>`,
  // 비밀번호 칸을 가진 다른 탭: 표지를 관문에 알린다
  '/holder': () => `<!doctype html><title>h</title><body>${PW}</body>`,
  // select: 첫 항목 글 앞에 여백 n 자 뒤 합성 표지(값은 비움)
  '/sel': (q) => `<!doctype html><title>s</title><body><select id=d><option value="">${pad(+q.get('n'))}${S}</option><option value=x>Two</option></select></body>`,
  '/big': () => `<!doctype html><title>big</title><body><select id=d>${Array.from({ length: 501 }, (_, i) => `<option value="opt${i}">Item ${i}</option>`).join('')}</select></body>`,
}
test.before(async () => {
  front.push(frontApp())
  srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    res.writeHead(200, { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' })
    res.end((pages[u.pathname] ?? (() => ''))(u.searchParams))
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m117', '.rail/check/M11-7/raw-select-main.mjs')
  front.push(frontApp())
})
let left
test.after(async () => {
  srv.close()
  left = await env.stop()
  front.push(frontApp())
  console.log(`앞 앱 이름 시작 전/중/뒤: ${front.map((f) => JSON.stringify(f)).join(' / ')} · 남은 엔진 pid 파일 ${left.daemonPidFiles}`)
  assert.equal(new Set(front).size, 1, '앞 앱 이름이 바뀜')
})
const openTab = async (p, host = '127.0.0.1') => { const t = await env.open(base(host) + p); await sleep(700); return t }
const openPlain = (p) => openTab(p, 'localhost')
const selectCalls = (tab) => {
  try { return fs.readFileSync(path.join(env.home, 'raw-select.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.tab === tab) } catch { return [] }
}
const count = (name, r) => {
  const s = dump(r)
  const c = { full: occ(s, S), frag: occ(s, FRAG) }
  console.log(`  [사실:${name}] 합성 전체 ${c.full}회 · 앞 조각 ${c.frag}회`)
  return c
}

test('시험 쪽 전제: 합성 표지를 관문에 알리는 탭이 있다(홀더 탭 탐침)', async () => {
  const h = await openTab('/holder')
  const r = await env.run(h, ['get', 'title'])
  assert.equal(r.ok, true, dump(r).slice(0, 200))
  assert.equal(count('홀더 응답', r).full, 0)
})

// ── must 3 대조 ──
test('must 3 대조: 비밀번호 칸 없는 쪽의 prompt 에 글을 넣어 수락하면 쪽이 그 글을 받는다', async () => {
  const t = await openPlain('/plain')
  const opened = await env.run(t, ['click', '#b'])
  assert.equal(opened.data?.receipt?.dialog?.type, 'prompt', dump(opened).slice(0, 200))
  const a = await env.run(t, ['dialog', 'accept', TYPED])
  console.log(`  [사실:must3 대조] accept ok=${a.ok} code=${a.code}`)
  assert.equal(a.ok, true, dump(a).slice(0, 200))
  const got = (await env.run(t, ['eval', 'window.got'])).data?.result
  assert.equal(got, TYPED)
  assert.ok(!dump(a).includes(TYPED), '답에 넣은 글이 있음')
})

// ── must 4: prompt ──
async function promptCase(q, via) {
  const t = await openTab(`/prompt?${q}`)
  assert.equal((await env.run(t, ['get', 'title'])).ok, true) // 숨은 비밀번호 칸을 먼저 읽어 표지를 관문에 알린다
  const opened = await env.run(t, ['click', '#b'])
  assert.equal(opened.data?.receipt?.dialog?.type, 'prompt', '시험 쪽 문제: ' + dump(opened).slice(0, 200))
  const st = await env.run(t, ['dialog', 'status'])
  await env.run(t, ['dialog', 'dismiss'])
  return { opened, st }
}
test('prompt 문구가 탭의 300자 자름에 걸치면(여백 290자) 표지 조각 0', async () => {
  const { opened, st } = await promptCase('m=290&d=0')
  const c = [count('prompt 문구 300자 영수증', opened), count('prompt 문구 300자 status', st)]
  assert.equal(c[0].frag + c[1].frag, 0, '응답에 표지 조각이 남음')
  assert.equal(c[0].full + c[1].full, 0)
})
test('prompt 기본값이 300자 자름에 걸치면(여백 290자) 표지 조각 0', async () => {
  const { opened, st } = await promptCase('m=0&d=290')
  const c = [count('prompt 기본값 300자 영수증', opened), count('prompt 기본값 300자 status', st)]
  assert.equal(c[0].frag + c[1].frag, 0, '응답에 표지 조각이 남음')
  assert.equal(c[0].full + c[1].full, 0)
})
test('prompt 문구·기본값이 탭 미리 읽기 2000자 자름에 걸쳐도(여백 1990자) 표지 조각 0', async () => {
  const { opened, st } = await promptCase('m=1990&d=1990')
  const c = [count('prompt 2000자 영수증', opened), count('prompt 2000자 status', st)]
  assert.equal(c[0].frag + c[1].frag, 0, '응답에 표지 조각이 남음')
})
test('대조: prompt 문구·기본값이 상한 안쪽(여백 10자)이면 관문이 전체를 가려 0', async () => {
  const { opened, st } = await promptCase('m=10&d=10')
  const c = [count('prompt 경계 안 영수증', opened), count('prompt 경계 안 status', st)]
  assert.equal(c[0].full + c[1].full, 0)
  assert.equal(c[0].frag + c[1].frag, 0, '시험 쪽 문제: 경계 안에서도 조각이 남으면 경계 재현 증거가 아님')
})

// ── must 4: select 항목 글 400자 ──
test('select --index 의 항목 글이 400자 자름에 걸치면(여백 390자) 표지 조각 0', async () => {
  const t = await openPlain('/sel?n=390')
  const r = await env.run(t, ['select', '#d', '--index', '0'])
  const c = count('select 항목 400자', r)
  assert.equal(c.frag, 0, '응답에 표지 조각이 남음: code=' + r.code)
  assert.equal(c.full, 0)
})
test('대조: select 항목 글이 상한 안쪽(여백 10자)이면 0', async () => {
  const t = await openPlain('/sel?n=10')
  const r = await env.run(t, ['select', '#d', '--index', '0'])
  const c = count('select 항목 경계 안', r)
  assert.equal(c.frag, 0); assert.equal(c.full, 0)
})

// ── must 4: clip 오류 경로 200자 ──
test('screenshot --clip 의 상대 경로 오류가 200자 자름에 걸치면(여백 190자) 표지 조각 0', async () => {
  const t = await openPlain('/sel?n=1')
  const r = await env.run(t, ['screenshot', '--clip', '1,1,10,10', pad(190) + S])
  assert.equal(r.code, 'usage', '시험 쪽 문제: ' + dump(r).slice(0, 120))
  const c = count('clip 경로 200자', r)
  assert.equal(c.frag, 0, '응답에 표지 조각이 남음'); assert.equal(c.full, 0)
})
test('대조: clip 경로가 상한 안쪽(여백 10자)이면 0', async () => {
  const t = await openPlain('/sel?n=1')
  const r = await env.run(t, ['screenshot', '--clip', '1,1,10,10', pad(10) + S])
  assert.equal(r.code, 'usage', '시험 쪽 문제: ' + dump(r).slice(0, 120))
  const c = count('clip 경로 경계 안', r)
  assert.equal(c.frag, 0); assert.equal(c.full, 0)
})

// ── must 10 ──
test('must 10 대조: 501개짜리 select 에서 있는 값을 고르면 되고 엔진 select 는 1회', async () => {
  const t = await openPlain('/big')
  const r = await env.run(t, ['select', '#d', 'opt3'])
  console.log(`  [사실:must10 대조] ok=${r.ok} code=${r.code} 엔진 select ${selectCalls(t).length}회`)
  assert.equal(r.ok, true, dump(r).slice(0, 200))
  assert.equal(selectCalls(t).length, 1)
})
test('501개짜리 select 에 없는 값을 요청하면 no_option 과 잘린 항목 목록이 함께 오고 엔진 select 는 0회', async () => {
  const t = await openPlain('/big')
  const r = await env.run(t, ['select', '#d', 'zz-없는-값'])
  const n = selectCalls(t).length
  console.log(`  [사실:must10] ok=${r.ok} code=${r.code} · 항목 안내 있음=${/항목 501개/.test(String(r.error))} · 엔진 select ${n}회`)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'no_option', '답 code ' + r.code)
  assert.match(String(r.error), /항목 501개/)
  assert.match(String(r.error), /Item 0/)
  assert.equal(n, 0, '엔진에 select 가 감')
})
