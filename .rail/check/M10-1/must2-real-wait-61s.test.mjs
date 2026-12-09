// M10-1-check must #2 (실제 앱, 긴 시험 약 62초): 빈 탭에서 `wait 61000 --timeout 70000` 은 요청 시점부터 60초 안에 답해야 한다(D-14).
// 지금은 61초 넘게 걸려 성공한다. 시험 모드·임시 MAB_HOME·/tmp 소켓 폴더.
import assert from 'node:assert/strict'
import test from 'node:test'
import { frontApp, startEnv } from '../../../tests/m9-1-env.mjs'

let env
const front0 = frontApp()
test.before(async () => { env = await startEnv('r2') })
test.after(async () => {
  const r = await env.stop()
  assert.equal(r.daemonPidFiles, 0, '남은 엔진 데몬 없음')
  assert.equal(frontApp(), front0, '앞 앱 이름이 앞뒤로 같음')
})

test('#2 실제 앱: wait 61000 --timeout 70000 은 60초 안에 답한다', { timeout: 120_000 }, async () => {
  const tab = await env.open('about:blank')
  const t = Date.now()
  const r = await env.run(tab, ['wait', '61000', '--timeout', '70000'])
  const ms = Date.now() - t
  console.log(`# 실제 wait: ${ms}ms ok=${r.ok} code=${r.code ?? ''}`)
  assert.ok(ms <= 60_000, `${ms}ms 만에 답함(한도 60000ms): ${JSON.stringify(r).slice(0, 160)}`)
  await env.send({ op: 'tab-close', tab })
})
