// M12-4: mab js 상주 실행 인자 나누기와 안내 낱말(앱 없이).
import assert from 'node:assert/strict'
import test from 'node:test'
import { HELP, parseArgs } from '../src/cli/mab.mjs'
import { SKILL } from '../src/cli/skill.mjs'

test('--keep/--stop/--list 나누기, 옛 mab js 꼴은 그대로', () => {
  assert.deepEqual(parseArgs(['js', '--keep', 'a', '--space', 's2', '--timeout-ms', '500', '-e', 'n + 1'], {}).resident, { script: null, keep: 'a', space: 's2', timeoutMs: 500 })
  assert.deepEqual(parseArgs(['js', '--keep', 'a', '-e', 'n + 1'], {}).scriptArgs, ['-e', 'n + 1'])
  assert.equal(parseArgs(['js', '--stop', 'a'], {}).resident.stop, 'a')
  assert.equal(parseArgs(['js', '--list'], {}).resident.list, true)
  for (const bad of [['js', '--keep'], ['js', '--keep', 'a', '--stop', 'b'], ['js', '--stop', 'a', '-e', '1'], ['js', '--keep', 'a', '--space'], ['js', '--list', '--space', 's1']]) assert.match(parseArgs(bad, {}).error, /쓰는 법: mab js --keep/, bad.join(' '))
  assert.deepEqual(parseArgs(['js', '-e', 'return "--keep"'], {}).script, ['-e', 'return "--keep"'])
  assert.deepEqual(parseArgs(['js', '--timeout-ms', '9', '-e', '1'], {}), { script: ['-e', '1'], session: null, timeoutMs: 9 })
})

test('안내: mab skill 과 도움말에 상주 실행 낱말, 8192바이트 이하', () => {
  for (const w of ['--keep', '--stop', '--list', '로그인한 탭 안 됨']) assert.ok(SKILL.includes(w), w)
  assert.ok(HELP.includes('--keep'))
  assert.ok(Buffer.byteLength(SKILL) + 1 <= 8192, `${Buffer.byteLength(SKILL) + 1}바이트`)
})
