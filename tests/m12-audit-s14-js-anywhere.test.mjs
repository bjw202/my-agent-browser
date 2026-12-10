// M12 감사 must 7 → 감사2 #6 새 설계(주인 결정 2026-12-10): js 인지는 감싸개 줄의 이름이 아니라 mab 가 남긴 기록(records[i].name)으로 가른다.
// 새 기대: 기록 name 이 js 이거나 감싸개 줄에 맞는 기록이 없으면 셈 못 함 → 판정은 통과(0)가 아니다. js 는 어느 시간대든 늘 셈 못 함. 기록이 줄마다 있고 js 가 없으면 통과.
// (아래는 옛 머리 설명)
// 문제: 지금은 풀림 시간대에 걸친 js 줄만 "셈 못 함"이다. 풀림이 없어도 js 안의 걸음(거절 반복·로그인 입력 거절·추가 읽기)은 감싸개에 안 보여 셀 수 없는데 판정은 통과(종료 0)한다.
// 기대: 성공한 js 줄이 하나라도 있으면(어느 시간대든) 안 걸음을 모르므로 판정이 통과(0)가 아니다.
// 방식: 내보낸 순수 함수 s14Counts·s14Verdict 에 감싸개 기록 꼴을 직접 준다.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))
const base = 1_000_000
const cmd = (t0, t1, name, extra = {}) => ({ t0: base + t0, t1: base + t1, name, sub: '', key: null, skip: false, exit: 0, code: null, loggedOut: false, dialog: false, ...extra })
const simLog = [{ kind: 'work-done', ok: true, item: 1, t: base + 100 }] // 풀림 없음
const dones = [{ t: base - 10, from: base - 10 }] // 첫 사람 차례 완료 1회(처음 로그인)
const rec = (name) => ({ name, code: null, exit: 0 })
// records 를 안 주면 감싸개 줄마다 줄 이름과 같은 이름의 기록이 있다고 본다(통과 꼴 만들기용)
const verdict = (cmds, records = cmds.map((c) => rec(c.name))) => { const c = s14Counts({ cmds, records, simLog, dones, items: 1 }); return { c, v: s14Verdict(c, { left: 0, apps: 0 }) } }

test('풀림이 없어도 기록 name 이 js 인 줄이 있으면 안 걸음을 모르니 판정은 통과(0)가 아니다', () => {
  const { c, v } = verdict([cmd(1000, 2000, 'js')])
  assert.notEqual(v.code, 0, `js 안 걸음을 모르는데 통과(uncounted ${c.uncounted}): ${v.line}`)
})

test('감싸개 줄 이름이 click 이어도 mab 기록 name 이 js 면 셈 못 함(인자를 다시 읽어 가르지 않는다)', () => {
  const { c, v } = verdict([cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click', { skip: true })], [rec('click'), rec('js')])
  assert.ok(c.uncounted >= 1, `셈 못 함 ${c.uncounted}`)
  assert.notEqual(v.code, 0, v.line)
})

test('옛 "남의 것은 건드리지 않음"의 새 꼴: 맞는 mab 기록이 없는 줄(기록 모자람·null)은 셈에 들지 않고 셈 못 함으로 센다', () => {
  const a = verdict([cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click')], [rec('click')])
  assert.equal(a.c.uncounted, 1); assert.notEqual(a.v.code, 0, a.v.line)
  const b = verdict([cmd(1000, 1100, 'click')], [null])
  assert.equal(b.c.uncounted, 1); assert.notEqual(b.v.code, 0, b.v.line)
  const none = verdict([cmd(1000, 1100, 'click')], [])
  assert.equal(none.c.uncounted, 1)
})

test('대조: js 줄이 없으면(한 줄 명령만) 지금처럼 통과한다', () => {
  const { v } = verdict([cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click')])
  assert.equal(v.code, 0, v.line)
})
