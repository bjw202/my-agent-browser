// M12 감사 must 1 (a-reclaim-closed-waiter): 작업 공간의 마지막 대기 종료(waitEndedAt)가 탭에만 저장돼, 그 탭을 닫으면 남은 탭이 곧바로 되찾기 목록에 나온다.
// 지금 실패해야 함: 한 공간에 탭 둘, 유휴 한도 뒤 조회 없이 t1 이 사람 차례를 열었다 닫고(waitEndedAt) 같은 때 t1 을 닫으면, 남은 t2 가 곧바로 목록에 나옴 → 나오면 안 됨.
// 지금도 통과해야 함(대조): ① 아무 일 없던 유휴 공간의 탭은 한도 뒤 나온다 ② t1 을 닫지 않고 있으면(waitEndedAt 이 탭에 있음) 곧바로는 안 나온다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, world } from '../.rail/check/M12-8/a-fake.mjs'
// 약속(리더가 정함, 고칠 작업자는 이 꼴을 따름): 탭 관리자는 `lastWaitEndedOf(spaceId)` 로 그 작업 공간에 있었던 탭(닫힌 탭 포함)의 가장 늦은 waitEndedAt 을 준다.
// 진짜 tabs.mjs 가 탭을 닫을 때 이 값을 남기는지는 고칠 작업자가 tests/ 에 따로 시험한다. 가짜 탭은 아래 withLastWait 로 같은 약속을 흉내 낸다.
function withLastWait(w) {
  const last = new Map()
  const note = (t) => { if (t?.space && typeof t.waitEndedAt === 'number') last.set(t.space, Math.max(last.get(t.space) ?? 0, t.waitEndedAt)) }
  const close = w.tabs.close.bind(w.tabs)
  w.tabs.close = async (id) => { note(w.raw.get(id)); return close(id) }
  w.tabs.lastWaitEndedOf = (space) => { for (const t of w.raw.values()) note(t); return last.get(space) ?? null }
  return w
}

process.env.MAB_SPACE_IDLE_MS = '100'
process.env.MAB_SPACE_MAX_TABS = '5'
const ids = async (w) => (await w.h({ op: 'space-reclaim' })).data.reclaimable.map((c) => c.tab)
async function twoTabs() {
  const w = withLastWait(world())
  const a = (await w.h({ op: 'space-create', name: '공간' })).data
  const t2 = await w.tabs.create({ url: 'http://127.0.0.1:9/2', owner: '공간', space: a.space, openedBy: 'agent' })
  return { w, t1: a.tab, t2: t2.id }
}
test('대조: 아무 일 없던 유휴 공간의 탭은 한도 뒤 목록에 나온다', async () => {
  const { w, t1, t2 } = await twoTabs()
  await sleep(250)
  assert.deepEqual((await ids(w)).sort(), [t1, t2].sort())
})
test('대조: 사람 차례를 막 닫은 탭이 그 공간에 있으면 곧바로 나오지 않는다', async () => {
  const { w } = await twoTabs()
  await sleep(250)
  w.raw.get('t1').humanTurn = { reason: 'handoff' }; await sleep(20)
  delete w.raw.get('t1').humanTurn; w.raw.get('t1').waitEndedAt = Date.now()
  assert.deepEqual(await ids(w), [])
})
test('사람 차례를 막 닫은 탭이 같은 때 닫혀도 남은 탭은 곧바로 목록에 나오지 않는다', async () => {
  const { w, t2 } = await twoTabs()
  await sleep(250) // 마지막 활동에서 한도를 넘김, 그 뒤 조회 없음
  w.raw.get('t1').humanTurn = { reason: 'handoff' }; await sleep(20)
  delete w.raw.get('t1').humanTurn; w.raw.get('t1').waitEndedAt = Date.now() // 닫힘
  await w.tabs.close('t1') // 같은 때 탭이 닫힘
  const got = await ids(w)
  assert.ok(!got.includes(t2), `막 풀린 공간의 남은 탭이 주인 없음으로 곧바로 나옴: ${JSON.stringify(got)}`)
})
