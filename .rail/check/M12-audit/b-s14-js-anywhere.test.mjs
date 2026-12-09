// M12 감사 must 7 — 시험 1 은 지금 실패해야 함, 대조(시험 2)는 지금도 통과.
// 문제: 지금은 풀림 시간대에 걸친 js 줄만 "셈 못 함"이다. 풀림이 없어도 js 안의 걸음(거절 반복·로그인 입력 거절·추가 읽기)은 감싸개에 안 보여 셀 수 없는데 판정은 통과(종료 0)한다.
// 기대: 성공한 js 줄이 하나라도 있으면(어느 시간대든) 안 걸음을 모르므로 판정이 통과(0)가 아니다.
// 방식: 내보낸 순수 함수 s14Counts·s14Verdict 에 감싸개 기록 꼴을 직접 준다.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))
const base = 1_000_000
const cmd = (t0, t1, name, extra = {}) => ({ t0: base + t0, t1: base + t1, name, sub: '', key: null, skip: false, exit: 0, code: null, loggedOut: false, dialog: false, ...extra })
const simLog = [{ kind: 'work-done', ok: true, item: 1, t: base + 100 }] // 풀림 없음
const dones = [{ t: base - 10, from: base - 10 }] // 첫 사람 차례 완료 1회(처음 로그인)
const verdict = (cmds) => { const c = s14Counts({ cmds, simLog, dones, items: 1 }); return { c, v: s14Verdict(c, { left: 0, apps: 0 }) } }

test('풀림이 없어도 성공한 mab js 줄이 있으면 안 걸음을 모르니 판정은 통과(0)가 아니다', () => {
  const { c, v } = verdict([cmd(1000, 2000, 'js')])
  assert.notEqual(v.code, 0, `js 안 걸음을 모르는데 통과(uncounted ${c.uncounted}): ${v.line}`)
})

test('대조: js 줄이 없으면(한 줄 명령만) 지금처럼 통과한다', () => {
  const { v } = verdict([cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click')])
  assert.equal(v.code, 0, v.line)
})
