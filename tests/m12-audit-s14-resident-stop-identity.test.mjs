// M12 감사 must 6 → 감사2 #1 → 감사3b #1 로 새 설계(주인 결정 2026-12-10): s14 stop 은 pid·시작 시각·명령 줄을 대조해 신호를 보내는 길 자체가 없고, 감독의 정체는 제어 소켓의 실행 표지(runId) 주고받기로만 확인한다.
// 옛 기대 → 새 기대:
//   ① (시작 시각만 같고 명령 줄이 다른 pid 둘에는 신호 0, 통로 없으면 종료 1) → 명령 줄·환경·MAB_HOME·MAB_S14_RUN 이 모두 같은 "남의" 살아 있는 프로세스 둘이 state.json pid 자리에 있어도 신호 0회, 통로 없으면 종료 1·"감독이 끝나지 않음", 남의 것은 살아 있다.
//   ② 대조 (이 s14 폴더 제어 소켓에 {op:'stop'} 1회·신호 0) → {op:'stop',runId} 1회·신호 0·종료 0.
//   ③ (다른 실행 폴더의 제어 소켓이면 요청 안 보냄·신호 0·종료 1) → 같음(요청 안 보냄·신호 0·종료 1). 더해서 ④ 같은 소켓이어도 감독이 다른 runId 로 ok 를 답하면(표지가 다른 감독) 끝난 것으로 보지 않는다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { aliveMine, controlStub, RUN_ID, runStop, sleep, spawnOutsider, tmp } from '../.rail/check/M12-audit3b/lib.mjs'

const withPids = (sup, ele, extra = {}) => (dir) => {
  const f = path.join(dir, 'state.json'); const st = JSON.parse(fs.readFileSync(f, 'utf8'))
  fs.writeFileSync(f, JSON.stringify({ ...st, supervisor: { pid: sup.pid }, electron: { pid: ele.pid }, ...extra }))
}

test('① 같은 환경 표지·MAB_HOME 의 살아 있는 남의 프로세스 둘이 pid 자리에 있어도 신호 0회, 통로가 없으면 아무것도 끝내지 않고 종료 1', { timeout: 90_000 }, async () => {
  const a = spawnOutsider(); const b = spawnOutsider()
  try {
    await sleep(100)
    const r = await runStop({ withControl: false, setup: withPids(a, b) })
    assert.deepEqual(r.kills, [], `신호가 감: ${JSON.stringify(r.kills)} ${r.out.slice(-200)}`)
    assert.equal(r.code, 1); assert.ok(r.out.includes('감독이 끝나지 않음'), r.out.slice(-300))
    assert.equal(aliveMine(a.pid), true, '남의 프로세스가 죽었음'); assert.equal(aliveMine(b.pid), true, '남의 프로세스가 죽었음')
  } finally { for (const k of [a, b]) { try { k.kill('SIGKILL') } catch {} } }
})

test('② 대조: 이 s14 폴더 제어 소켓에 끝내기 요청 {op:"stop",runId} 1회, 신호 0회, 종료 0', { timeout: 90_000 }, async () => {
  const r = await runStop({ reply: (req) => ({ ok: true, runId: req?.runId, apps: 0 }) })
  assert.deepEqual(r.kills, [], `신호가 감: ${JSON.stringify(r.kills)} ${r.out.slice(-200)}`)
  assert.deepEqual(r.requests, [{ op: 'stop', runId: RUN_ID }])
  assert.equal(r.code, 0, r.out.slice(-300))
})

test('③ 제어 소켓이 다른 실행(다른 s14 폴더) 것이면 그 소켓에 요청을 보내지 않고 신호 0회·종료 1', { timeout: 90_000 }, async () => {
  const otherDir = fs.mkdtempSync(path.join(tmp, 'other-'))
  const otherSock = path.join(otherDir, 'c.sock')
  const other = await controlStub(otherSock, (req) => ({ ok: true, runId: req?.runId, apps: 0 }))
  try {
    const r = await runStop({ setup: (dir) => { const f = path.join(dir, 'state.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), control: otherSock })) } })
    assert.deepEqual(other.got, [], `다른 실행의 감독에게 끝내라고 함: ${JSON.stringify(other.got)}`)
    assert.deepEqual(r.requests, []); assert.deepEqual(r.kills, [], `신호가 감: ${JSON.stringify(r.kills)}`)
    assert.equal(r.code, 1); assert.ok(r.out.includes('감독이 끝나지 않음'), r.out.slice(-300))
  } finally { await other.close() }
})

test('④ 같은 소켓이어도 표지(runId)가 다른 감독이 ok 를 답하면 끝난 것으로 보지 않는다(종료 1·신호 0)', { timeout: 90_000 }, async () => {
  const r = await runStop({ reply: () => ({ ok: true, runId: `${RUN_ID}-other`, apps: 0 }), closeAfterOk: false })
  assert.deepEqual(r.kills, []); assert.equal(r.code, 1, r.out.slice(-300))
  assert.equal(r.out.split('\n').filter((l) => l.includes('감독이 끝나지 않음')).length, 1)
})
