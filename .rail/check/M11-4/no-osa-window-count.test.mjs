// 시험은 운영체제 보조 접근(System Events 의 창 세기)에 기대지 않는다: 권한 상태에 따라 갈리고 허락 창을 띄울 수 있다(큰 약속 ③). 지금은 실패해야 한다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
const dir = path.resolve(import.meta.dirname, '../../../tests')
test('tests/ 의 어떤 시험도 count windows of every process 를 부르지 않는다', () => {
  const bad = fs.readdirSync(dir).filter((f) => /\.(mjs|cjs|js)$/.test(f) && /count windows of every process/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
  assert.deepEqual(bad, [])
})
