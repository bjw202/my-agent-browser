// M9-6-check must #4: 탭별 자물쇠 기다림과 칸 옮기기를 합친 명령 전체가 D-14 한도(60초 넘게 멈춘 명령 없음) 안에서 끝난다.
// 가짜 시계 없이 진짜 시간으로 잰다(시험 약 80~100초). 가짜 엔진: 호출마다 DELAY 만큼 걸리고 엔진 한도(timeoutMs)보다 길면 그 한도에서 실패(진짜 엔진 흉내).
// 앞선 일 A = 칸 있는 쪽 snapshot(독점 자물쇠를 한참 쥠). 뒤에 온 B = 그 칸 안 단추를 옛 ref 로 click(자물쇠를 기다린 뒤 칸까지 다시 들어가야 함).
// 기대(D-14): B 는 요청 시점부터 60초 안에 답한다(성공이든 알아볼 수 있는 오류든). 지금 코드는 기다림이 끝난 뒤 칸 일의 엔진 한도를 새로 시작해 60초를 넘긴다.
// 2분을 넘기지 않으려 호출당 지연을 4초로 줄였다(엔진 한도 10초 안이라 호출 하나는 안 끊김).
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, refsOf, setup, sleep } from './_fake.mjs'

const DELAY = 4000
const LIMIT_MS = 60_000

const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('fa', 'http://a.test', [item('heading', 'CELL A'), item('button', 'Btn A', { uid: 'A1' })]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B', { uid: 'B1' })], [
      frame('fc', 'http://c.test', [item('heading', 'CELL C'), item('button', 'Btn C', { uid: 'C1' })]),
    ]),
  ])

async function scenario({ slow }) {
  const state = { delay: 1 }
  const { run, eng } = setup(page(), {}, state)
  const snap = (await run(['snapshot'])).data.snapshot
  const ref = refsOf(snap, 'Btn C')[0]
  state.delay = slow ? DELAY : 1
  const tA = Date.now()
  const A = run(['snapshot']).then((r) => ({ r, ms: Date.now() - tA }))
  // 앞선 일의 첫 snapshot 은 공유 자물쇠(4초)라 그 사이 오는 B 는 독점을 먼저 얻는다: A 가 독점(칸 도는 중)을 쥔 뒤인 5초에 보낸다
  await sleep(slow ? 5000 : 50)
  const tB = Date.now()
  const B = run(['click', '@' + ref]).then((r) => ({ r, ms: Date.now() - tB }))
  const b = await B
  const a = await A
  console.log(`# A ${Math.round(a.ms / 1000)}초, B ${Math.round(b.ms / 1000)}초(ok=${b.r.ok})`)
  return { a, b, eng }
}

test('#4 대조: 자물쇠 기다림이 짧으면 칸 안 click 은 그대로 성공', async () => {
  const { b, eng } = await scenario({ slow: false })
  assert.equal(b.r.ok, true, JSON.stringify(b.r))
  assert.deepEqual(eng.clicks, ['C1'])
})

test('#4 앞선 칸 일이 자물쇠를 오래 쥔 동안 온 명령은 요청 시점부터 60초 안에 답한다', { timeout: 150_000 }, async () => {
  const { a, b } = await scenario({ slow: true })
  assert.ok(b.ms <= LIMIT_MS + 1500, `뒤에 온 명령이 ${Math.round(b.ms / 1000)}초 만에 답함(한도 60초; 앞선 일 ${Math.round(a.ms / 1000)}초): ${JSON.stringify(b.r).slice(0, 160)}`)
})
