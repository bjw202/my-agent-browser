// M12-8 must 1 실제 길 단언: (가) 다른 프로세스(=다른 난수)가 만든 표지는 이 앱이 자르기 지시로 읽지 않는다 (나) 앱이 싼 표지는 실제 관문(createHandler 의 되찾기 목록)에서 자른다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { clipMark, resolveClips } from '../src/main/frames.mjs'

const frames = path.resolve(import.meta.dirname, '../src/main/frames.mjs')
test('다른 프로세스가 만든 표지는 자르기 지시로 읽히지 않고, 이 프로세스가 만든 표지는 잘린다', () => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { clipMark } from ${JSON.stringify(frames)}; process.stdout.write(clipMark('abcdefghij', 3))`], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(resolveClips(r.stdout), r.stdout, '남이 만든 표지가 잘림')
  assert.equal(resolveClips(clipMark('abcdefghij', 3)), 'abc')
})
