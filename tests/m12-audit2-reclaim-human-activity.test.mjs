// M12 감사2 #8 → 이번 판(주인 결정 2026-12-10): "마지막 사람 활동" 시각 기록을 없앴다(다음 판에 설계부터, docs/NEXT.md).
// 사람 차례가 끝나는 모든 길에서 한도(100ms) 뒤에도 되찾기 목록이 비어 있고, 탭 관리자에 시각 기록 이름(lastWaitEndedOf)이 없다.
//   (가) 열기만 하고 닫음 (나) 다 했음 뒤 닫음 (다) 스스로 넘긴 차례를 되받은 뒤 닫음 (라) 열린 채 닫힌 탭 둘 (대조) 사람 차례 없이 닫음·열려 있는 동안
// 진짜 TabManager·Spaces(가짜 전자 뷰, 창 없음)를 쓴다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mk, sleep } from '../.rail/check/M12-audit2/real-tabs.mjs'

process.env.MAB_SPACE_IDLE_MS = '100'
async function twoTabs() {
  const { tabs, spaces } = await mk()
  const a = await spaces.create({ name: 'A', url: 'about:blank' })
  const t2 = await tabs.create({ url: 'about:blank', owner: 'A', space: a.space, openedBy: 'agent' })
  await sleep(250) // 예전 유휴 한도(100ms)를 넘김
  return { tabs, spaces, space: a.space, t1: a.tab, t2: t2.id }
}
const ids = (spaces) => spaces.reclaimable().map((c) => c.tab)

test('시각 기록이 없다: 탭 관리자에 lastWaitEndedOf 가 없고 탭 줄에 waitEndedAt 이 안 실린다', async () => {
  const { tabs, t1 } = await twoTabs()
  assert.equal(typeof tabs.lastWaitEndedOf, 'undefined')
  tabs.humanHandoff(t1, ''); await tabs.humanDone(t1, {})
  assert.equal(tabs.list().find((t) => t.id === t1).waitEndedAt, undefined)
})
test('(가) 사람 차례를 열고 다 했음·조회 없이 곧바로 그 탭을 닫아도 남은 탭은 곧바로도 한도 뒤에도 목록에 없다', async () => {
  const { tabs, spaces } = await twoTabs()
  tabs.humanHandoff(t1Of(tabs), ''); await tabs.close(t1Of(tabs))
  assert.deepEqual(ids(spaces), [])
  await sleep(250)
  assert.deepEqual(ids(spaces), [])
})
const t1Of = (tabs) => tabs.list()[0].id
test('(나) 다 했음으로 끝낸 뒤 닫아도 목록에 없다', async () => {
  const { tabs, spaces, t1 } = await twoTabs()
  tabs.humanHandoff(t1, ''); await tabs.humanDone(t1, {}); await tabs.close(t1)
  await sleep(250); assert.deepEqual(ids(spaces), [])
})
test('(다) 스스로 넘긴 차례를 되받은 뒤 닫아도 목록에 없다', async () => {
  const { tabs, spaces, t1 } = await twoTabs()
  tabs.visiblePasswordCount = async () => 0 // 가짜 뷰는 쪽을 못 읽으니 '비밀번호 칸 0개' 로 답한다(되받기 앞 확인용)
  tabs.humanHandoff(t1, ''); const r = await tabs.humanTakeover(t1); await tabs.close(t1)
  assert.equal(r.released, true, JSON.stringify(r))
  await sleep(250); assert.deepEqual(ids(spaces), [])
})
test('(라) 사람 차례가 열린 채 닫힌 탭이 둘이어도 목록에 없다', async () => {
  const { tabs, spaces, t1, t2 } = await twoTabs()
  tabs.humanHandoff(t1, ''); await tabs.close(t1)
  tabs.humanHandoff(t2, ''); await tabs.close(t2)
  await sleep(250); assert.deepEqual(ids(spaces), [])
})
test('대조: 사람 차례가 열려 있는 동안·사람 차례 없이 탭만 닫아도 목록에 없다(예전엔 한도 뒤 나왔다)', async () => {
  const a = await twoTabs()
  a.tabs.humanHandoff(a.t1, '')
  assert.deepEqual(ids(a.spaces), [])
  const b = await twoTabs()
  await b.tabs.close(b.t1)
  assert.deepEqual(ids(b.spaces), [])
})
