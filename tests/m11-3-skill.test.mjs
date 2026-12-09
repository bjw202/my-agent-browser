// M11-3: mab skill 에 pick 한 줄(꼴과 파일 없을 때 code)이 있고 8KB 를 넘지 않는다. tests/skill.test.mjs 는 그대로.
import assert from 'node:assert/strict'
import test from 'node:test'
import { SKILL } from '../src/cli/skill.mjs'

test('skill: pick 꼴·no_file 이 한 줄에 있고 8192바이트 이하', () => {
  const line = SKILL.split('\n').find((l) => l.includes('pick'))
  assert.ok(line, 'pick 줄')
  assert.match(line, /pick "<단추>" a\.txt/)
  assert.match(line, /no_file/)
  assert.ok(Buffer.byteLength(SKILL) <= 8192 - 1, `${Buffer.byteLength(SKILL)}바이트`) // 출력은 끝 줄바꿈 하나가 더 붙는다
})
