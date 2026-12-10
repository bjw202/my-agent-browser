// M12 감사3b #E — 시험 도우미도 자기 묶음만(#3). 주인 결정 2026-12-10.
// 계약: tests/helpers/orphan-targets.mjs 는 ps 없이, 시험이 spawnGroup 으로 띄운 손잡이들만 받아 closeGroup 으로 닫는
//   export async function closeOwned(children, opts) 를 내보낸다. orphanTargets·processHasRunMarker·processMentions 는 없어진다. pid 목록을 받는 길이 없다.
// 지금 실패해야 함: 전부(closeOwned·spawnGroup 이 없고 옛 이름이 남아 있다). 지금도 통과해야 함(대조): 없음.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { aliveMine, killOwn, root, S14, sleep, spawnOutsider, spawnTree } from './lib.mjs'

const helperPath = path.join(root, 'tests/helpers/orphan-targets.mjs')
const helper = await import(helperPath)
const { spawnGroup } = await import(S14)
const gone = async (pid) => { for (let i = 0; i < 60 && aliveMine(pid); i++) await sleep(50); return !aliveMine(pid) }

test('① closeOwned([묶음1, 묶음2]) 뒤 두 묶음의 모든 pid 가 없고, 묶음 밖 남의 대역은 살아 있다', { timeout: 60_000 }, async () => {
  assert.equal(typeof helper.closeOwned, 'function', 'closeOwned 가 없음'); assert.equal(typeof spawnGroup, 'function', 'spawnGroup 이 없음')
  const outsider = spawnOutsider()
  const a = await spawnTree(spawnGroup); const b = await spawnTree(spawnGroup)
  try {
    assert.ok(a.grandPid > 0 && b.grandPid > 0)
    await helper.closeOwned([a.child, b.child], { graceMs: 300 })
    for (const p of [a.wrapperPid, a.grandPid, b.wrapperPid, b.grandPid]) assert.equal(await gone(p), true, `pid ${p} 가 남음`)
    // 남의 것은 건드리지 않음 단언
    assert.equal(aliveMine(outsider.pid), true, '같은 환경 표지를 가진 묶음 밖 남의 프로세스가 죽었음')
  } finally { killOwn(a.child); killOwn(b.child); try { outsider.kill('SIGKILL') } catch {} }
})

test('② 손잡이가 아닌 숫자 pid 를 넘기면 아무것도 닫지 않고 false 또는 오류', { timeout: 30_000 }, async () => {
  assert.equal(typeof helper.closeOwned, 'function', 'closeOwned 가 없음')
  const outsider = spawnOutsider()
  try {
    let r; let threw = false
    try { r = await helper.closeOwned([outsider.pid], { graceMs: 200 }) } catch { threw = true }
    await sleep(300)
    // 남의 것은 건드리지 않음 단언
    assert.equal(aliveMine(outsider.pid), true, '숫자 pid 를 받아 그 프로세스를 닫았음')
    assert.ok(threw || r === false, `false 도 오류도 아님: ${r}`)
  } finally { try { outsider.kill('SIGKILL') } catch {} }
})

test('③ 옛 이름 orphanTargets·processHasRunMarker·processMentions·hasRunMarker 는 없어졌다', () => {
  const bad = Object.keys(helper).filter((n) => ['orphanTargets', 'processHasRunMarker', 'processMentions', 'hasRunMarker'].includes(n))
  assert.deepEqual(bad, [], `남은 이름: ${bad}`)
})
