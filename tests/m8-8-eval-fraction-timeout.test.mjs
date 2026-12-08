// M8-6 덤(nice 14) 재현(진짜 앱): eval --timeout 1500.5 는 예상 밖 오류가 아니라 정상 처리(올림) 또는 쓰는 법 오류(usage)여야 한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { startEnv } from './m8-8-env.mjs'

test('eval --timeout 1500.5 는 정상 처리 또는 usage', async () => {
  const env = await startEnv('f')
  try {
    const tab = await env.open(`${env.sim.app}/slow/fast`)
    const r = await env.run(tab, ['eval', '1+1', '--timeout', '1500.5'])
    const good = r.ok === true || r.code === 'usage'
    assert.ok(good, `예상 밖 오류: ${JSON.stringify(r).slice(0, 240)}`)
  } finally { await env.stop() }
})
