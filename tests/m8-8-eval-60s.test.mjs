// M8-6 must 6 재현(진짜 앱, 약 60초): eval 'while(true){}' --timeout 60000 은 60초를 넘기지 않고 eval_timeout·late 로 끝나며, 곧바로 eval 1+1 이 2.
// 지금은 엔진 내부 응답 한도가 먼저 와 eval_timeout·late 를 놓치고 다음 eval 도 실패한다(리뷰).
import assert from 'node:assert/strict'
import test from 'node:test'
import { startEnv, timed } from './m8-8-env.mjs'

test('eval --timeout 60000 무한 고리: 60초 안에 eval_timeout·late, 다음 eval 1+1 이 2', { timeout: 150_000 }, async () => {
  const env = await startEnv('e')
  try {
    const tab = await env.open(`${env.sim.app}/slow/fast`)
    const first = await timed(() => env.run(tab, ['eval', 'while(true){}', '--timeout', '60000']))
    const next = await timed(() => env.run(tab, ['eval', '1+1']))
    console.log(`  끊김 답 ${first.ms}ms ${JSON.stringify(first.r).slice(0, 160)} / 다음 ${next.ms}ms ${JSON.stringify(next.r).slice(0, 120)}`)
    assert.equal(first.r.code, 'eval_timeout', JSON.stringify(first.r).slice(0, 240))
    assert.equal(first.r.late, true)
    assert.ok(first.ms <= 62_000, `${first.ms}ms`)
    assert.equal(next.r.ok, true, JSON.stringify(next.r).slice(0, 240))
    assert.equal(next.r.data?.result, 2, JSON.stringify(next.r).slice(0, 240))
  } finally { await env.stop() }
})
