// M10-1-check must #2: 명령 마감(D-14 "60초 넘게 멈춘 명령 없음")은 자물쇠를 안 기다린/짧게 기다린 공유 길에도 걸린다.
// (가) createFrameLink 직접: 이미 만료된 deadline + timeoutMs=70000 일반 snapshot → 엔진 호출 0회·command_timeout. 마감이 남았으면 엔진 한도는 남은 시간 안.
// (나) createHandler(줄인 마감 1.5초, 엔진 4초 걸림, --timeout 70000): 요청 시점부터 마감 안에 command_timeout.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createFrameLink } from '../../../src/main/frames.mjs'
import { frame, item, setup } from '../../../tests/m9-6-fake.mjs'

const EP = `ws://127.0.0.1:49230/${'d'.repeat(64)}`
const mkEngine = () => {
  const calls = []
  return { calls, run: async (_id, _ep, args, o) => (calls.push({ args, timeoutMs: o?.timeoutMs }), { success: true, data: { snapshot: '- heading "H" [ref=e1]' } }) }
}

test('#2 (가) 자물쇠가 비었어도 이미 만료된 deadline 이면 엔진에 보내지 않고 command_timeout', async () => {
  const eng = mkEngine()
  const link = createFrameLink({ engine: eng })
  const r = await link.run('t1', EP, ['snapshot'], { timeoutMs: 70_000, deadline: Date.now() - 1000 })
  assert.equal(eng.calls.length, 0, `엔진 호출 ${eng.calls.length}회: ${JSON.stringify(eng.calls)}`)
  assert.equal(r.success, false, JSON.stringify(r))
  assert.equal(r.mabCode, 'command_timeout', JSON.stringify(r))
})

test('#2 (가) 마감이 남은 짧은 요청의 엔진 한도는 긴 timeoutMs 가 아니라 남은 시간 안이다', async () => {
  const eng = mkEngine()
  const link = createFrameLink({ engine: eng })
  const r = await link.run('t1', EP, ['snapshot'], { timeoutMs: 70_000, deadline: Date.now() + 2_000 })
  assert.equal(r.success, true, JSON.stringify(r))
  assert.equal(eng.calls.length, 1)
  assert.ok(eng.calls[0].timeoutMs <= 2_000, `엔진 한도 ${eng.calls[0].timeoutMs}ms 가 마감 남은 2000ms 를 넘음`)
})

test('#2 대조: 마감이 넉넉한 짧은 명령은 그대로 성공한다', async () => {
  const eng = mkEngine()
  const link = createFrameLink({ engine: eng })
  const r = await link.run('t1', EP, ['snapshot'], { deadline: Date.now() + 55_000 })
  assert.equal(r.success, true, JSON.stringify(r))
  assert.equal(eng.calls.length, 1)
})

const page = () => frame('main', 'http://a.test', [item('heading', 'MAIN')])

test('#2 (나) 일반 명령(wait --timeout 70000)은 엔진이 4초 걸려도 마감(1.5초) 안에 command_timeout 으로 답한다', async () => {
  const state = { delay: 4000 }
  const { run } = setup(page(), {}, state, { commandBudgetMs: 1_500 })
  const t = Date.now()
  const r = await run(['wait', '100', '--timeout', '70000'])
  const ms = Date.now() - t
  console.log(`# wait: ${ms}ms ok=${r.ok} code=${r.code}`)
  assert.ok(ms <= 1_500 + 1_500, `마감 1500ms 인데 ${ms}ms 만에 답함: ${JSON.stringify(r).slice(0, 160)}`)
  assert.equal(r.code, 'command_timeout', JSON.stringify(r).slice(0, 200))
})

test('#2 (나) 대조: 마감 안에 끝나는 짧은 wait 는 성공', async () => {
  const { run } = setup(page(), {}, { delay: 50 }, { commandBudgetMs: 1_500 })
  const r = await run(['wait', '10', '--timeout', '70000'])
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200))
})
