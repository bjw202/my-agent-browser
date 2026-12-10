// M12 감사2 #8 — 되찾기 시각은 공간 단위 "마지막 사람 활동". 주인 결정 2026-12-10.
// 새 설계: TabManager 가 공간마다 마지막 사람 활동 시각을 들고(이름은 기존 `lastWaitEndedOf(spaceId)`), 사람 차례가 열릴 때와 어떤 식으로든 끝날 때 모두 그 시각을 적는다.
// 사람 차례가 끝나는 길(tabs.mjs·HumanTurns 에서 호출 자리를 열거함. 같은 값을 적어야 하는 곳):
//   (가) HumanTurns.open → onOpen(tabs.mjs 209행 근처)                       — 열릴 때 (까닭 올림도 onOpen 을 다시 부름)
//   (나) humanDone → HumanTurns.done → onRelease(tabs.mjs onRelease)           — "다 했음"·그대로 넘기기(force)
//   (다) humanTakeover → HumanTurns.takeover → onRelease                       — 에이전트가 스스로 넘긴 차례를 되받음
//   (라) close(id) → human.drop(id) (tabs.mjs close, onRelease 를 안 거침)      — 탭 닫기. 다른 drop 호출은 tabs.mjs 에 없다
//   (마) humanDone 의 기본 인증 force 길도 done → onRelease 로 (나)에 든다. "앱이 사람 차례 상태를 버림"은 (라) 말고 따로 없다.
// 지금 실패해야 함: ① 사람 차례를 열고 곧바로 탭을 닫으면(조회·다 했음 없이) lastWaitEndedOf 가 null 이고 남은 탭이 곧바로 되찾기 목록에 나옴 ② 열기만 해도 lastWaitEndedOf 가 null.
// (라)(마지막 시험)도 지금 실패한다: 열기만 하고 닫은 탭 둘의 시각이 안 남아서.
// 지금도 통과해야 함(대조): 한도가 닫은 시각부터 다시 지나면 목록에 뜬다, 사람 차례 없이 탭만 닫으면 null, (나)·(다) 길로 끝난 뒤 닫아도 값이 남는다.
// 진짜 TabManager·Spaces(가짜 전자 뷰, 창 없음)를 쓴다. 이 파일은 MAB_SPACE_IDLE_MS=100.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mk, sleep } from '../.rail/check/M12-audit2/real-tabs.mjs'

process.env.MAB_SPACE_IDLE_MS = '100'
const near = (v, t0, t1, slack = 80) => typeof v === 'number' && v >= t0 - slack && v <= t1 + slack
async function twoTabs() {
  const { tabs, spaces } = await mk()
  const a = await spaces.create({ name: 'A', url: 'about:blank' })
  const t2 = await tabs.create({ url: 'about:blank', owner: 'A', space: a.space, openedBy: 'agent' })
  await sleep(250) // 유휴 한도(100ms)를 넘김, 그 뒤 조회 없음
  return { tabs, spaces, space: a.space, t1: a.tab, t2: t2.id }
}
const ids = (spaces) => spaces.reclaimable().map((c) => c.tab)

test('① 사람 차례를 열고 다 했음·조회 없이 곧바로 그 탭을 닫으면: lastWaitEndedOf 는 닫은 시각 근처, 남은 탭은 목록에 없다', async () => {
  const { tabs, spaces, space, t1, t2 } = await twoTabs()
  const t0 = Date.now()
  assert.equal(tabs.humanHandoff(t1, ''), true)
  await tabs.close(t1)
  const t1n = Date.now()
  assert.ok(near(tabs.lastWaitEndedOf(space), t0, t1n), `마지막 사람 활동이 닫은 시각 근처가 아님: ${tabs.lastWaitEndedOf(space)}`)
  assert.deepEqual(ids(spaces), [], `사람 차례가 막 닫힌 공간의 남은 탭이 곧바로 나옴(t2=${t2})`)
})
test('대조 ①: 닫은 시각부터 유휴 한도가 다시 지나면 남은 탭이 목록에 뜬다', async () => {
  const { tabs, spaces, t1, t2 } = await twoTabs()
  tabs.humanHandoff(t1, ''); await tabs.close(t1)
  await sleep(250)
  assert.deepEqual(ids(spaces), [t2])
})
test('② 사람 차례를 여는 순간에도 공간의 마지막 사람 활동이 적힌다(열려 있는 동안 공간은 살아 있다)', async () => {
  const { tabs, space, t1 } = await twoTabs()
  assert.equal(tabs.lastWaitEndedOf(space), null)
  const t0 = Date.now()
  tabs.humanHandoff(t1, '')
  assert.ok(near(tabs.lastWaitEndedOf(space), t0, Date.now()), `열린 시각이 안 적힘: ${tabs.lastWaitEndedOf(space)}`)
})
test('대조: 사람 차례가 열려 있는 동안은 남은 탭이 되찾기 목록에 없다', async () => {
  const { tabs, spaces, t1 } = await twoTabs()
  tabs.humanHandoff(t1, '')
  assert.deepEqual(ids(spaces), [])
})
test('대조: 사람 차례 없이 탭만 닫으면 마지막 사람 활동은 null(남은 탭은 유휴 한도 뒤 목록에 있음)', async () => {
  const { tabs, spaces, space, t1, t2 } = await twoTabs()
  await tabs.close(t1)
  assert.equal(tabs.lastWaitEndedOf(space), null)
  assert.deepEqual(ids(spaces), [t2])
})
test('(나) 다 했음으로 끝낸 뒤 닫아도 값이 남고 남은 탭은 곧바로 안 나온다', async () => {
  const { tabs, spaces, space, t1 } = await twoTabs()
  const t0 = Date.now()
  tabs.humanHandoff(t1, ''); await tabs.humanDone(t1, {}); await tabs.close(t1)
  assert.ok(near(tabs.lastWaitEndedOf(space), t0, Date.now())); assert.deepEqual(ids(spaces), [])
})
test('(다) 스스로 넘긴 차례를 되받은 뒤 닫아도 값이 남고 남은 탭은 곧바로 안 나온다', async () => {
  const { tabs, spaces, space, t1 } = await twoTabs()
  const t0 = Date.now()
  tabs.visiblePasswordCount = async () => 0 // 가짜 뷰는 쪽을 못 읽으니 '비밀번호 칸 0개' 로 답한다(되받기 앞 확인용)
  tabs.humanHandoff(t1, ''); const r = await tabs.humanTakeover(t1); await tabs.close(t1)
  assert.equal(r.released, true, JSON.stringify(r))
  assert.ok(near(tabs.lastWaitEndedOf(space), t0, Date.now())); assert.deepEqual(ids(spaces), [])
})
test('(라) 사람 차례가 열린 채 닫힌 탭이 둘이어도 마지막 사람 활동은 더 늦은 쪽', async () => {
  const { tabs, space, t1, t2 } = await twoTabs()
  tabs.humanHandoff(t1, ''); await tabs.close(t1)
  const first = tabs.lastWaitEndedOf(space)
  await sleep(60)
  tabs.humanHandoff(t2, ''); await tabs.close(t2)
  const second = tabs.lastWaitEndedOf(space)
  assert.ok(typeof first === 'number' && typeof second === 'number' && second > first, `${first} → ${second}`)
})
