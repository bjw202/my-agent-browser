// M9-8(D-19 가, 리더 검토 뒤): 확인은 엔진 호출 한 자리(rawRun)에서 호출마다 돈다. 칸 안 click 이 칸을 들어가는 도중 사람 차례가 열리면 다음 엔진 호출은 안 나가고 human_turn, 정리 frame main 만 나간다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, refsOf, setup } from './m9-6-fake.mjs'

const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('fa', 'http://a.test', [item('heading', 'CELL A'), item('button', 'Btn A')]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B')]),
  ])

test('칸 안 click: 칸 들어가기 첫 호출 뒤 사람 차례가 열리면 다음 엔진 호출은 나가지 않고 human_turn, 정리 frame main 만 나간다', async () => {
  let turn = null
  let armed = false
  let entered = 0
  const state = {
    delay: (args) => {
      if (armed && args[0] === 'frame' && String(args[1]).startsWith('@') && ++entered === 1) turn = { reason: 'handoff' } // 첫 칸 들어가기가 엔진에 간 뒤 사람 차례
      return 1
    },
  }
  const { run, eng } = setup(page(), { humanTurnOf: () => turn }, state)
  const snap = (await run(['snapshot'])).data.snapshot
  const ref = refsOf(snap, 'Btn A')[0]
  assert.ok(ref, snap)
  eng.log.length = 0
  eng.clicks.length = 0
  armed = true
  const q = await run(['click', '@' + ref])
  assert.equal(q.ok, false, JSON.stringify(q))
  assert.equal(q.code, 'human_turn', JSON.stringify(q))
  assert.deepEqual(eng.clicks, [], '사람 차례 뒤 엔진에 click 이 갔다')
  const calls = eng.log.map((l) => l.args.join(' '))
  const firstEnter = calls.findIndex((c) => /^frame @/.test(c))
  assert.ok(firstEnter >= 0, calls.join(' | '))
  assert.deepEqual(calls.slice(firstEnter + 1), ['frame main'], `첫 칸 들어가기 뒤 엔진에 간 것은 정리 frame main 뿐이어야 함: ${calls.slice(firstEnter + 1).join(' | ')}`)
  assert.equal(eng.ctxNow(), '', '칸 안에 들어간 채 남음')
})

test('대조: 사람 차례가 안 열리면 칸 안 click 은 그대로 성공', async () => {
  const { run, eng } = setup(page(), {}, { delay: 1 })
  const snap = (await run(['snapshot'])).data.snapshot
  const q = await run(['click', '@' + refsOf(snap, 'Btn A')[0]])
  assert.equal(q.ok, true, JSON.stringify(q))
  assert.deepEqual(eng.clicks, ['Btn A'])
})

test('읽기: 사람 차례 탭의 snapshot 은 칸 안으로 들어가는 호출도 그대로 나간다', async () => {
  const { run } = setup(page(), { humanTurnOf: () => ({ reason: 'handoff' }) }, { delay: 1 })
  const q = await run(['snapshot'])
  assert.equal(q.ok, true, JSON.stringify(q).slice(0, 200))
  assert.ok(q.data.snapshot.includes('CELL A') || q.data.snapshot.includes('CELL B'), q.data.snapshot)
})
