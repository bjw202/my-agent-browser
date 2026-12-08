// M0-3 확인이 찾은 재현 시험(.rail/check/M0-3/leak-on-failure.test.mjs)을 옮김.
// 과제가 중간에 실패해도 그 과제가 연 탭을 닫아야 한다(남은 데몬 0 기준).
import test from 'node:test'
import assert from 'node:assert/strict'
import { runAll } from '../scripts/tasks.mjs'

test('실패한 과제가 연 탭도 닫는다', async () => {
  const opened = new Set()
  const closed = new Set()
  let n = 0
  const d = {
    newPage: async () => { const id = `t${++n}`; opened.add(id); return id },
    run: async () => { throw new Error('boom') }, // 모든 명령 실패
    closePage: async (id) => { closed.add(id) }
  }
  const { ok } = await runAll(d, { runs: 1, shotDir: '/tmp', log: () => {} })
  assert.equal(ok, 0)
  assert.deepEqual([...opened].filter((x) => !closed.has(x)), [], '닫히지 않고 남은 탭')
})
