// M7-4-fix: 고른 과제 0개는 실패, 도우미 우회 셈이 마지막 줄·판정에 나온다. (재현 시험 복사 + 셈 시험)
import assert from 'node:assert/strict'
import test from 'node:test'
import { finalLineFull, makeBypassCounter, verdict } from '../scripts/long-run.mjs'
import { runAll } from '../scripts/tasks.mjs'

test('모르는 과제 이름(--only 오타)은 실패 한 건으로 세고 까닭 줄에 그 이름이 나온다', async () => {
  const logs = []
  const r = await runAll({}, { runs: 1, shotDir: '/tmp', only: ['T99'], log: (l) => logs.push(l) })
  assert.deepEqual(r, { ok: 0, total: 1, skipped: 0 })
  assert.match(logs.join('\n'), /T99/)
})

test('도우미 우회를 부르면 셈이 올라가 마지막 줄과 판정(종료 코드 1)에 나온다', () => {
  const b = makeBypassCounter()
  assert.equal(b.count, 0)
  b.note('손 만료')
  b.note('쿠키 직접 지우기')
  assert.equal(b.count, 2)
  const counts = { expired: 2, noticed: 2, wasted: 0, secret: 0 }
  assert.match(finalLineFull({ finished: true, ...counts }, b.count), /도우미 우회 2$/)
  const v = verdict({ finished: true, counts, bypass: b.count, left: [] })
  assert.equal(v.code, 1)
  assert.equal(verdict({ finished: true, counts, bypass: 0, left: [] }).code, 0)
})
