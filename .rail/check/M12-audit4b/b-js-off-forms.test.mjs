// M12 감사4b B: `mab js` 의 꺼진 상주 옵션(--keep·--stop·--list)을 다른 꼴로 써도 feature_off 로 거절한다(감사4 nice, 주인 결정 2026-12-10). 고치지 않는 재현 시험.
//
// 재현하는 것: 지금 mab.mjs 는 `-e` 앞 6칸 안에서 낱말이 정확히 `--keep`·`--stop`·`--list` 일 때만 거절해서, 아래 꼴은 스크립트 인자로 읽혀 (코드로 실행되거나 파일 읽기 실패 등) feature_off 가 아니다.
//   지금 실패해야 하는 꼴: `js --keep=x -e 1`, `js --list=1`, `js --stop=x`, `js -e 1 --keep x`, `js <파일> --stop=x`(파일이 실제로 실행됨).
//   (같은 시험의 나머지 꼴 `js <파일> --keep x`, `js --timeout-ms 100 --keep x -e 1`, `js --timeout-ms=100 --list` 는 지금도 거절되는 대조이고, 고친 뒤에도 거절이어야 한다.)
// 모든 꼴: 종료 코드 2·표준 오류 한 줄 `[feature_off]`·표준 출력 빈 글·표지 파일 없음(스크립트가 실행되지 않음). 탭 지정이 있든(--tab t1) 없든 같다.
// 대조(지금도 통과, 고친 뒤에도): 코드 글 안의 --keep(`js -e 'return "--keep"'`)은 옵션이 아니다 → feature_off 아님, 종료 코드 0, 출력 `--keep`. `js <파일>` → 표지 파일이 생기고 `ran`. 기존 `js --keep x -e 1`·`js --list`·`js --stop x` 는 feature_off.
// 모든 mab 호출은 임시 MAB_HOME(앱 꺼짐)·시험 모드로 부른다. 앱·소켓은 쓰지 않는다. 스크립트 파일은 시험이 임시 폴더에 만든 .js(실행되면 표지 파일을 씀).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const MAB = path.join(root, 'bin/mab.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a4b-b-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })
const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true })
const mark = path.join(tmp, 'mark')
const file = path.join(tmp, 'script.js')
fs.writeFileSync(file, `const fs = await import('node:fs'); fs.writeFileSync(${JSON.stringify(mark)}, 'x'); return 'ran'\n`)

function mab(args, { tab = true } = {}) {
  fs.rmSync(mark, { force: true })
  const argv = [...(tab ? ['--tab', 't1'] : []), ...args]
  const r = spawnSync(process.execPath, [MAB, ...argv], { encoding: 'utf8', timeout: 20000, env: { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1' } })
  return { r, ran: fs.existsSync(mark) }
}

const OFF_FORMS = [
  ['js', '--keep=x', '-e', '1'],
  ['js', '--list=1'],
  ['js', '--stop=x'],
  ['js', '-e', '1', '--keep', 'x'],
  ['js', file, '--keep', 'x'],
  ['js', file, '--stop=x'],
  ['js', '--timeout-ms', '100', '--keep', 'x', '-e', '1'],
  ['js', '--timeout-ms=100', '--list'],
  // 기존 꼴(대조)
  ['js', '--keep', 'x', '-e', '1'],
  ['js', '--list'],
  ['js', '--stop', 'x']
]

for (const tab of [true, false]) {
  for (const form of OFF_FORMS) {
    test(`B 꺼진 옵션 ${form.map((a) => (a === file ? '<파일>' : a)).join(' ')}${tab ? '' : ' (탭 지정 없음)'} → feature_off`, () => {
      const { r, ran } = mab(form, { tab })
      assert.equal(r.status, 2, `종료 코드 2 여야 함(실제 ${r.status}) stderr=${r.stderr.slice(0, 200)} stdout=${r.stdout.slice(0, 100)}`)
      const lines = r.stderr.split('\n').filter((l) => l.trim())
      assert.equal(lines.length, 1, `표준 오류는 한 줄: ${JSON.stringify(r.stderr).slice(0, 300)}`)
      assert.match(lines[0], /\[feature_off\]/)
      assert.equal(r.stdout, '', '표준 출력은 빈 글')
      assert.equal(ran, false, '스크립트 파일이 실행되면 안 됨')
    })
  }
}

test('B 대조: 코드 글 안의 --keep 은 옵션이 아니다(feature_off 아님, 출력 --keep)', () => {
  const { r } = mab(['js', '-e', 'return "--keep"'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), '--keep')
  assert.doesNotMatch(r.stderr, /feature_off/)
})

test('B 대조: 옵션 없는 js <파일> 은 그대로 실행된다(표지 파일이 생김)', () => {
  const { r, ran } = mab(['js', file])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(ran, true)
  assert.equal(r.stdout.trim(), 'ran')
})
