// M12-8 b / M12-7 리뷰 must 10 → 감사3b #3 로 새 설계(주인 결정 2026-12-10): 시험 정리는 "내가 띄운 묶음"만. 같은 바이너리라고 시험 전에 있던 것·시험 도중 남이 띄운 것을 내 것으로 보지 않는다.
// 옛 문제: "시험 전에 없던 같은 바이너리 Electron 은 모두 내가 띄운 것" 으로 보고 종료해 남의 앱까지 죽었다. 옛 도우미 orphanTargets({supervisor,kids,apps,before,descendantsOf}) 는 없어졌다(ps·pgrep 으로 훑지 않는다).
// 옛 기대 → 새 기대:
//   ① (감독 자손도 아니고 처음 목록에도 없는 두 번째 앱 999 와 시험 전 앱 100 은 정리 대상에 들지 않음) → closeOwned 에 넘긴 손잡이의 묶음만 닫히고, 같은 환경 표지를 가진 묶음 밖 대역 둘(999·100 에 해당)은 살아 있다.
//   ② 대조 (감독이 띄운 앱과 그 자손 202 는 정리 대상에 듦) → 넘긴 손잡이의 우두머리와 그 손자(자손)가 모두 닫힌다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { aliveMine, killOwn, sleep, spawnOutsider, spawnTree } from '../.rail/check/M12-audit3b/lib.mjs'
import { spawnGroup } from '../scripts/s14-run.mjs'
import { closeOwned } from './helpers/orphan-targets.mjs'

const gone = async (pid) => { for (let i = 0; i < 60 && aliveMine(pid); i++) await sleep(50); return !aliveMine(pid) }

test('closeOwned 는 넘긴 묶음만 닫는다: 같은 표지를 가진 묶음 밖 대역(시험 전부터 있던 것·도중에 남이 띄운 것)은 살아 있다', { timeout: 60_000 }, async () => {
  const before = spawnOutsider(); const other = spawnOutsider() // 100·999 에 해당
  const mine = await spawnTree(spawnGroup)
  try {
    await sleep(100)
    assert.ok(aliveMine(before.pid) && aliveMine(other.pid) && aliveMine(mine.grandPid))
    assert.equal(await closeOwned([mine.child], { graceMs: 300 }), true)
    // 남의 것은 건드리지 않음 단언(옛 단언의 새 꼴)
    assert.equal(aliveMine(other.pid), true, '시험 도중 남이 띄운 프로세스(999)가 죽었음')
    assert.equal(aliveMine(before.pid), true, '시험 전부터 있던 프로세스(100)가 죽었음')
    assert.equal(await gone(mine.wrapperPid), true)
  } finally { killOwn(mine.child); for (const k of [before, other]) { try { k.kill('SIGKILL') } catch {} } }
})

test('대조: 넘긴 손잡이의 우두머리와 그 자손(손자)이 모두 닫힌다', { timeout: 60_000 }, async () => {
  const mine = await spawnTree(spawnGroup)
  try {
    assert.ok(mine.grandPid > 0)
    assert.equal(await closeOwned([mine.child], { graceMs: 300 }), true)
    assert.equal(await gone(mine.wrapperPid), true, '우두머리가 남음'); assert.equal(await gone(mine.grandPid), true, '자손이 남음')
  } finally { killOwn(mine.child) }
})
