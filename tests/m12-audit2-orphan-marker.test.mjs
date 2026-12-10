// M12 감사2 #7 → 감사3b 로 새 설계(주인 결정 2026-12-10): 실행 표지(runId)는 "프로세스를 찾는 데" 쓰지 않고 stop↔감독이 같은 실행인지 확인하는 데만 쓴다. 정확 일치만 인정한다.
// 옛 기대 → 새 기대 (hasRunMarker·processHasRunMarker·processMentions 는 ps eww 로 남의 환경을 읽는 길이라 없어졌다):
//   ① (hasRunMarker 가 내보내져 있다) → 도우미·s14-run 이 그 이름들을 내보내지 않는다.
//   ② (hasRunMarker: 정확한 낱말이면 true) → controlReply: 요청의 runId 가 정확히 같을 때만 stop true.
//   ③ (뒤에 글자·앞 절반·앞에 글자·다른 runId·MAB_HOME 접두사 꼴이면 false) → controlReply: 뒤에 글자가 붙은·앞 절반·앞에 글자·다른·빈·배열 runId 이면 stop false(아무것도 끝내지 않음). stop 은 감독이 비슷한 runId 로 ok 를 답해도 끝난 것으로 보지 않는다.
//   ④ (정확한 표지 자식만 true, 비슷한 표지 자식은 false) → 정확한 표지를 가진 살아 있는 프로세스가 묶음 밖에 있으면 closeOwned 에 닿지 않는다(표지는 고르는 데 쓰지 않음. 비슷한 표지·표지 없음은 m12-audit-orphan-late-owned ④).
//   ⑤ (두 고아 시험의 ownedBy 가 processHasRunMarker 를 씀) → 고아 시험은 closeOwned/closeGroup 으로 자기 묶음만 닫는다(m12-audit-orphan-late-owned ② 가 소스 꼴을 봄).
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import path from 'node:path'
import test from 'node:test'
import { aliveMine, killOwn, runStop, S14, sleep, spawnOutsider } from '../.rail/check/M12-audit3b/lib.mjs'
import * as H from './helpers/orphan-targets.mjs'
import { spawnGroup } from '../scripts/s14-run.mjs'
import { closeOwned } from './helpers/orphan-targets.mjs'

const S = await import(S14)
const runId = crypto.randomBytes(16).toString('hex')
const line = (rid) => JSON.stringify({ op: 'stop', runId: rid })

test('① 옛 표지 고르기 이름은 도우미에도 s14-run 에도 내보내져 있지 않다', () => {
  for (const mod of [H, S]) for (const n of ['hasRunMarker', 'processHasRunMarker', 'processMentions', 'countMarked', 'orphanTargets']) assert.equal(n in mod, false, `${n} 이 남음`)
  assert.equal(typeof H.closeOwned, 'function'); assert.equal(typeof S.controlReply, 'function')
})
test('② controlReply: runId 가 정확히 같으면 stop true', () => {
  const r = S.controlReply(line(runId), runId)
  assert.equal(r.stop, true); assert.deepEqual(r.reply, { ok: true, runId })
})
test('③ controlReply: 뒤에 글자·앞 절반·앞에 글자·다른·빈·배열 runId 와 빈 감독 runId 는 stop false', () => {
  const other = crypto.randomBytes(16).toString('hex')
  for (const rid of [`${runId}x`, `${runId}-other`, runId.slice(0, 16), `X${runId}`, other, '', [runId], null]) assert.equal(S.controlReply(line(rid), runId).stop, false, String(rid))
  for (const mine of ['', null, undefined, runId.slice(0, 16)]) assert.equal(S.controlReply(line(runId), mine).stop, false, `감독 runId ${mine}`)
})
test('③ stop 은 감독이 비슷한 runId(뒤에 글자·앞 절반)로 ok 를 답해도 끝난 것으로 보지 않는다', { timeout: 120_000 }, async () => {
  for (const make of [(rid) => `${rid}-other`, (rid) => rid.slice(0, 16)]) {
    const r = await runStop({ reply: (req) => ({ ok: true, runId: make(req.runId), apps: 0 }), closeAfterOk: false })
    assert.equal(r.code, 1, r.out.slice(-300)); assert.ok(r.out.includes('감독이 끝나지 않음')); assert.deepEqual(r.kills, [])
  }
})
test('④ 정확한 표지를 가진 묶음 밖 프로세스는 closeOwned 에 닿지 않는다(표지로 고르지 않음. 비슷한 표지·표지 없음은 m12-audit-orphan-late-owned ④)', { timeout: 60_000 }, async () => {
  const mine = spawnGroup(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' })
  const exact = spawnOutsider() // 환경에 정확한 MAB_S14_RUN
  try {
    await sleep(200)
    assert.equal(await closeOwned([mine], { graceMs: 200 }), true)
    assert.equal(aliveMine(exact.pid), true, '정확한 표지를 가진 묶음 밖 프로세스가 죽었음') // 남의 것은 건드리지 않음
  } finally { killOwn(mine); try { exact.kill('SIGKILL') } catch {} }
})
