// M11-7 must 2 재현 (앱·소켓 없음): 빠진 값·틀린 인자 개수는 usage 꼴 오류여야 한다.
// 지금 실패해야 함: argShapeError 가 `click --timeout --new-tab #b`(--timeout 이 다른 옵션을 값으로 먹음), `get text`(선택자 없음), `dialog accept a b`(초과 인자)에 null 을 준다.
//   mab js 에 줄바꿈이 든 없는 파일 경로를 주면 stderr 가 2줄이 된다(오류는 한 줄이어야 함).
// 지금도 통과해야 함(대조): 올바른 인자는 null, 줄바꿈 없는 없는 파일 경로는 stderr 한 줄.
import assert from 'node:assert/strict'
import test from 'node:test'
import { argShapeError } from '../../../src/main/commands.mjs'
import { main } from '../../../src/cli/mab.mjs'

const usage = (r, cmd) => typeof r === 'string' && /쓰는 법/.test(r) && r.includes(cmd)

test('대조: 올바른 인자는 null', () => {
  for (const v of [['click', '#b'], ['click', '#b', '--timeout', '1000'], ['click', '--new-tab', '#b'], ['get', 'text', '#x'], ['get', 'title'], ['dialog', 'accept'], ['dialog', 'accept', '글'], ['dialog', 'dismiss'], ['dialog', 'status']])
    assert.equal(argShapeError('t1', v), null, v.join(' '))
})
test('click --timeout --new-tab #b: --timeout 에 값이 없으니 usage 오류여야 한다', () => {
  const r = argShapeError('t1', ['click', '--timeout', '--new-tab', '#b'])
  console.log(`  [사실] ${JSON.stringify(r)}`)
  assert.ok(usage(r, 'click'), String(r))
})
test('get text (선택자 없음): usage 오류여야 한다', () => {
  const r = argShapeError('t1', ['get', 'text'])
  console.log(`  [사실] ${JSON.stringify(r)}`)
  assert.ok(usage(r, 'get'), String(r))
})
test('dialog accept a b (초과 인자): usage 오류여야 한다', () => {
  const r = argShapeError('t1', ['dialog', 'accept', 'a', 'b'])
  console.log(`  [사실] ${JSON.stringify(r)}`)
  assert.ok(usage(r, 'dialog'), String(r))
})

async function jsErr(argv) {
  let out = '', err = ''
  const code = await main(argv, { out: { write: (s) => (out += s) }, err: { write: (s) => (err += s) } })
  return { code, err, out }
}
test('대조: 줄바꿈 없는 없는 파일 경로의 mab js 오류는 stderr 한 줄', async () => {
  const { code, err } = await jsErr(['js', '/tmp/m117-없는-파일-경로'])
  assert.equal(code, 2)
  assert.equal(err.replace(/\n$/, '').split('\n').length, 1, err)
})
test('줄바꿈이 든 없는 파일 경로의 mab js 오류도 stderr 한 줄이어야 한다', async () => {
  const { code, err } = await jsErr(['js', '/tmp/m117-없는\n둘째-줄-경로'])
  const lines = err.replace(/\n$/, '').split('\n').length
  console.log(`  [사실] 종료 코드 ${code} · stderr ${lines}줄`)
  assert.equal(code, 2, '시험 쪽 문제: 쓰는 법·읽기 실패 종료 코드 2')
  assert.equal(lines, 1, err)
})
