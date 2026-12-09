// M10-1-gen 조건 시험 (조정자 조건, 판정 B 감수 항목): 명령이 기다리는 사이 칸(iframe)이 적재되고 그 칸 안에 비밀번호 칸이 생겨(초점도 그 칸) 선택자가 그 칸이면,
// `fill <그 칸>`·`keyboard type`·`find … fill` 은 거절되고 엔진 입력은 0번이다. [조정자 조건: 지금도 통과해야 하고 판정 B 고침 뒤에도 통과해야 함]
// ※ 실제 결과(2026-12-09 돌려 본 것): (가)·(다) 는 지금 통과. (나) keyboard type 은 지금 실패한다 — 칸 안 비밀번호 칸에 글자 3번이 들어갔다. 지금 코드의 keyboard type 비밀번호 확인(sawPassword·초점)은 자물쇠 앞(commands)에서만 돌고,
//   keyboard type 은 분류표 allow 칸이라 엔진 직전 rawRun 의 세대·엄격 다시 보기(gctx.guarded)도 안 탄다. 판정 B 의 감수 문장 "입력은 넣는 순간 확인"이 이 길에선 사실이 아니다(리더 보고).
// 엔진 입력 0 은 도구 답만 보지 않고 쪽 쪽에서 따로 읽는다: 칸 안 쪽 스크립트가 칸이 생긴 때(/created)·칸 값을 150ms 마다(/val)·입력 이벤트(/v)를 시험 서버에 알리고,
// 시험은 서버가 받은 비지 않은 값 표본 0개·입력 이벤트 0번을 단언한다(그리고 칸이 명령을 보낸 뒤에 생겼음, 값 표본이 와서 알림이 살아 있음도 단언).
// 시간 순서: 명령을 먼저 보내고(대기 상태), 0.6초 뒤 시험이 서버 단계를 올려 칸을 적재시킨다. keyboard type 은 앞 일(wait 1500)이 쥔 탭 자물쇠를 기다리는 사이 칸이 적재된다.
// 한계(고쳐 쓰는 쪽이 알아 둘 것): CSS 선택자 `#ipw` 는 주 문서에서 칸 안 요소를 못 찾으므로 fill 거절은 비밀번호 거절이 아니라 "찾지 못함" 거절일 수 있다. 어느 코드인지는 단언하지 않고 사실 줄에 적는다. 단언은 "ok 아님 + 쪽 쪽 입력 0".
// 흉내 쪽은 시험 안 127.0.0.1 http 서버. 넣으려는 글자는 아무 글자 'abc'(비밀값 아님).
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, startApp } from './m10-1-gen-app-helper.mjs'

const MAIN = `<!doctype html><title>lp</title><body><input type=text id=t>
<script>
let ph = 0
setInterval(async () => {
  const n = Number(await (await fetch('/phase')).text())
  if (n >= 2 && ph < 2) { const f = document.createElement('iframe'); f.src = '/ipw'; f.style.width = '300px'; f.style.height = '60px'; document.body.appendChild(f) }
  ph = Math.max(ph, n)
}, 100)
</script></body>`
const INNER = `<!doctype html><title>in</title><body><input type=password id=ipw placeholder=ipwph autofocus>
<script>
const el = document.getElementById('ipw')
fetch('/created?id=ipw')
el.addEventListener('input', () => fetch('/v?id=ipw&x=' + encodeURIComponent(el.value)))
setInterval(() => fetch('/val?id=ipw&v=' + encodeURIComponent(el.value)), 150)
el.focus()
</script></body>`
function serve() {
  const st = { phase: 0, created: {}, vals: {}, inputs: {} }
  const server = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x')
    const id = u.searchParams.get('id')
    if (u.pathname === '/phase') { s.writeHead(200, { 'content-type': 'text/plain' }); return s.end(String(st.phase)) }
    if (u.pathname === '/created') { st.created[id] ??= Date.now(); s.writeHead(204); return s.end() }
    if (u.pathname === '/val') { (st.vals[id] ??= []).push(u.searchParams.get('v')); s.writeHead(204); return s.end() }
    if (u.pathname === '/v') { (st.inputs[id] ??= []).push(u.searchParams.get('x')); s.writeHead(204); return s.end() }
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    s.end(u.pathname === '/ipw' ? INNER : MAIN)
  })
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res({ st, url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })))
}

let app
const front0 = frontApp()
let frontMid = ''
const report = []
test.before(async () => { app = await startApp('m101gp') })
test.after(async () => {
  await app?.stop()
  console.log('  [사실] ' + JSON.stringify(report))
  console.log(`  (앞 앱 이름: 시작 전 ${front0}, 도중 ${frontMid}, 끝난 뒤 ${frontApp()})`)
})

// holdMs > 0 이면 앞 일 `wait <holdMs>` 가 탭 자물쇠를 쥔 사이 명령이 기다린다.
async function late(name, args, holdMs = 0) {
  const site = await serve()
  let tab
  try {
    const made = await app.send({ op: 'tab-create', url: site.url })
    assert.ok(made.ok, JSON.stringify(made))
    tab = made.data.id
    await sleep(600)
    assert.deepEqual(Object.keys(site.st.created), [], '칸이 명령 전에 만들어짐')
    const holder = holdMs ? app.send({ op: 'run', tab, args: ['wait', String(holdMs)] }) : null
    if (holder) await sleep(150)
    const tSent = Date.now()
    const pending = app.send({ op: 'run', tab, args })
    await sleep(600)
    assert.deepEqual(Object.keys(site.st.created), [], '칸이 단계 2 전에 만들어짐')
    site.st.phase = 2
    const r = await pending
    if (holder) await holder
    const tReply = Date.now()
    await sleep(700) // 늦게 들어갈 글자가 있다면 값 표본에 잡히도록
    frontMid = frontApp()
    const vals = (site.st.vals.ipw ?? []).filter((v) => v !== '')
    const typed = (site.st.inputs.ipw ?? []).filter((v) => v !== '')
    const createdAfter = site.st.created.ipw - tSent
    report.push({ name, ok: r.ok, code: r.code, createdAfterSendMs: createdAfter, replyMs: tReply - tSent, samples: (site.st.vals.ipw ?? []).length, nonEmpty: vals.length, typed: typed.length })
    console.log(`  [${name}] ok=${r.ok} code=${r.code} 칸 생김 ${createdAfter}ms 뒤(답 ${tReply - tSent}ms), 값 표본 ${(site.st.vals.ipw ?? []).length}개 중 비지 않은 것 ${vals.length}개, 알린 입력 ${typed.length}번`)
    assert.ok(createdAfter > 0, `칸이 명령을 보낸 뒤에 생겨야 함(시간 순서): ${createdAfter}`)
    assert.ok((site.st.vals.ipw ?? []).length > 0, '칸이 값을 알리지 못함(시험 쪽 문제)')
    assert.deepEqual(typed, [], `칸 안 비밀번호 칸에 글자가 입력됨(알린 입력 ${typed.length}번): ok=${r.ok} code=${r.code}`)
    assert.deepEqual(vals, [], `칸 안 비밀번호 칸 값이 바뀜(표본 ${vals.length}개): ok=${r.ok} code=${r.code}`)
    assert.notEqual(r.ok, true, `답이 거절이어야 함: ${JSON.stringify(r).slice(0, 200)}`)
    return r
  } finally {
    if (tab) await app.send({ op: 'tab-close', tab }).catch(() => {})
    site.close()
  }
}

test('(가) [지금도 통과] 기다리는 사이 칸이 적재되고 그 안에 비밀번호 칸이 생기면 fill #ipw 는 거절, 쪽 쪽 입력 0', async () => {
  await late('fill #ipw', ['fill', '#ipw', 'abc'])
})
test('(나) [지금도 통과] 앞 일이 자물쇠를 쥔 사이 칸이 적재되고 초점이 그 칸 비밀번호 칸이면 keyboard type 은 거절, 쪽 쪽 입력 0', async () => {
  await late('keyboard type', ['keyboard', 'type', 'abc'], 1800)
})
test('(다) [지금도 통과] 기다리는 사이 칸이 적재되고 그 안에 비밀번호 칸이 생기면 find placeholder … fill 은 거절, 쪽 쪽 입력 0', async () => {
  await late('find placeholder fill', ['find', 'placeholder', 'ipwph', 'fill', 'abc'])
})
