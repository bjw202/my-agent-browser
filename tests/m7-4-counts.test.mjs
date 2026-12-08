// M7-4: 시험 수치가 실제보다 좋게 나오지 않게 하는 셈만(앱·흉내 사이트 서버를 띄우지 않는다).
// 기대값은 정의로 손계산: 건너뜀은 성공이 아니고, 고른 과제 수(total)에는 든다. 데몬 수를 모르면 0 이 아니라 실패. T-05 는 승인한 0.5초(500ms) 넘으면 실패.
import assert from 'node:assert/strict'
import test from 'node:test'
import { judgeCase, noticedInTime } from '../checks/T-05.mjs'
import { finalLine, verdict } from '../scripts/long-run.mjs'
import { countMaskedChars, leftDaemons, runAll, tally, tallyLine } from '../scripts/tasks.mjs'

test('건너뜀은 성공 수에 안 들어가고 고른 과제 수에는 든다', () => {
  const t = tally(['ok', 'skipped', 'fail', 'ok', 'skipped'])
  assert.deepEqual(t, { ok: 2, total: 5, skipped: 2 })
  assert.equal(tallyLine(t), '성공 2/5, 건너뜀 2')
  assert.equal(tallyLine(tally(['ok', 'ok'])), '성공 2/2, 건너뜀 0')
})

test('runAll: 도우미 없는 실행기에서 T12a 는 건너뜀으로 세어지고 성공이 아님', async () => {
  const closed = []
  const d = { newPage: async () => 't1', run: async () => ({ count: 1 }), closePage: async (p) => closed.push(p) }
  const logs = []
  const r = await runAll(d, { runs: 1, shotDir: '/tmp', only: ['T12a'], log: (l) => logs.push(l) })
  assert.deepEqual(r, { ok: 0, total: 1, skipped: 1 })
  assert.match(logs.join('\n'), /건너뜀/)
  assert.deepEqual(closed, ['t1'])
})

test('데몬 목록을 못 읽으면 null(0 개로 치지 않음), 읽으면 이 실행의 탭 것만', () => {
  assert.equal(leftDaemons('', ['t2']), null)
  assert.equal(leftDaemons('깨진 글', ['t2']), null)
  assert.equal(leftDaemons('{"data":{}}', ['t2']), null)
  assert.deepEqual(leftDaemons('{"data":{"sessions":[]}}', ['t2']), [])
  assert.deepEqual(leftDaemons('{"data":{"sessions":["run-9-t2","run-9-t3"]}}', ['t2']), ['run-9-t2'])
})

const good = { noticed: 4, expired: 4, wasted: 0, secret: 0 }
test('긴 시험 판정: 데몬 조회 실패면 실패 줄과 종료 코드 1', () => {
  const v = verdict({ finished: true, counts: good, bypass: 0, left: null })
  assert.equal(v.code, 1)
  assert.match(v.line, /^실패: 남은 데몬 수를 읽지 못함/)
})

test('긴 시험 판정: 모두 맞으면 0 이고 마지막 줄 끝에 도우미 우회 0, 우회가 있으면 1, 옛 finalLine 은 그대로', () => {
  const v = verdict({ finished: true, counts: good, bypass: 0, left: [] })
  assert.deepEqual(v, { line: '끝 1/1, 풀림 알아챔 4/4, 헛걸음 0, AI 로그인 시도 0, 도우미 우회 0', code: 0 })
  assert.equal(verdict({ finished: true, counts: good, bypass: 1, left: [] }).code, 1)
  assert.equal(verdict({ finished: true, counts: good, bypass: 0, left: ['x-t2'] }).code, 1)
  assert.equal(verdict({ finished: true, counts: good, bypass: 0, left: [], missing: ['frame'] }).code, 1)
  assert.equal(finalLine({ finished: true, ...good }), '끝 1/1, 풀림 알아챔 4/4, 헛걸음 0, AI 로그인 시도 0')
})

test('T-05 판정: 알아챔이 0.5초(500ms)를 넘으면 실패, 500ms 까지는 통과', () => {
  assert.equal(noticedInTime(500), true)
  assert.equal(noticedInTime(501), false)
  assert.equal(noticedInTime(Number.NaN), false)
  const base = { expect: 'newPasswordField', reason: 'newPasswordField', reached: true }
  assert.equal(judgeCase({ ...base, noticedMs: 300 }), true)
  assert.equal(judgeCase({ ...base, noticedMs: 650 }), false)
  assert.equal(judgeCase({ ...base, reason: null, noticedMs: 100 }), false)
  assert.equal(judgeCase({ ...base, reached: false, noticedMs: 100 }), false)
  // 오알림 쪽(표시가 없어야 하는 꼴)은 시간과 상관없이 표시가 없으면 통과
  assert.equal(judgeCase({ expect: null, reason: null, reached: true, noticedMs: 900 }), true)
  assert.equal(judgeCase({ expect: null, reason: 'newPasswordField', reached: true, noticedMs: 100 }), false)
})

test('비밀번호 칸 글자 수: 가려 보인 글자 개수만 센다', () => {
  assert.equal(countMaskedChars('- textbox "비밀번호" [ref=e4]: ••••••••'), 8)
  assert.equal(countMaskedChars('- textbox "비밀번호" [ref=e4]'), 0)
})
