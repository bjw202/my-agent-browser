// M12 감사5 C (must 5): `mab js` 꺼진 옵션(--keep·--stop·--list) 검사의 빈틈 둘. 고치지 않는 재현 시험.
//
// 재현하는 것: (1) 검사가 `-e` 바로 뒤 칸을 늘 코드 글로 두고 건너뛰어 `js <파일> -e --list` 처럼 -e 뒤에 옵션이 오는 꼴이 안 걸리고(파일이 실행됨),
//   (2) 공통 꼬리 처리(`--tab`·`--session`)가 먼저 옵션을 먹어 `js -e 1 --tab --keep`, `js -e 1 --session --stop` 의 --keep·--stop 이 값으로 사라지고,
//   (3) `--tab t1 js -e 1 --list`, `js --timeout-ms 100 <파일> -e --stop=x` 도 같은 틈이다.
// 지금 실패해야 하는 것: OFF 꼴 여섯 개 전부(또는 일부; 실행 결과로 판정). 모두 종료 2·표준 오류 한 줄 [feature_off]·표준 출력 빈 글·표지 없음이어야 한다.
// 대조(지금도 통과): `js -e 'return "--list"'` → 0·`--list`, `js -e '1'` → 0, `js <파일>` → 표지 생김, `js --timeout-ms=100 -e 1` → 0.
// 임시 MAB_HOME(앱 꺼짐). 표지 파일은 실행되는 임시 .js 가 남긴다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const MAB = path.join(root, 'bin/mab.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a5-c-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })
const home = path.join(tmp, 'home'); fs.mkdirSync(home)
const mark = path.join(tmp, 'mark')
const file = path.join(tmp, 'script.js')
fs.writeFileSync(file, `const fs = await import('node:fs'); fs.writeFileSync(${JSON.stringify(mark)}, 'x'); return 'ran'\n`)

function mab(args) {
  fs.rmSync(mark, { force: true })
  const r = spawnSync(process.execPath, [MAB, ...args], { encoding: 'utf8', timeout: 20000, env: { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1' } })
  return { r, ran: fs.existsSync(mark) }
}

const OFF = [
  ['js', file, '-e', '--list'],
  ['js', file, '-e', '--keep', 'x'],
  ['js', '-e', '1', '--tab', '--keep'],
  ['js', '-e', '1', '--session', '--stop'],
  ['--tab', 't1', 'js', '-e', '1', '--list'],
  ['js', '--timeout-ms', '100', file, '-e', '--stop=x']
]
for (const form of OFF) {
  test(`C ${form.map((a) => (a === file ? '<파일>' : a)).join(' ')} → feature_off`, () => {
    const { r, ran } = mab(form)
    assert.equal(r.status, 2, `종료 2 여야 함(실제 ${r.status}) stderr=${r.stderr.slice(0, 200)}`)
    const lines = r.stderr.split('\n').filter((l) => l.trim())
    assert.equal(lines.length, 1, JSON.stringify(r.stderr).slice(0, 300))
    assert.match(lines[0], /\[feature_off\]/)
    assert.equal(r.stdout, '')
    assert.equal(ran, false, '스크립트가 실행됨')
  })
}

test('C 대조: js -e \'return "--list"\' → 0, 출력 --list', () => {
  const { r } = mab(['js', '-e', 'return "--list"'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), '--list')
})
test('C 대조: js -e 1 → 0', () => { assert.equal(mab(['js', '-e', '1']).r.status, 0) })
test('C 대조: js <파일> → 표지 생김', () => {
  const { r, ran } = mab(['js', file]); assert.equal(r.status, 0, r.stderr); assert.equal(ran, true)
})
test('C 대조: js --timeout-ms=100 -e 1 → 0', () => { assert.equal(mab(['js', '--timeout-ms=100', '-e', '1']).r.status, 0) })
