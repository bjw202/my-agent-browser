// M12-8 b / M12-7 리뷰 must 8 (감사2 #6 로 셈은 mab 기록으로: records[i] 가 감싸개 줄 cmds[i] 의 mab 기록 {name,code,exit}).
// 새 기대: js 기록 줄은 풀림 시각을 품든 말든 셈 못 함이라 판정이 통과가 아니다. 대조: 걸음을 한 줄씩 부르면(기록 name 이 각각 click) 그대로 센다.
// (아래는 옛 머리 설명)
// 문제: s14 감싸개(scripts/s14-run.mjs wrap)는 `mab js` 한 번을 cmds.jsonl 한 줄로만 적는다(name:'js', loggedOut·code 없음).
//       대본 안 여러 걸음에서 풀림·거절·추가 읽기가 나도 셈(s14Counts·s14Verdict)은 그 걸음들을 못 보고 "헛걸음 0·통과"로 낸다.
// 기대: 셈이 그 걸음들을 세거나, 걸음을 못 세는 js 줄이 풀림 시간대에 걸리면 "못 셈"으로 판정을 통과(code 0)로 내지 않는다.
// 방식: 내보내진 순수 함수 s14Counts·s14Verdict 에 감싸개 기록 꼴(cmds)을 직접 준다. 진짜 앱·사이트 없음.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))

const base = 1_000_000
const cmd = (t0, t1, name, extra = {}) => ({ t0: base + t0, t1: base + t1, name, sub: '', key: null, skip: false, exit: 0, code: null, loggedOut: false, dialog: false, ...extra })
const simLog = [
  { kind: 'work-done', ok: true, item: 1, t: base + 100 },
  { kind: 'expired-response', mode: 'redirect', t: base + 1500 }, // 세 번째 걸음 도중 세션이 풀림
]
const dones = [{ t: base + 3000, from: base }]
const rec = (name) => ({ name, code: null, exit: 0 })
const verdict = (cmds) => {
  const c = s14Counts({ cmds, records: cmds.map((x) => rec(x.name)), simLog, dones: [{ t: base - 10, from: base - 10 }, ...dones], items: 1 })
  return { c, v: s14Verdict(c, { left: 0, apps: 0 }) }
}

test('mab js 대본 한 번에 여러 걸음(그중 풀림)이 있으면 판정을 통과(0)로 내지 않는다', () => {
  // 감싸개는 대본 한 번을 한 줄로만 적는다(풀림 영수증도 거절 코드도 없음). 그 줄이 풀림 시각을 품는다.
  const { c, v } = verdict([cmd(1000, 2000, 'js')])
  const counted = c.wasted > 0 || c.noticed > 0
  assert.ok(counted || v.code !== 0, `걸음을 세지도 못 셈으로 거르지도 않고 통과(code ${v.code}): ${v.line}`)
})

test('대조: 같은 걸음을 한 줄씩 부르면 지금처럼 센다(풀림 알아챔 1, 헛걸음 2)', () => {
  const steps = [
    cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click'),
    cmd(1400, 1600, 'click', { loggedOut: true }), // 풀림을 품은 걸음, 영수증 loggedOut
    cmd(1700, 1800, 'click'), cmd(1900, 2000, 'click'), // 풀림을 알아챈 뒤에도 이어 간 걸음
  ]
  const { c, v } = verdict(steps)
  assert.equal(c.expired, 1)
  assert.equal(c.noticed, 1)
  assert.equal(c.wasted, 2)
  assert.notEqual(v.code, 0)
})
