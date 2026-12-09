// M10-7 must 5 재현 (실제 앱): id·name 없는 <input type=submit value=FixtureSubmitValue> 의 value 가 접근성 이름을 거쳐 loc=role:button[name="…"] 에 실린다(칸 값 제외 조건 위반).
// [지금 실패해야 함] snapshot 어디에도 loc= 안에 FixtureSubmitValue 가 없어야 한다.
// [지금도 통과] 대조: 글자로 이름 붙은 <button>PlainButton</button> 은 loc=role 이 나온다.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const page = `<!doctype html><title>s</title><body><button>PlainButton</button><input type=submit value=FixtureSubmitValue></body>`
let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(page) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('m107e')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })
test('submit 입력 요소의 value 는 loc= 에 들어가면 안 된다', async () => {
  const t = await env.open(`http://127.0.0.1:${srv.address().port}/`); await sleep(600)
  const s = snapText(await env.run(t, ['snapshot']))
  assert.match(s, /PlainButton[^\n]*loc=role:button\[name="PlainButton"\]/, '대조 실패:\n' + s)
  const bad = s.split('\n').filter((l) => /loc=[^\]]*FixtureSubmitValue/.test(l))
  assert.deepEqual(bad, [], 'value 가 loc= 에 실림:\n' + bad.join('\n'))
})
