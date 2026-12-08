// M8-6 must 1 재현(진짜 앱): 늦은 요소를 기다리는 click 이 있는 사이 사람에게 넘기면(handoff), 그 click 은 엔진에 가지 않는다(사람 차례 약속).
// 기대: handoff 뒤 click 이 성공하지 않고(human_turn 꼴 거절), 쪽 제목이 LATE-clicked 로 바뀌지 않는다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, startEnv } from './m8-8-env.mjs'

test('넘긴 탭에서 대기 중이던 click 은 뒤늦게 실행되지 않는다', async () => {
  const env = await startEnv('h')
  try {
    const tab = await env.open(`${env.sim.app}/slow/late?ms=1750`)
    const clickP = env.run(tab, ['click', '#late'])
    await sleep(350)
    const h = await env.send({ op: 'handoff', tab, note: '재현' })
    assert.equal(h.ok, true, JSON.stringify(h))
    const r = await clickP
    await sleep(500)
    const t = await env.run(tab, ['get', 'title'])
    const title = t.data?.title ?? t.data?.text ?? JSON.stringify(t)
    assert.ok(!String(title).includes('LATE-clicked'), `사람에게 넘긴 뒤 click 이 실행됨: title=${title} click=${JSON.stringify(r).slice(0, 160)}`)
    assert.notEqual(r.ok, true, `넘긴 탭의 click 이 성공함: ${JSON.stringify(r).slice(0, 160)}`)
    assert.equal(r.code, 'human_turn', JSON.stringify(r).slice(0, 200))
  } finally { await env.stop() }
})
