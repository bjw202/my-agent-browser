// M12 감사3b #C — 표지(runId)가 다른 감독은 끝내지 않는다(#1). 주인 결정 2026-12-10.
// 계약(제어 소켓 꼴): stop 은 state.json `control` 소켓에 한 줄 JSON {"op":"stop","runId":"<state.json runId>"} 을 보낸다.
//   감독은 runId 가 자기 것과 정확히 같을 때만 {"ok":true,"runId":<자기 것>} 로 답하고 끝낸다. 다르면 {"ok":false} 를 답하고 아무것도 끝내지 않는다.
//   stop 은 답의 runId 가 state.json runId 와 정확히 같을 때만 끝난 것으로 본다. 감독 쪽 판단은 export function controlReply(line, runId) → { reply, stop }.
// 지금 실패해야 함: ① controlReply 가 없다 ② 지금 stop 은 {"ok":true} 만 보고 끝난 것으로 보고(종료 1·"감독이 끝나지 않음" 안 나옴), 신호도 부른다 ④ 요청 줄에 runId 가 없다(지금은 ESRCH 로 감독을 죽은 것으로 봐 요청 자체를 안 보냄).
// 지금도 통과해야 함(대조): ③ 같은 runId 를 답하면 "감독이 끝나지 않음" 한 줄이 없다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { RUN_ID, runStop, S14 } from './lib.mjs'

const mod = await import(S14)
const OTHER = 'cd'.repeat(16)

test('① controlReply: 같은 runId → stop true·ok true·runId 같음', () => {
  assert.equal(typeof mod.controlReply, 'function', 'controlReply 가 없음')
  const r = mod.controlReply(JSON.stringify({ op: 'stop', runId: RUN_ID }), RUN_ID)
  assert.equal(r.stop, true); assert.equal(r.reply.ok, true); assert.equal(r.reply.runId, RUN_ID)
})
test('① controlReply: 다른 runId·없음·앞 절반·op 다름·깨진 JSON → stop false·ok false', () => {
  assert.equal(typeof mod.controlReply, 'function', 'controlReply 가 없음')
  const lines = [
    JSON.stringify({ op: 'stop', runId: OTHER }), JSON.stringify({ op: 'stop' }), JSON.stringify({ op: 'stop', runId: RUN_ID.slice(0, 16) }),
    JSON.stringify({ op: 'status', runId: RUN_ID }), JSON.stringify({ op: 'stop', runId: RUN_ID + 'x' }), JSON.stringify({ op: 'stop', runId: [RUN_ID] }), '{"op":"stop","runId":', '', 'stop',
  ]
  for (const l of lines) {
    const r = mod.controlReply(l, RUN_ID)
    assert.equal(r.stop, false, `끝내면 안 되는 줄: ${l}`); assert.equal(r.reply.ok, false, `ok 가 true: ${l}`)
  }
})

for (const [name, reply] of [['runId 없는 {"ok":true}', () => ({ ok: true })], ['다른 runId 의 ok', () => ({ ok: true, runId: OTHER })], ['앞 절반 runId 의 ok', () => ({ ok: true, runId: RUN_ID.slice(0, 16) })]]) {
  test(`② 대역이 ${name} 를 답하면 stop 은 종료 1·"감독이 끝나지 않음" 한 줄·신호 0`, { timeout: 120_000 }, async () => {
    const r = await runStop({ reply, closeAfterOk: false })
    assert.equal(r.code, 1, r.out.slice(-300))
    assert.equal(r.out.split('\n').filter((l) => l.includes('감독이 끝나지 않음')).length, 1, r.out.slice(-300))
    assert.deepEqual(r.kills, [], `신호(0 포함) 부름: ${JSON.stringify(r.kills)}`)
  })
}

test('대조 ③: 같은 runId 를 답하면 stop 은 끝난 것으로 보고 "감독이 끝나지 않음" 줄이 없다', { timeout: 120_000 }, async () => {
  const r = await runStop()
  assert.equal(r.out.includes('감독이 끝나지 않음'), false, r.out.slice(-300))
})

test('④ stop 이 보낸 요청 줄에 state.json runId 가 정확히 들어 있다', { timeout: 120_000 }, async () => {
  const r = await runStop()
  assert.equal(r.requests.length, 1, `요청 ${r.requests.length}회: ${r.out.slice(-300)}`)
  assert.deepEqual(r.requests[0], { op: 'stop', runId: RUN_ID })
  assert.ok(r.rawLines[0].includes(`"runId":"${RUN_ID}"`), r.rawLines[0])
})
