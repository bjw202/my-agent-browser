// M9-6 must 4: 명령 하나는 요청 시점부터의 마감 안에서 끝난다(자물쇠 기다림 + 칸 옮기기). 실제 마감 55초를 줄인 같은 뜻의 시험(마감 3.5초, 호출당 지연 0.4초).
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, refsOf, setup, sleep } from './m9-6-fake.mjs'

const BUDGET = 3_500
const DELAY = 400
const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('fa', 'http://a.test', [item('heading', 'CELL A'), item('button', 'Btn A', { uid: 'A1' })]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B', { uid: 'B1' })], [
      frame('fc', 'http://c.test', [item('heading', 'CELL C'), item('button', 'Btn C', { uid: 'C1' })]),
    ]),
  ])

test('앞선 칸 일이 자물쇠를 오래 쥔 뒤 온 명령은 마감 안에 끝나고, 칸 안에 남지 않으며, 자물쇠를 놓는다', async () => {
  const state = { delay: 1 }
  const { run, eng } = setup(page(), {}, state, { commandBudgetMs: BUDGET })
  const ref = refsOf((await run(['snapshot'])).data.snapshot, 'Btn C')[0]
  state.delay = DELAY
  const A = run(['snapshot'])
  await sleep(DELAY + 100) // A 가 독점(칸 도는 중)을 쥔 뒤
  const t = Date.now()
  const b = await run(['click', '@' + ref])
  const ms = Date.now() - t
  await A
  assert.ok(ms <= BUDGET + 1_000, `마감 ${BUDGET}ms 인데 ${ms}ms`)
  assert.equal(b.ok, false)
  assert.equal(b.code, 'command_timeout')
  assert.match(b.error, /snapshot/)
  assert.deepEqual(eng.clicks, [])
  assert.equal(eng.ctxNow(), '', '칸 안에 들어간 채 남지 않는다')
  state.delay = 1
  assert.equal((await run(['get', 'text', '#x'])).ok, true, '자물쇠가 풀려 다음 명령이 돈다')
})

test('자물쇠를 기다리다 마감된 명령은 엔진에 보내지 않는다', async () => {
  const state = { delay: 1 }
  const { run, eng } = setup(page(), {}, state, { commandBudgetMs: 1_000 })
  const ref = refsOf((await run(['snapshot'])).data.snapshot, 'Btn C')[0]
  state.delay = 600
  const A = run(['snapshot']) // 칸 도는 독점이 수 초 간다
  await sleep(700)
  const before = eng.log.length
  const t = Date.now()
  const b = await run(['click', '@' + ref])
  const ms = Date.now() - t
  assert.equal(b.code, 'command_timeout')
  assert.ok(ms < 2_000, `${ms}ms`)
  const sent = eng.log.slice(before).filter((l) => l.args[0] === 'click')
  assert.deepEqual(sent, [])
  await A
  assert.deepEqual(eng.clicks, [])
})
