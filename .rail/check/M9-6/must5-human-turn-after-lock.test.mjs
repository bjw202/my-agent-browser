// M9-6-check must #5: 자물쇠를 기다리는 사이 사람 차례가 열리면, 자물쇠를 얻은 뒤의 동작은 엔진에 가지 않고 human_turn 거절.
// 가짜 탭: humanTurnOf 를 기다리는 동안 켠다. 앞선 일 = 칸 있는 쪽 snapshot(독점 자물쇠를 쥠).
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, refsOf, setup, sleep } from './_fake.mjs'

const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN'), item('textbox', 'Name', { type: 'text' })], [
    frame('fa', 'http://a.test', [item('heading', 'CELL A'), item('button', 'Btn A')]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B')]),
  ])

// 독점(snapshot)이 도는 중 queued 명령을 보내고, 기다리는 사이 사람 차례를 켠 뒤 결과를 본다
async function scenario(queuedFn, { turnOn = true } = {}) {
  let turn = null
  const state = { delay: 1 }
  const { run, eng } = setup(page(), { humanTurnOf: () => turn }, state)
  const snap = (await run(['snapshot'])).data.snapshot
  eng.log.length = 0
  eng.clicks.length = 0
  eng.fills.length = 0
  state.delay = 40
  const holder = run(['snapshot']) // 칸을 도는 독점 일(수백 ms)
  await sleep(60)
  const queued = queuedFn(run, snap)
  await sleep(60)
  if (turnOn) turn = { reason: 'handoff' }
  state.delay = 1
  const [h, q] = await Promise.all([holder, queued])
  return { h, q, eng }
}

test('#5 일반 click 이 자물쇠를 기다리는 사이 사람 차례가 열리면 엔진에 click 을 보내지 않고 human_turn', async () => {
  const { q, eng } = await scenario((run) => run(['click', '#btn']))
  assert.deepEqual(eng.clicks, [], `엔진에 click 이 갔다: ${JSON.stringify(eng.clicks)}`)
  assert.equal(q.ok, false, JSON.stringify(q))
  assert.equal(q.code, 'human_turn', JSON.stringify(q))
})

test('#5 일반 fill 이 자물쇠를 기다리는 사이 사람 차례가 열리면 엔진에 fill 을 보내지 않고 human_turn', async () => {
  const { q, eng } = await scenario((run) => run(['fill', '#name', 'hello']))
  assert.deepEqual(eng.fills, [], `엔진에 fill 이 갔다: ${JSON.stringify(eng.fills)}`)
  assert.equal(q.code, 'human_turn', JSON.stringify(q))
})

test('#5 frame @eN 이 자물쇠를 기다리는 사이 사람 차례가 열리면 엔진에 칸 들어가기를 보내지 않고 human_turn', async () => {
  const { q, eng } = await scenario((run, snap) => run(['frame', '@' + /frame "fa" \([^)]*\) \[ref=(e\d+)\]/.exec(snap)[1]]))
  // 앞선 snapshot 이 칸 들어가기를 하므로 그 뒤에 온 것만 본다: 앞선 일이 끝난 뒤(= 마지막 snapshot 호출 이후)의 frame @ 호출
  const lastSnap = [...eng.log].map((l) => l.args[0]).lastIndexOf('snapshot')
  const after = eng.log.slice(lastSnap + 1).filter((l) => l.args[0] === 'frame' && l.args[1] !== 'main')
  assert.equal(q.ok, false, JSON.stringify(q))
  assert.equal(q.code, 'human_turn', JSON.stringify(q))
  assert.deepEqual(after.map((l) => l.args), [], '사람 차례 뒤 엔진에 frame @ref 가 갔다')
})

test('#5 대조: 기다림 동안 사람 차례가 안 열렸으면 click·fill 은 그대로 성공', async () => {
  const a = await scenario((run) => run(['click', '#btn']), { turnOn: false })
  assert.equal(a.q.ok, true, JSON.stringify(a.q))
  assert.deepEqual(a.eng.clicks, ['#btn'])
  const b = await scenario((run) => run(['fill', '#name', 'hello']), { turnOn: false })
  assert.equal(b.q.ok, true, JSON.stringify(b.q))
  assert.deepEqual(b.eng.fills, [['#name', 'hello']])
})
