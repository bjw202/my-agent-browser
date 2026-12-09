// M11-7 must 6 재현 (가짜 탭·가짜 엔진): `select --index` 는 조회 중 탭이 엄격(로그인한 탭)으로 바뀌면 엔진에 가지 않아야 한다(strict_tab).
// 지금 실패해야 함: 조회(selectOptionsOf)가 유효 항목을 돌려주며 strictOf 를 false→true 로 바꾸면, --index 가 일반 select <값> 으로 바뀐 뒤 허용 등급을 다시 계산해 엔진에 도달한다(엔진 select 1회).
// 지금도 통과해야 함(대조): 엄격 전환이 없으면 성공하고 엔진 select 는 1회.
import assert from 'node:assert/strict'
import test from 'node:test'
import { engineOf, makeFake } from './m11-7-fake.mjs'

const OPTS = [{ i: 0, value: 'a', text: 'One', disabled: false }, { i: 1, value: 'b', text: 'Two', disabled: false }, { i: 2, value: 'c', text: 'Three', disabled: false }]
function fake(flip) {
  const st = { strict: false, reads: 0 }
  const f = makeFake({
    strictOf: () => st.strict,
    selectOptionsOf: async () => {
      st.reads++
      if (flip && st.reads === 1) st.strict = true // 조회 중 탭이 로그인한 탭이 됨(조회 값은 정상)
      return { n: 1, total: 3, selectedIndex: 1, items: OPTS, at: { i: 1, value: 'b', text: 'Two', disabled: false, dup: 1 } }
    },
  })
  return { ...f, st }
}
test('대조: 엄격 전환이 없으면 select --index 는 성공하고 엔진 select 는 1회', async () => {
  const { run, log } = fake(false)
  const r = await run(['select', '#d', '--index', '1'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(engineOf(log, 'select').length, 1)
})
test('조회 중 strictOf 가 false→true 로 바뀌면 select --index 는 strict_tab 이고 엔진 select 는 0회', async () => {
  const { run, log, st } = fake(true)
  const r = await run(['select', '#d', '--index', '1'])
  console.log(`  [사실] 조회 ${st.reads}번 · strict=${st.strict} · ok=${r.ok} code=${r.code} · 엔진 select ${engineOf(log, 'select').length}회`)
  assert.equal(st.strict, true, '시험 쪽 문제: 조회 중 엄격으로 바뀌어야 함')
  assert.equal(r.ok, false, JSON.stringify(r).slice(0, 160))
  assert.equal(r.code, 'strict_tab')
  assert.equal(engineOf(log, 'select').length, 0)
})
