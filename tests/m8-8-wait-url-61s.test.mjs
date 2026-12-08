// M8-6 must 7 재현(진짜 앱, 약 60초): S10 의 60초 한도. wait --url <안 맞는 주소> --timeout 61000 은 60초 넘게 멈추면 안 된다(잘라 쓰거나 쓰는 법으로 거절).
import assert from 'node:assert/strict'
import test from 'node:test'
import { startEnv, timed } from './m8-8-env.mjs'

test('wait --url --timeout 61000 은 60초를 넘겨 멈추지 않는다', { timeout: 150_000 }, async () => {
  const env = await startEnv('w')
  try {
    const tab = await env.open(`${env.sim.app}/slow/fast`)
    const { r, ms } = await timed(() => env.run(tab, ['wait', '--url', 'http://127.0.0.1:1/never-matches', '--timeout', '61000']))
    console.log(`  답 ${ms}ms ${JSON.stringify(r).slice(0, 160)}`)
    assert.ok(ms <= 60_000, `${ms}ms 뒤에 답함(60초 한도 넘음): ${JSON.stringify(r).slice(0, 160)}`)
  } finally { await env.stop() }
})
