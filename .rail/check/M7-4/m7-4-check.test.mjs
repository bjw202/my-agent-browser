// M7-4 확인: 수치를 실제보다 좋게 만드는 길이 남았는지(앱 없이 보는 것만)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { runAll } from '../../../scripts/tasks.mjs'

test('고른 과제가 하나도 없으면(오타 --only) 성공 0/0 이 아니라 실패여야 한다', async () => {
  const r = await runAll({}, { runs: 1, shotDir: '/tmp', only: ['T99'], log: () => {} })
  // run-tasks 의 종료 코드는 ok===total && skipped===0 이라 0/0 이면 0(성공). total 이 0 이면 안 된다.
  assert.notEqual(r.total, 0, `total=${r.total}: 아무것도 안 돌았는데 run-tasks 는 종료 코드 0 을 낸다`)
})

test('long-run 의 도우미 우회 셈이 어디선가 올라가야 한다(지금은 늘 0 으로 못박힘)', () => {
  const src = fs.readFileSync(new URL('../../../scripts/long-run.mjs', import.meta.url), 'utf8')
  assert.match(src, /helperBypass\s*(\+\+|\+=)|\+\+\s*helperBypass/, 'helperBypass 는 선언만 있고 한 번도 안 올라감')
})
