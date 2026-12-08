// mab 인자 읽기: 자기 옵션은 명령 앞과 맨 끝 꼬리에서만 읽고, 명령 인자 가운데 글자는 건드리지 않는다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseArgs } from '../src/cli/mab.mjs'

const env = {}
test('--tab 은 명령 앞이나 맨 끝에 둘 수 있다', () => {
  assert.equal(parseArgs(['--tab', 't3', 'get', 'title'], env).req.tab, 't3')
  assert.equal(parseArgs(['get', 'title', '--tab', 't3'], env).req.tab, 't3')
  assert.deepEqual(parseArgs(['get', 'title', '--tab=t4'], env).req.args, ['get', 'title'])
})
test('명령 인자 가운데의 "--tab" 글자는 그대로 엔진에 간다', () => {
  const p = parseArgs(['--tab', 't1', '--session', 'A', 'eval', 'x("--tab")', '--tab', 'y'], env)
  assert.equal(p.req.session, 'A')
  assert.equal(p.req.tab, 'y') // 맨 끝 쌍은 mab 옵션으로 읽는다
  assert.deepEqual(p.req.args, ['eval', 'x("--tab")'])
  const q = parseArgs(['--tab', 't1', 'type', '#q', '--session', 'B', 'tail-text'], env)
  assert.equal(q.req.tab, 't1')
  assert.equal(q.req.session, null)
  assert.deepEqual(q.req.args, ['type', '#q', '--session', 'B', 'tail-text'])
})
test('탭만 주고 명령이 없으면 쓰는 법 오류', () => {
  assert.match(parseArgs(['--tab', 't1'], env).error, /보낼 명령/)
})
