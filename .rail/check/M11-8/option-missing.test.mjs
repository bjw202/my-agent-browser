// M11-8 재현 (4): 옵션 값이 빠지면 빠진 것을 짚는다(앱·소켓 없음, argShapeError 만).
//  지금 실패해야 함: `click "#b" --timeout --new-tab` 의 오류 글에 `--timeout` 과 "값이 없" 이 있어야 한다(지금은 선택자가 빠졌다고만 함).
//  지금도 통과해야 함(대조): `click` 단독은 선택자 빠짐으로 거절, 올바른 `click "#b" --timeout 1000` 은 null.
import assert from 'node:assert/strict'
import test from 'node:test'
import { argShapeError } from '../../../src/main/commands.mjs'

test('대조: click 단독은 선택자가 빠졌다고 거절, 올바른 인자는 null', () => {
  const r = argShapeError('t1', ['click'])
  console.log(`  [사실] click 단독: ${JSON.stringify(r)}`)
  assert.equal(typeof r, 'string')
  assert.match(r, /선택자/)
  assert.equal(argShapeError('t1', ['click', '#b', '--timeout', '1000']), null)
})
test('click "#b" --timeout --new-tab: 오류 글이 --timeout 에 값이 없음을 짚는다', () => {
  const r = argShapeError('t1', ['click', '#b', '--timeout', '--new-tab'])
  console.log(`  [사실] ${JSON.stringify(r)}`)
  assert.equal(typeof r, 'string', '거절되지 않음(null)')
  assert.ok(r.includes('--timeout'), r)
  assert.ok(r.includes('값이 없'), r)
})
test('선택자 앞 꼴 click --timeout --new-tab "#b" 도 --timeout 에 값이 없음을 짚는다', () => {
  const r = argShapeError('t1', ['click', '--timeout', '--new-tab', '#b'])
  console.log(`  [사실] ${JSON.stringify(r)}`)
  assert.equal(typeof r, 'string')
  assert.ok(r.includes('--timeout') && r.includes('값이 없'), r)
})
