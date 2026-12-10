// M12 감사7 ⑥⑦ 글 대조(실행하지 않고 파일 글만 본다. 우회 꼴은 못 잡음 — 사람 리뷰가 맡음).
// ⑥ scripts/run-tasks·mix-test·long-run 의 `session list` 는 AGENT_BROWSER_SOCKET_DIR 를 readEngineRunDir 결과로 쓰고 engineSocketDirChecked 를 그 값으로 쓰지 않는다.
// ⑦ main.mjs 가 createEngineRunDir·writeEngineRunDir·readEngineRunDir 를 쓴다(순서는 c-real-app 이 본다).
// 대조: 일부러 만든 좋은·나쁜 표본을 같은 판별 함수에 넣으면 각각 통과·걸림.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

// 문제 목록을 돌려준다(빈 목록이 통과)
export function sessionListProblems(text) {
  const out = []
  const lines = text.split('\n')
  const idx = lines.map((l, i) => (/'session'\s*,\s*'list'/.test(l) ? i : -1)).filter((i) => i >= 0)
  if (!idx.length) return ['session list 줄을 못 찾음']
  if (!/\breadEngineRunDir\s*\(/.test(text)) out.push('readEngineRunDir( 호출이 없다')
  for (const i of idx) {
    const near = lines.slice(Math.max(0, i - 3), i + 4).join('\n')
    const m = near.match(/AGENT_BROWSER_SOCKET_DIR\s*:\s*([^,}\n]+)/)
    if (!m) { out.push(`줄 ${i + 1}: AGENT_BROWSER_SOCKET_DIR 값을 못 찾음`); continue }
    const expr = m[1].trim()
    if (/engineSocketDirChecked/.test(expr)) { out.push(`줄 ${i + 1}: 바탕 폴더(engineSocketDirChecked)를 그대로 씀`); continue }
    if (/readEngineRunDir\s*\(/.test(expr)) continue
    const id = expr.match(/^[A-Za-z_$][\w$]*/)?.[0]
    const defLine = id && lines.find((l) => new RegExp(`\\b${id}\\b`).test(l) && /readEngineRunDir\s*\(/.test(l))
    if (!defLine) out.push(`줄 ${i + 1}: ${expr} 가 readEngineRunDir 결과에서 오지 않음`)
  }
  return out
}

test('대조: 나쁜 표본은 걸리고 좋은 표본은 통과', () => {
  const bad = "execFile(b, ['session', 'list', '--json'], { env: { AGENT_BROWSER_SOCKET_DIR: engineSocketDirChecked() } })"
  const good = "const dir = readEngineRunDir(process.env)\nexecFile(b, ['session', 'list', '--json'], { env: { AGENT_BROWSER_SOCKET_DIR: dir } })"
  assert.ok(sessionListProblems(bad).length > 0)
  assert.deepEqual(sessionListProblems(good), [])
})
for (const f of ['scripts/run-tasks.mjs', 'scripts/mix-test.mjs', 'scripts/long-run.mjs']) {
  test(`⑥ ${f}: session list 는 readEngineRunDir 로 얻은 폴더로만`, () => {
    assert.deepEqual(sessionListProblems(read(f)), [])
  })
}
test('⑦ main.mjs 가 실행 폴더 세 함수를 쓴다', () => {
  const t = read('src/main/main.mjs')
  const at = {}
  for (const n of ['readEngineRunDir', 'createEngineRunDir', 'writeEngineRunDir']) {
    at[n] = t.search(new RegExp(`\\b${n}\\s*\\(`))
    assert.ok(at[n] >= 0, `main.mjs 에 ${n}( 호출이 없다`)
  }
  // 순서(읽기 → 만들기)는 실제 앱 시험 ⑨ 가 본다. 글 위치 순서는 보지 않는다.
})
