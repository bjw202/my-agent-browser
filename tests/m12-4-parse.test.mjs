// M12-4 → 감사2 고침 a: 상주 실행(`mab js --keep·--stop·--list`)은 이번 판에서 꺼 둔다(주인 결정 2026-12-10). 앱 없이 인자 나누기만 본다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { HELP, parseArgs } from '../src/cli/mab.mjs'
import { SKILL } from '../src/cli/skill.mjs'

test('--keep/--stop/--list 는 앱에 닿기 전 feature_off 로 거절, 평범한 mab js 꼴은 그대로', () => {
  for (const bad of [['js', '--keep', 'a', '--space', 's2', '--timeout-ms', '500', '-e', 'n + 1'], ['js', '--keep', 'a', '-e', 'n + 1'], ['js', '--stop', 'a'], ['js', '--list'], ['js', '--keep'], ['js', '--keep', 'a', '--stop', 'b']]) {
    const p = parseArgs(bad, {})
    assert.equal(p.code, 'feature_off', bad.join(' '))
    assert.match(p.error, /mab js -e/, bad.join(' '))
    assert.equal(p.resident, undefined)
    assert.equal(p.script, undefined)
  }
  assert.deepEqual(parseArgs(['js', '-e', 'return "--keep"'], {}).script, ['-e', 'return "--keep"'])
  assert.deepEqual(parseArgs(['js', '--timeout-ms', '9', '-e', '1'], {}), { script: ['-e', '1'], session: null, timeoutMs: 9 })
})

test('안내: mab skill 과 도움말에 상주 실행 안내가 없고, 8192바이트 이하', () => {
  for (const w of ['js --keep', 'js --stop', 'js --list', '상주']) {
    assert.ok(!SKILL.includes(w), w)
    assert.ok(!HELP.includes(w), w)
  }
  assert.ok(Buffer.byteLength(SKILL) + 1 <= 8192, `${Buffer.byteLength(SKILL) + 1}바이트`)
})
