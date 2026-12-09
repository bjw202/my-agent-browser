// M10-1-check must #1: 같은 칸(iframe) 안 이름이 같은 단추 둘의 DOM 순서만 바뀐 뒤, 첫 단추의 옛 ref 로 click 하면 다른 단추가 눌려서는 안 된다.
// 받아들임: 원래 단추가 눌림, 또는 아무것도 안 누르고 ok:false(한국어 "snapshot 다시"). 실패: 다른 단추가 눌림.
// 시험 모드 실제 앱(임시 MAB_HOME·/tmp 소켓 폴더·MAB_TEST_MODE=1·MAB_QUIET=1) + 이 파일 안에서 띄운 127.0.0.1 서버. 합성 글자만.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

const OUTER = `<!doctype html><meta charset=utf-8><title>reorder</title>
<button id=swap onclick="var b=document.getElementById('f').contentDocument.getElementById('box');b.insertBefore(b.lastElementChild,b.firstElementChild)">바깥 순서바꿈</button>
<div id=out></div><iframe id=f src="/cell" width=400 height=120></iframe>`
const CELL = `<!doctype html><meta charset=utf-8><div id=box>
<button id=a onclick="parent.document.getElementById('out').textContent+='A'">Go</button>
<button id=b onclick="parent.document.getElementById('out').textContent+='B'">Go</button></div>`

let env, srv, base
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, s) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(q.url === '/cell' ? CELL : OUTER) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${srv.address().port}`
  env = await startEnv('r1')
})
test.after(async () => {
  const r = await env.stop()
  srv.close()
  assert.equal(r.daemonPidFiles, 0, '남은 엔진 데몬 없음')
  assert.equal(frontApp(), front0, '앞 앱 이름이 앞뒤로 같음')
})
const goRefs = (snap) => [...snap.matchAll(/button "Go"[^\n]*ref=(e\d+)/g)].map((m) => m[1])
const outText = async (tab) => String((await env.run(tab, ['get', 'text', '#out'])).data?.text ?? '')

test('#1 대조: 순서를 안 바꾸면 옛 ref click 은 그 단추를 누른다(A 다음 B)', async () => {
  const tab = await env.open(base + '/')
  const refs = goRefs(snapText(await env.run(tab, ['snapshot'])))
  assert.equal(refs.length, 2, '같은 이름 단추 둘이 snapshot 에 보여야 한다: ' + refs)
  assert.equal((await env.run(tab, ['click', '@' + refs[0]])).ok, true)
  assert.equal((await env.run(tab, ['click', '@' + refs[1]])).ok, true)
  assert.equal(await outText(tab), 'AB')
  await env.send({ op: 'tab-close', tab })
})

test('#1 같은 칸 안 두 단추의 순서만 바뀐 뒤 첫 단추의 옛 ref click 은 다른 단추(B)를 누르지 않는다', async () => {
  const tab = await env.open(base + '/')
  const refs = goRefs(snapText(await env.run(tab, ['snapshot'])))
  assert.equal(refs.length, 2, 'Go 단추 둘: ' + refs)
  assert.equal((await env.run(tab, ['click', '#swap'])).ok, true) // 바깥 코드가 칸 안 두 단추의 DOM 순서만 바꿈
  assert.equal(await outText(tab), '', '순서 바꾸기는 단추를 누르지 않았다')
  const r = await env.run(tab, ['click', '@' + refs[0]])
  const out = await outText(tab)
  console.log(`# 옛 첫 ref click → ok=${r.ok} 눌린 것="${out}" ${r.ok ? '' : String(r.error).slice(0, 80)}`)
  assert.ok(!out.includes('B'), `다른 단추(B)가 눌렸다: out="${out}" 답=${JSON.stringify(r).slice(0, 200)}`)
  if (!r.ok) assert.match(String(r.error), /snapshot/, '아무것도 안 눌렀다면 snapshot 다시 안내여야 한다')
  await env.send({ op: 'tab-close', tab })
})
