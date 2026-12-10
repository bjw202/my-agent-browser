// M12 감사3b #B — 묶음(프로세스 그룹) 전체를 닫는다(#2). 주인 결정 2026-12-10.
// 계약: scripts/s14-run.mjs 가 export function spawnGroup(cmd, args, opts)(detached 새 그룹의 ChildProcess)와
//   export async function closeGroup(child, { graceMs } = {})(그 그룹 전체에 SIGTERM → graceMs → 남았으면 그룹 전체 SIGKILL → 그룹이 비었으면 true, 못 확인하면 false)를 내보낸다.
// 시험: 감싸개(SIGTERM 을 손자에게 전하기만 하고 손자가 끝날 때까지 삶)와 손자(SIGTERM 무시)를 띄우고 closeGroup 뒤 두 pid 가 모두 없다.
// 지금 실패해야 함: spawnGroup·closeGroup 이 없다(전부). 지금도 통과해야 함(대조): 없음.
// 감독 쪽(supervise·start 가 spawnGroup/closeGroup 으로 띄우고 닫는지): supervise·start 는 내보낸 함수가 아니고 진짜 앱·흉내 사이트를 띄워야 돌아가므로 앱 없이 볼 방법이 없다 → 이 시험은 closeGroup 계약만 본다(보고에 적음).
import assert from 'node:assert/strict'
import test from 'node:test'
import { aliveMine, killOwn, S14, sleep, spawnTree } from './lib.mjs'

const mod = await import(S14)
const gone = async (pid) => { for (let i = 0; i < 60 && aliveMine(pid); i++) await sleep(50); return !aliveMine(pid) }

test('① closeGroup(child,{graceMs:300}) 뒤 감싸개·손자 pid 가 모두 없고 true 를 돌려준다', { timeout: 60_000 }, async () => {
  assert.equal(typeof mod.spawnGroup, 'function', 'spawnGroup 이 없음'); assert.equal(typeof mod.closeGroup, 'function', 'closeGroup 이 없음')
  const t = await spawnTree(mod.spawnGroup)
  try {
    assert.ok(t.grandPid > 0 && aliveMine(t.wrapperPid) && aliveMine(t.grandPid), '흉내 트리가 안 떴음')
    const t0 = Date.now()
    const ok = await mod.closeGroup(t.child, { graceMs: 300 })
    assert.equal(ok, true, 'closeGroup 이 true 가 아님')
    assert.ok(Date.now() - t0 < 10_000, '너무 오래 걸림')
    assert.equal(await gone(t.wrapperPid), true, `감싸개 ${t.wrapperPid} 가 남음`)
    assert.equal(await gone(t.grandPid), true, `손자 ${t.grandPid} 가 남음(감싸개만 KILL 하면 고아로 남는 꼴)`)
  } finally { killOwn(t.child) }
})

test('② spawnGroup 은 새 프로세스 그룹을 만든다(손잡이 pid 가 그룹 번호)', async () => {
  assert.equal(typeof mod.spawnGroup, 'function', 'spawnGroup 이 없음')
  const t = await spawnTree(mod.spawnGroup)
  try {
    assert.equal(aliveMine(-t.child.pid), true, '손잡이 pid 를 그룹 번호로 하는 그룹이 없음(detached 아님)')
  } finally { killOwn(t.child) }
})

test('③ 이미 끝난 묶음에 closeGroup 을 불러도 true(그룹이 비었음)', { timeout: 30_000 }, async () => {
  assert.equal(typeof mod.closeGroup, 'function', 'closeGroup 이 없음')
  const t = await spawnTree(mod.spawnGroup)
  try {
    assert.equal(await mod.closeGroup(t.child, { graceMs: 200 }), true)
    assert.equal(await mod.closeGroup(t.child, { graceMs: 200 }), true)
  } finally { killOwn(t.child) }
})
