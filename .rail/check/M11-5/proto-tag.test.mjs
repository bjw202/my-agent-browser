// nice: 태그 값이 'constructor' 같은 Object 기본 이름이면 흉내 서버가 결과 처리에서 예외(응답 없이 멈춤, 처리 안 된 거부)
import assert from 'node:assert/strict'
import test from 'node:test'
import { startSim } from '../../../scripts/intranet-sim/server.mjs'
test('tag=constructor 도 응답이 온다', async () => {
  const sim = await startSim()
  try {
    const post = (b) => fetch(`${sim.app}/m11/search`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b), signal: AbortSignal.timeout(2000) }).then((r) => r.text())
    const st = /name="__VIEWSTATE" value="([^"]*)"/.exec(await post({ __VIEWSTATE: '', __EVENTTARGET: 'author', author: 'Ada Fixture' }))[1]
    const html = await post({ __VIEWSTATE: st, author: 'Ada Fixture', tag: 'constructor', go: 'Search' })
    assert.match(html, /id="err"/)
  } finally { await sim.close() }
})
