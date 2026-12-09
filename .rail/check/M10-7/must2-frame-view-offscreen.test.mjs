// M10-7 must 2 재현 (실제 앱): iframe 안 2000px 아래의 BottomFar 단추를 `snapshot --frame @eN` 과 `frame @eN` 뒤 `snapshot` 이 그대로 보여 준다(화면 밖 줄 자르기·안내 없음).
// [지금 실패해야 함] 두 응답 모두 BottomFar 가 없어야 한다.
// [지금도 통과] 대조: 칸 안 화면 안 단추(Inner)는 두 응답에 남는다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const pages = {
  '/': `<!doctype html><title>f</title><body><iframe src="/in" style="width:400px;height:300px"></iframe></body>`,
  '/in': `<!doctype html><title>in</title><body><button>Inner</button><div style="height:2000px"></div><button>BottomFar</button></body>`,
}
let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(pages[q.url.split('?')[0]] ?? '') })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m107b')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
async function frameRef(t) {
  const s = snapText(await env.run(t, ['snapshot']))
  const m = /frame[^\n]*\[ref=(e\d+)\]/.exec(s)
  assert.ok(m, '칸 머리 줄 없음:\n' + s)
  return '@' + m[1]
}
const open = async () => { const t = await env.open(`http://127.0.0.1:${srv.address().port}/`); await sleep(800); return t }

test('snapshot --frame @eN 은 칸 안 화면 밖 단추를 보여 주면 안 된다', async () => {
  const t = await open(); const f = await frameRef(t)
  const s = snapText(await env.run(t, ['snapshot', '--frame', f]))
  assert.match(s, /Inner/, '대조 실패(칸 안 화면 안 단추가 없음):\n' + s)
  assert.doesNotMatch(s, /BottomFar/, '칸 화면 밖 단추가 남음:\n' + s)
})
test('frame @eN 뒤 snapshot 도 칸 안 화면 밖 단추를 보여 주면 안 된다', async () => {
  const t = await open(); const f = await frameRef(t)
  const r = await env.run(t, ['frame', f])
  assert.equal(r.ok, true, JSON.stringify(r))
  const s = snapText(await env.run(t, ['snapshot']))
  await env.run(t, ['frame', 'main'])
  assert.match(s, /Inner/, '대조 실패(칸 안 화면 안 단추가 없음):\n' + s)
  assert.doesNotMatch(s, /BottomFar/, '칸 화면 밖 단추가 남음:\n' + s)
})
