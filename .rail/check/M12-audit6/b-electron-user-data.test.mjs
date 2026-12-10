// M12 감사6 must 2 재현: `electronUserDataDir(env, home)` — 기본 앱 자리면 null(Electron 기본 자리 → 같은 "한 번에 하나" 잠금), 아니면 <앱 자리>/electron.
// 지금 실패해야 하는 것(함수가 아직 없음): B①·B②·B③ 전부(함수가 없으면 시험이 실패 — 건너뜀 아님).
// 대조: 이 파일의 "대조" 시험 — isDefaultAppHome 은 같은 입력 4가지에서 지금도 true(통과).
// HOME 환경 변수는 바꾸지 않는다: 가짜 홈 폴더는 함수 인자로만 넘긴다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import * as paths from '../../../src/main/paths.mjs'

const root = path.resolve(import.meta.dirname, '../../..')
const made = []
const mkHome = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'a6-h-')); made.push(d); return d }
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })
const fn = () => { assert.equal(typeof paths.electronUserDataDir, 'function', 'paths.electronUserDataDir 가 없다'); return paths.electronUserDataDir }

function fakeHome() {
  const home = mkHome()
  const def = path.join(home, 'Library', 'Application Support', 'my-agent-browser')
  fs.mkdirSync(def, { recursive: true })
  const link = path.join(home, 'link-to-def'); fs.symlinkSync(def, link)
  return { home, def, link }
}

test('대조: 기본 앱 자리 4가지 표기는 isDefaultAppHome 이 true', () => {
  const { home, def, link } = fakeHome()
  for (const env of [{}, { MAB_HOME: def }, { MAB_HOME: def + '/' }, { MAB_HOME: link }]) assert.equal(paths.isDefaultAppHome(env, home), true)
})

test('B① 기본 앱 자리(생략·명시·끝 빗금·링크)는 모두 null', () => {
  const { home, def, link } = fakeHome(); const f = fn()
  assert.equal(f({}, home), null)
  assert.equal(f({ MAB_HOME: def }, home), null)
  assert.equal(f({ MAB_HOME: def + '/' }, home), null)
  assert.equal(f({ MAB_HOME: link }, home), null)
})

test('B② 임시 MAB_HOME 이면 <그 자리>/electron', () => {
  const { home } = fakeHome(); const other = mkHome(); const f = fn()
  assert.equal(f({ MAB_HOME: other }, home), path.join(other, 'electron'))
})

test('B③ main.mjs 는 electronUserDataDir 를 쓰고 MAB_HOME 만 보고 userData 를 바꾸는 꼴이 없다(정적)', () => {
  const text = fs.readFileSync(path.join(root, 'src/main/main.mjs'), 'utf8')
  assert.match(text, /electronUserDataDir/)
  assert.doesNotMatch(text, /process\.env\.MAB_HOME\?\.trim\(\)\)\s*app\.setPath/)
})
