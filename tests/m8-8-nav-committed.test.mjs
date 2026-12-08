// M8-6 must 3 재현(진짜 앱): 본문 늦음 이동(open /slow/body)에 다른 명령(wait --url)을 겹쳐도, 새 문서가 이미 섰으면 nav_timeout 은 committed:true.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, startEnv } from './m8-8-env.mjs'

test('겹친 wait --url 이 있어도 open nav_timeout 의 committed 는 새 문서 확정과 맞는다', async () => {
  const env = await startEnv('n')
  try {
    const tab = await env.open(`${env.sim.app}/slow/fast`)
    const target = `${env.sim.app}/slow/body?ms=8000`
    const openP = env.run(tab, ['open', target, '--timeout', '2200'])
    await sleep(900)
    const w = env.run(tab, ['wait', '--url', target, '--timeout', '3200'])
    const r = await openP
    await w
    assert.equal(r.code, 'nav_timeout', JSON.stringify(r).slice(0, 300))
    assert.ok(String(r.url).includes('/slow/body'), `지금 주소가 새 쪽이 아님: ${r.url}`)
    assert.equal(r.committed, true, `지금 주소는 새 쪽인데 committed:${r.committed} — ${JSON.stringify(r).slice(0, 240)}`)
  } finally { await env.stop() }
})
