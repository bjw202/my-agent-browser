// M12 감사 must 9 → 감사2 #7 → 감사3b #3 로 새 설계(주인 결정 2026-12-10): 늦게 뜨고 우두머리가 죽으며 부모를 잃은 이 시험 소유 프로세스도 "묶음" 으로 닫는다. 표지·환경·글자로 고르지 않는다.
// 옛 문제: 감독 중단 시험이 처음 자손 목록을 읽은 뒤에 뜨고 감독이 죽으며 부모를 잃은 이 시험 소유 앱을 고아 판정에서 놓쳤다(ownedBy 를 안 넘김). 옛 해법 ownedBy/processHasRunMarker 는 ps 로 남의 프로세스 환경을 읽어 골랐다 → 없어졌다.
// 옛 기대 → 새 기대:
//   ① (ownedBy 를 넘기면 늦게 뜬 이 시험 소유 202 가 들고 남의 앱 999·시험 전 앱 100 은 빠짐) → 우두머리가 이미 끝나 부모를 잃은 손자도 같은 묶음이라 closeOwned 가 닫고, 묶음 밖 대역은 살아 있다.
//   ② (두 감독 중단 시험의 orphanTargets 부름이 ownedBy 를 넘김) → 감독 중단 시험(tests/m12-6-fix-orphan.test.mjs)은 closeOwned/closeGroup 으로 닫고 pgrep·ps·orphanTargets·processHasRunMarker 를 쓰지 않는다(소스 부름 꼴).
//   ③ 대조 (ownedBy 가 없으면 감독 자손·처음 본 자손만 듦, 202 는 빠짐) → 빈 목록·손잡이가 아닌 숫자 pid 를 넘기면 아무것도 닫지 않는다.
//   ④ (MAB_HOME 이 같아도 MAB_S14_RUN 이 없거나 다른 프로세스는 정리 대상이 아님) → 환경·MAB_HOME·MAB_S14_RUN 이 모두 같아도 묶음 밖이면 닫히지 않는다(표지 낱말 꼴이 정확하든 비슷하든 상관없음: 표지는 고르는 데 쓰지 않는다).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { aliveMine, killOwn, RUN_ID, sleep, spawnOutsider, tmp, waitFor } from '../.rail/check/M12-audit3b/lib.mjs'
import { spawnGroup } from '../scripts/s14-run.mjs'
import { closeOwned } from './helpers/orphan-targets.mjs'

const root = path.resolve(import.meta.dirname, '..')
const gone = async (pid) => { for (let i = 0; i < 60 && aliveMine(pid); i++) await sleep(50); return !aliveMine(pid) }
// 우두머리가 손자를 띄우고 곧바로 끝난다(손자는 같은 묶음에 남아 부모를 잃는다)
const LEADER = `import { spawn } from 'node:child_process'; import fs from 'node:fs'
const g = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)'], { stdio: 'ignore' }); fs.writeFileSync(process.argv[1], String(g.pid)); setTimeout(() => process.exit(0), 200)`

test('① 우두머리가 끝나 부모를 잃은 손자도 같은 묶음이라 closeOwned 가 닫는다(묶음 밖 대역은 그대로)', { timeout: 60_000 }, async () => {
  const outsider = spawnOutsider()
  const f = path.join(fs.mkdtempSync(path.join(tmp, 'late-')), 'pid')
  const child = spawnGroup(process.execPath, ['--input-type=module', '-e', LEADER, f], { stdio: 'ignore' })
  try {
    const grand = await waitFor(() => { try { return Number(fs.readFileSync(f, 'utf8')) } catch { return 0 } })
    assert.ok(grand > 0, '손자를 못 띄움')
    await waitFor(() => child.exitCode !== null) // 우두머리가 끝날 때까지
    assert.equal(aliveMine(grand), true, '손자가 이미 없음(시험 자체 오류)')
    assert.equal(await closeOwned([child], { graceMs: 300 }), true)
    assert.equal(await gone(grand), true, '부모를 잃은 손자가 남음')
    assert.equal(aliveMine(outsider.pid), true, '묶음 밖 남의 프로세스가 죽었음') // 남의 것은 건드리지 않음
  } finally { killOwn(child); try { outsider.kill('SIGKILL') } catch {} }
})

test('② 감독 중단 시험은 closeOwned/closeGroup 으로 닫고 pgrep·ps·옛 이름을 쓰지 않는다(소스 부름 꼴)', () => {
  const src = fs.readFileSync(path.join(root, 'tests/m12-6-fix-orphan.test.mjs'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
  assert.match(src, /closeOwned|closeGroup/, '감독 중단 시험이 자기 묶음을 닫지 않음')
  for (const bad of ['pgrep', "'ps'", 'orphanTargets', 'processHasRunMarker', 'processMentions']) assert.equal(src.includes(bad), false, `옛 방식이 남음: ${bad}`)
})

test('③ 대조: 빈 목록이거나 손잡이가 아닌 숫자 pid 를 넘기면 아무것도 닫지 않는다', { timeout: 30_000 }, async () => {
  const outsider = spawnOutsider()
  try {
    assert.equal(await closeOwned([], { graceMs: 100 }), false)
    let r; try { r = await closeOwned([outsider.pid], { graceMs: 100 }) } catch { r = false }
    assert.equal(r, false); await sleep(200)
    assert.equal(aliveMine(outsider.pid), true, '숫자 pid 를 받아 그 프로세스를 닫았음')
  } finally { try { outsider.kill('SIGKILL') } catch {} }
})

test('④ 환경·MAB_HOME·MAB_S14_RUN 이 모두 같아도(표지가 정확하든·뒤에 글자가 붙었든·없든) 묶음 밖이면 닫히지 않는다', { timeout: 60_000 }, async () => {
  const home = path.join(tmp, 'home-same')
  const kids = []
  const mk = (env) => { const c = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)', `MAB_HOME=${home}`], { stdio: 'ignore', detached: true, env: { ...process.env, MAB_HOME: home, ...env } }); c.unref(); kids.push(c); return c }
  const mine = spawnGroup(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore', env: { ...process.env, MAB_HOME: home, MAB_S14_RUN: RUN_ID } })
  try {
    const exact = mk({ MAB_S14_RUN: RUN_ID }); const near = mk({ MAB_S14_RUN: `${RUN_ID}-other` }); const none = mk({})
    await sleep(300)
    assert.equal(await closeOwned([mine], { graceMs: 300 }), true)
    assert.equal(await gone(mine.pid), true)
    for (const [name, k] of [['정확한 표지', exact], ['비슷한 표지', near], ['표지 없음', none]]) assert.equal(aliveMine(k.pid), true, `${name}의 묶음 밖 프로세스가 죽었음`)
  } finally { killOwn(mine); for (const k of kids) { try { k.kill('SIGKILL') } catch {} } }
})
