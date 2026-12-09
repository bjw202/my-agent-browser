// M10-2 확인: 마일스톤 자동 확인 명령 `compare.mjs --only T14-T16` 이 과제를 하나도 안 고르고 빈 성공(종료 0)으로 끝난다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
test('compare --only T14-T16 은 T14,T15,T16 세 과제를 골라야 한다(빈 0/0 성공 금지)', () => {
  const out = execFileSync(process.execPath, ['scripts/compare.mjs', '--only', 'T14-T16', '--tools', 'mab'], { encoding: 'utf8' })
  assert.match(out, /\| T14 \|/)
  assert.match(out, /\| T16 \|/)
})
