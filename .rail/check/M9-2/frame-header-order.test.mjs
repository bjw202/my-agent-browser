// M9-2 확인: 스크립트가 iframe 을 다른 칸 앞에 끼우면, 칸 머리 줄의 이름·출처(앱이 프레임 목록 생성 순서로 읽음)가 스냅숏 글(쪽 차례) 순서와 어긋나 엉뚱한 칸 글 위에 붙는다.
// 기대(S11 "어느 줄이 어느 프레임인지 머리 줄로 읽힌다"): 이름이 f0 인 칸의 머리 줄 아래에 그 칸 글(CELL F0)이 온다. 지금은 CELL NEW 위에 frame "f0" 가 붙는다 → 실패해야 함.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { sleep, snapText, startEnv } from '../../../tests/m9-1-env.mjs'

let env, srv
test.before(async () => {
  env = await startEnv('d')
  srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    const name = (u.searchParams.get('name') ?? 'X').replace(/[^A-Za-z0-9_-]/g, '')
    const send = (b) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><meta charset=utf-8><title>P</title>${b}`) }
    if (u.pathname === '/cell') return send(`<h1>CELL ${name}</h1>`)
    return send(`<h1>DYN</h1><button onclick="var f=document.createElement('iframe');f.name='fnew';f.src='/cell?name=NEW';document.body.insertBefore(f,document.querySelector('iframe'))">앞에 추가</button>` + [0, 1].map((i) => `<iframe name="f${i}" src="/cell?name=F${i}" width=200 height=80></iframe>`).join(''))
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
})
test.after(async () => { srv.close(); await env.stop() })

test('칸을 앞에 끼운 뒤에도 칸 머리 줄 이름이 그 칸 글 위에 붙는다', async () => {
  const tab = await env.open(`http://127.0.0.1:${srv.address().port}/dyn`)
  await sleep(300)
  const t0 = snapText(await env.run(tab, ['snapshot']))
  const add = /"앞에 추가"[^\n]*ref=(e\d+)/.exec(t0)?.[1]
  assert.equal((await env.run(tab, ['click', '@' + add])).ok, true)
  await sleep(500)
  const t = snapText(await env.run(tab, ['snapshot']))
  const lines = t.split('\n')
  const at = (w) => lines.findIndex((l) => l.includes(w))
  const head = (n) => lines.findIndex((l) => l.includes(`- frame "${n}"`))
  assert.ok(head('f0') >= 0 && at('CELL F0') >= 0, t)
  const owner = lines.slice(0, at('CELL F0')).findLast((l) => l.includes('- frame'))
  assert.ok(owner?.includes('- frame "f0"'), `CELL F0 바로 위 칸 머리 줄이 frame "f0" 가 아님(${owner}):\n${t}`)
  await env.send({ op: 'tab-close', tab })
})
