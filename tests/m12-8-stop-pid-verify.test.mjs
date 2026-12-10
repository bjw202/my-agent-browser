// M12-8 b / M12-7 리뷰 must 7 → 감사2 #1 → 감사3b #1 로 새 설계(주인 결정 2026-12-10): s14 stop 은 남의 프로세스를 찾지 않고 pid 로 신호(0 포함)를 보내지 않는다.
// 옛 문제: 기록의 시작 시각이 null 이면 확인 없이 신호를 보내 pid 재사용 프로세스에 신호가 갈 수 있었다.
// 옛 기대 → 새 기대:
//   ① (시작 시각이 null 이고 통로 없음 → 신호 0·종료 1) → state.json 의 감독·앱 pid 가 "같은 환경 표지·같은 MAB_HOME 을 가진 살아 있는 남의 프로세스"를 가리켜도 신호 0회(신호 0 포함), 통로가 없으면 종료 1·"감독이 끝나지 않음", 남의 프로세스는 살아 있다.
//   ② 대조 (제어 소켓이 있으면 요청 {op:'stop'} 1회·신호 0·종료 0) → 요청 {op:'stop',runId} 1회·신호 0·종료 0·결과 줄은 셈 함수 결과.
// 방식: 실제 신호 없음. stop 서브명령을 자식으로 통째로 돌리되 .rail/check/M12-audit3b/audit3b-preload.mjs 로 process.kill·child_process 를 기록만 하는 가짜로 바꾼다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { aliveMine, BASE, RUN_ID, runStop, sleep, spawnOutsider } from '../.rail/check/M12-audit3b/lib.mjs'

const root = path.resolve(import.meta.dirname, '..')
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))
const okReply = (req) => ({ ok: true, runId: req?.runId, apps: 0 })

test('s14 stop: state.json 의 pid 가 살아 있는 남의 프로세스(같은 표지·같은 MAB_HOME)를 가리켜도 신호 0회, 통로가 없으면 아무것도 끝내지 않고 종료 1', { timeout: 90_000 }, async () => {
  const sup = spawnOutsider(); const ele = spawnOutsider()
  try {
    await sleep(100)
    const r = await runStop({ withControl: false, setup: (dir) => {
      const f = path.join(dir, 'state.json'); const st = JSON.parse(fs.readFileSync(f, 'utf8'))
      fs.writeFileSync(f, JSON.stringify({ ...st, supervisor: { pid: sup.pid }, electron: { pid: ele.pid } }))
    } })
    assert.deepEqual(r.kills, [], `신호(0 포함)가 감: ${JSON.stringify(r.kills)} ${r.out.slice(-200)}`)
    assert.deepEqual(r.ps, [], 'ps 를 부름')
    assert.equal(r.code, 1, r.out.slice(-300))
    assert.ok(r.out.includes('감독이 끝나지 않음'), r.out.slice(-300))
    // 남의 것은 건드리지 않음 단언(옛 단언의 새 꼴)
    assert.equal(aliveMine(sup.pid), true, '남의 프로세스(감독 자리)가 죽었음'); assert.equal(aliveMine(ele.pid), true, '남의 프로세스(앱 자리)가 죽었음')
  } finally { for (const k of [sup, ele]) { try { k.kill('SIGKILL') } catch {} } } // 내가 띄운 것만
})

test('대조: 제어 소켓이 있으면 끝내기 요청 {op:"stop",runId} 1회·신호 0회·종료 0', { timeout: 90_000 }, async () => {
  const want = s14Verdict(s14Counts({ cmds: [], records: [], simLog: [{ kind: 'work-done', ok: true, item: 1, t: BASE + 100 }], dones: [{ t: BASE - 10, from: BASE - 10 }], items: 1 }), { left: 0, apps: 0 })
  const r = await runStop({ reply: okReply })
  assert.deepEqual(r.kills, [], `신호가 감: ${JSON.stringify(r.kills)}`)
  assert.deepEqual(r.requests, [{ op: 'stop', runId: RUN_ID }])
  assert.equal(r.code, 0, r.out.slice(-300))
  assert.equal(r.last, want.line)
})
