// M10-7 must 9 재현 (모형 createFrameLink): 글자 키(keyboard type)의 초점 확인(passwordInfo)이 늦어도 명령 마감(350ms)을 지켜야 한다.
// [지금 실패해야 함] 초점 확인이 640ms 걸리면 엔진 송신은 0이지만 640ms 뒤에야 답이 온다(마감 350ms 를 넘김). 기대: 마감 근처(< 600ms)에 command_timeout 또는 거절.
// [지금도 통과] 대조: 초점 확인이 빠르면(10ms) 엔진에 1번 보내고 성공.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createFrameLink } from '../../../src/main/frames.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const EP = `ws://127.0.0.1:49230/${'f'.repeat(64)}`
const mk = (probeMs) => {
  const sent = []
  const engine = { run: async (id, ep, args) => (sent.push(args), { success: true, data: {} }), killDaemon: async () => {} }
  const tabs = { passwordInfo: async () => (await sleep(probeMs), { count: 0, values: [], focused: false }) }
  const link = createFrameLink({ engine, tabs, inputKind: (a) => (a[0] === 'keyboard' && a[1] === 'type' ? 'focus' : null) })
  return { sent, link }
}
test('초점 확인이 640ms 걸려도 350ms 마감 근처에 돌아와야 한다(마감을 넘겨 늦게 오면 안 됨)', async () => {
  const { sent, link } = mk(640)
  const t0 = Date.now()
  const r = await link.run('t1', EP, ['keyboard', 'type', 'abc'], { deadline: t0 + 350 })
  const took = Date.now() - t0
  console.log(`  [사실] 걸린 시간 ${took}ms, 엔진 송신 ${sent.length}, 답 ${JSON.stringify(r).slice(0, 120)}`)
  assert.ok(took < 600, `마감 350ms 인데 ${took}ms 뒤에야 답이 옴`)
  assert.equal(sent.length, 0)
})
test('대조: 초점 확인이 빠르면 보내고 성공', async () => {
  const { sent, link } = mk(10)
  const r = await link.run('t1', EP, ['keyboard', 'type', 'abc'], { deadline: Date.now() + 5000 })
  assert.equal(r.success, true, JSON.stringify(r))
  assert.equal(sent.length, 1)
})
