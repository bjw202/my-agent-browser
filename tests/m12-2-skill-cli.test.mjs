// M12-2: mab skill 에 되찾기·한도 줄이 있고 8192바이트 안, mab space reclaim 인자 나누기.
import assert from 'node:assert/strict'
import test from 'node:test'
import { parseArgs } from '../src/cli/mab.mjs'
import { SKILL } from '../src/cli/skill.mjs'

test('skill: 되찾기·한도 낱말과 바이트(뒤 step 몫으로 400바이트쯤 비움)', () => {
  for (const w of ['space reclaim', '--into', 'tab_limit']) assert.ok(SKILL.includes(w), w)
  assert.ok(Buffer.byteLength(SKILL) + 1 <= 8192 - 300, `${Buffer.byteLength(SKILL) + 1}바이트`)
})

test('mab space reclaim: 목록·받기·빠진 인자', () => {
  assert.deepEqual(parseArgs(['space', 'reclaim'], {}).req, { op: 'space-reclaim', ids: [], into: undefined })
  assert.deepEqual(parseArgs(['space', 'reclaim', 's1', 't5', '--into', 's2'], {}).req, { op: 'space-reclaim', ids: ['s1', 't5'], into: 's2' })
  assert.match(parseArgs(['space', 'reclaim', 's1'], {}).error, /--into/)
})
