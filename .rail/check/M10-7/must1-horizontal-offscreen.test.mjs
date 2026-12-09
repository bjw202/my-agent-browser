// M10-7 must 1 재현 (실제 시험 모드 앱): 가로로 화면 밖(left:5000px)에 있는 단추가 기본 snapshot 에 남고 끝 안내(--full)가 없다. 화면 판정이 세로만 본다.
// [지금 실패해야 함] ① 기본 snapshot 에 FarRight 가 없어야 함 ② 빠졌으면 `--full` 안내가 있어야 함.
// [지금도 통과] 대조: 화면 안 단추(OnScreen)는 남는다, `snapshot --full` 에는 FarRight 도 있다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const page = `<!doctype html><title>h</title><body style="margin:0"><button id=a>OnScreen</button><button style="position:absolute;left:5000px;top:40px">FarRight</button></body>`
let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(page) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m107a')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
const open = async () => { const t = await env.open(`http://127.0.0.1:${srv.address().port}/`); await sleep(600); return t }

test('가로로 화면 밖인 FarRight 는 기본 snapshot 에서 빠지고 --full 안내가 있어야 한다', async () => {
  const t = await open()
  const s = snapText(await env.run(t, ['snapshot']))
  assert.doesNotMatch(s, /FarRight/, '가로 화면 밖 단추가 기본 snapshot 에 남음:\n' + s)
  assert.match(s, /--full/, '끝 안내 없음:\n' + s)
})
test('대조: 화면 안 OnScreen 은 남고, --full 에는 FarRight 도 있다', async () => {
  const t = await open()
  assert.match(snapText(await env.run(t, ['snapshot'])), /OnScreen/)
  assert.match(snapText(await env.run(t, ['snapshot', '--full'])), /FarRight/)
})
