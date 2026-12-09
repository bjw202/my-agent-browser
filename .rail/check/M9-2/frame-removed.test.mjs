// M9-2 확인: 스냅숏 뒤 칸 하나가 사라지거나 앞에 끼면, 칸 순서(몇째)만으로 칸을 찾는 칸 안 ref 가 엉뚱한 칸의 같은 이름 단추를 말없이 누른다.
// 기대(완료 기준·S11): 엉뚱한 칸을 누르지 않고 알아볼 수 있는 실패(ok:false)를 낸다. 지금은 F1 단추 ref 를 눌렀는데 F2 가 눌린다 → 실패해야 함.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

let env, srv, port
test.before(async () => {
  env = await startEnv('c')
  srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    const name = (u.searchParams.get('name') ?? 'X').replace(/[^A-Za-z0-9_-]/g, '')
    const send = (b) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><meta charset=utf-8><title>P</title>${b}`) }
    if (u.pathname === '/cell') return send(`<h1 id=t>CELL ${name}</h1><button onclick="document.getElementById('t').textContent='CLICKED ${name}'">삭제</button>`)
    const base = u.searchParams.get('x') === '1' ? `http://localhost:${port}` : ''
    return send(`<h1>DYN</h1><button onclick="document.querySelector('iframe').remove()">제거</button>` + [0, 1, 2].map((i) => `<iframe name="f${i}" src="${base}/cell?name=F${i}" width=200 height=80></iframe>`).join(''))
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  port = srv.address().port
})
test.after(async () => { srv.close(); await env.stop() })
const ref = (t, role, name, nth = 0) => [...t.matchAll(new RegExp(`- ${role} "${name}"[^\\n]*ref=(e\\d+)`, 'g'))][nth]?.[1]

for (const x of [0, 1]) {
  test(`칸 F0 이 사라진 뒤 F1 의 단추 ref 를 누르면 F2 를 누르지 않는다 (x=${x}: ${x ? '다른 출처' : '같은 출처'})`, async () => {
    const tab = await env.open(`http://127.0.0.1:${port}/dyn?x=${x}`)
    await sleep(300)
    const t = snapText(await env.run(tab, ['snapshot']))
    const rm = ref(t, 'button', '제거'), del1 = ref(t, 'button', '삭제', 1)
    assert.ok(rm && del1, t)
    assert.equal((await env.run(tab, ['click', '@' + rm])).ok, true)
    const c = await env.run(tab, ['click', '@' + del1])
    const after = snapText(await env.run(tab, ['snapshot']))
    assert.ok(!after.includes('CLICKED F2'), `F1 단추를 눌렀는데 F2 가 눌림(답 ${JSON.stringify(c).slice(0, 120)}):\n${after}`)
    await env.send({ op: 'tab-close', tab })
  })
}
