// M9-8(D-19 가): 엔진에 보내기 직전 한 자리에서 사람 차례·대화 상자를 다시 본다. 가짜 탭·엔진 시험.
// 재현은 .rail/check/M9-6/must5-human-turn-after-lock.test.mjs, 여기서는 그 밖의 길(읽기 허용·대화 상자·scrollintoview 재시도 따위)을 본다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, setup, sleep } from './m9-6-fake.mjs'

const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN'), item('textbox', 'Name', { type: 'text' })], [
    frame('fa', 'http://a.test', [item('heading', 'CELL A'), item('button', 'Btn A')]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B')]),
  ])

// 독점 snapshot 이 도는 사이 queued 를 보내고, 기다리는 동안 상태를 바꾼다
async function scenario(queuedFn, flip) {
  const st = { turn: null, dialog: null }
  const state = { delay: 1 }
  const { run, eng } = setup(page(), { humanTurnOf: () => st.turn, dialogOf: () => st.dialog }, state)
  await run(['snapshot'])
  eng.log.length = 0
  eng.clicks.length = 0
  state.delay = 40
  const holder = run(['snapshot'])
  await sleep(60)
  const queued = queuedFn(run)
  await sleep(60)
  flip(st)
  state.delay = 1
  const [, q] = await Promise.all([holder, queued])
  return { q, eng }
}

test('자물쇠를 기다리는 사이 대화 상자가 뜨면 click 은 엔진에 가지 않는다', async () => {
  const { q, eng } = await scenario((run) => run(['click', '#btn']), (st) => { st.dialog = { type: 'alert', message: 'hi' } })
  assert.deepEqual(eng.clicks, [])
  assert.equal(q.ok, false, JSON.stringify(q))
})

test('사람 차례가 열려도 읽기(get text·snapshot)는 자물쇠 뒤에 그대로 된다', async () => {
  const a = await scenario((run) => run(['get', 'text', '#x']), (st) => { st.turn = { reason: 'handoff' } })
  assert.equal(a.q.ok, true, JSON.stringify(a.q))
  const b = await scenario((run) => run(['snapshot']), (st) => { st.turn = { reason: 'handoff' } })
  assert.equal(b.q.ok, true, JSON.stringify(b.q).slice(0, 200))
})
