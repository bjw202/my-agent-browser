// 완료 기준: tests/skill.test.mjs 가 "예시 명령이 parseArgs 를 통과" 를 확인해야 한다. 지금은 확인하지 않아 실패한다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
test('tests/skill.test.mjs 가 parseArgs 로 예시를 검사한다', () => {
  const t = fs.readFileSync(new URL('../../../tests/skill.test.mjs', import.meta.url), 'utf8')
  assert.match(t, /parseArgs/)
})
