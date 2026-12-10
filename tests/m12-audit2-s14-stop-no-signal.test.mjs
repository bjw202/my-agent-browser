// M12 감사2 #1 → 감사3b 로 다듬음 — s14 stop 은 pid 로 신호를 보내지 않는다. 주인 결정 2026-12-10.
// 계약: state.json `control` = 제어 유닉스 소켓. stop 은 그 소켓에 {"op":"stop","runId":<state.json runId>} 한 줄을 보내고, 감독이 같은 runId 로 {"ok":true,"runId":…,"apps":<남은 앱·도우미 묶음 수>} 를 답하면 끝난 것으로 본다.
//   통로가 없거나 답이 없거나 runId 가 다르면: process.kill(신호 0 포함) 0회·ps 0회·종료 1·"감독이 끝나지 않음" 한 줄.
// 옛 기대 → 새 기대:
//   ① (기록·ps 가 모두 맞아도 신호 0회) → child_process 어디에도 ps 가 없고 process.kill 부름 0회.
//   ② (요청 {op:'stop'} 1회·종료 0·결과 줄은 셈 함수 결과) → 요청 {op:'stop',runId} 1회·종료 0·결과 줄은 셈 함수 결과(apps 는 감독 답의 값).
//   ③ (통로 없으면 신호 0·종료 1·"감독이 끝나지 않음" 한 줄) → 같음.
//   ⑤ 새(계약 밖 추가, 보고에 적음): 감독이 스스로 끝나며 남긴 마무리 기록 final.json({runId,apps})은 runId 가 정확히 같고 apps 가 0 일 때만 소켓 없이도 셈을 낸다. runId 가 다르거나 apps 가 없거나 1 이상이면 통과로 내지 않는다.
//   ⑥ 새: state.json 에 소켓 폴더(sockDir)가 없으면 엔진을 부르지 않고 남은 데몬은 읽지 못함(통과 아님).
//   ④ 새: 감독 답에 남은 묶음 수(apps)가 없으면 셈을 통과로 내지 않는다(종료 1·"읽지 못함"). apps 가 1 이상이어도 종료 1.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { BASE, RUN_ID, runStop } from '../.rail/check/M12-audit3b/lib.mjs'

const root = path.resolve(import.meta.dirname, '..')
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))
const expect = (apps) => s14Verdict(s14Counts({ cmds: [], records: [], simLog: [{ kind: 'work-done', ok: true, item: 1, t: BASE + 100 }], dones: [{ t: BASE - 10, from: BASE - 10 }], items: 1 }), { left: 0, apps })
const okReply = (apps) => (req) => ({ ok: true, runId: req?.runId, ...(apps === undefined ? {} : { apps }) })

test('① 기록·소켓이 모두 맞아도 pid 로 신호(0 포함)를 보내지 않고 ps 도 부르지 않는다', { timeout: 90_000 }, async () => {
  const r = await runStop({ reply: okReply(0) })
  assert.deepEqual(r.kills, [], `신호가 감: ${JSON.stringify(r.kills)} ${r.out.slice(-200)}`)
  assert.deepEqual(r.ps, [], `ps 부름: ${JSON.stringify(r.ps)}`)
})

test('② 감독 대역이 제어 소켓에서 {"op":"stop","runId":…} 을 1회 받고 stop 은 종료 0·결과 줄은 셈 함수 결과', { timeout: 90_000 }, async () => {
  const r = await runStop({ reply: okReply(0) })
  assert.equal(r.requests.length, 1, `끝내기 요청 ${r.requests.length}회: ${r.out.slice(-200)}`)
  assert.deepEqual(r.requests[0], { op: 'stop', runId: RUN_ID })
  assert.equal(expect(0).code, 0, `시험 자체 오류: 기대 셈이 통과가 아님 ${expect(0).line}`)
  assert.equal(r.code, 0, r.out.slice(-300))
  assert.equal(r.last, expect(0).line)
})

test('③ 제어 통로가 없으면 신호 0회·종료 1·"감독이 끝나지 않음" 한 줄', { timeout: 90_000 }, async () => {
  const r = await runStop({ withControl: false })
  assert.deepEqual(r.kills, [], `신호가 감: ${JSON.stringify(r.kills)}`)
  assert.equal(r.code, 1, r.out.slice(-300))
  assert.equal(r.out.split('\n').filter((l) => l.includes('감독이 끝나지 않음')).length, 1, r.out.slice(-300))
})

test('④ 감독 답에 남은 묶음 수가 없거나 1 이상이면 셈을 통과로 내지 않는다(종료 1)', { timeout: 120_000 }, async () => {
  const none = await runStop({ reply: okReply(undefined) })
  assert.equal(none.code, 1, none.out.slice(-300)); assert.ok(none.out.includes('읽지 못함'), none.out.slice(-300))
  assert.deepEqual(none.kills, [])
  const one = await runStop({ reply: okReply(1) })
  assert.equal(one.code, 1, one.out.slice(-300)); assert.ok(one.out.includes('남은 앱·감독 프로세스 1'), one.out.slice(-300))
})

const finalJson = (obj) => (dir) => fs.writeFileSync(path.join(dir, 'final.json'), JSON.stringify(obj))
test('⑤ final.json: 같은 runId·apps 0 이면 소켓 없이 셈을 내고(종료 0), 다른 runId·apps 없음·apps 1 이상이면 끝난 것으로 보거나 통과로 내지 않는다(신호 0·ps 0)', { timeout: 120_000 }, async () => {
  const good = await runStop({ withControl: false, setup: finalJson({ runId: RUN_ID, apps: 0 }) })
  assert.equal(good.code, 0, good.out.slice(-300)); assert.equal(good.last, expect(0).line); assert.deepEqual(good.kills, []); assert.deepEqual(good.ps, [])
  const other = await runStop({ withControl: false, setup: finalJson({ runId: `${RUN_ID}-other`, apps: 0 }) })
  assert.equal(other.code, 1); assert.ok(other.out.includes('감독이 끝나지 않음'), other.out.slice(-300))
  const noApps = await runStop({ withControl: false, setup: finalJson({ runId: RUN_ID }) })
  assert.equal(noApps.code, 1, noApps.out.slice(-300)); assert.ok(noApps.out.includes('읽지 못함'))
  const left = await runStop({ withControl: false, setup: finalJson({ runId: RUN_ID, apps: 1 }) })
  assert.equal(left.code, 1, left.out.slice(-300))
  for (const r of [other, noApps, left]) { assert.deepEqual(r.kills, []); assert.deepEqual(r.ps, []) }
})

test('⑥ state.json 에 소켓 폴더(sockDir)가 없으면 엔진을 부르지 않고 남은 데몬은 읽지 못함이라 통과가 아니다', { timeout: 90_000 }, async () => {
  const r = await runStop({ reply: okReply(0), setup: (dir) => { const f = path.join(dir, 'state.json'); const st = JSON.parse(fs.readFileSync(f, 'utf8')); delete st.sockDir; fs.writeFileSync(f, JSON.stringify(st)) } })
  assert.equal(r.code, 1, r.out.slice(-300)); assert.ok(r.out.includes('남은 데몬 읽지 못함'), r.out.slice(-300))
  assert.deepEqual(r.cps.filter((c) => c.file !== process.execPath && /session|agent-browser/.test(c.args.join(' '))), [], '엔진을 부름')
})
