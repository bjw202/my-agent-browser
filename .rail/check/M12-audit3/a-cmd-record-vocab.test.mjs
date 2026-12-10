// M12 재감사 must 4 (a-cmd-record-vocab): mab 명령 기록(MAB_CMD_RECORD)의 name·code 에 검증하지 않은 글이 그대로 들어간다.
// 기록은 비밀 통로가 되면 안 되므로 name·code 는 고정 낱말만이어야 한다.
// 지금 실패해야 함: ① 지원하지 않는 첫 낱말(`mab zq<hex>`)이 name 에 / ② `--zq<hex>=<값>`·`--tab t1 zq<hex>` 도 같음 / ③ 스크립트가 던진 오류의 code 글이 기록 code 에 들어감.
// 지금도 통과해야 함(대조): `mab js -e '1'`→js, `mab skill`→skill, `mab --tab t1 click @e1`(앱 없음)→click·app_down, `mab --help`→help (이름이 맞는 명령은 원래 이름이 남는다).
// 앱을 띄우지 않는다: 새 임시 MAB_HOME(소켓 없음)·임시 기록 파일로 bin/mab.mjs 를 자식으로 부른다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-a3a-'))
process.on('exit', () => { try { fs.rmSync(base, { recursive: true, force: true }) } catch {} })
const hex = () => randomBytes(6).toString('hex') // 12자, 매번 새로

// 부를 때마다 새 임시 MAB_HOME·새 기록 파일
function run(args) {
  const home = fs.mkdtempSync(path.join(base, 'h-'))
  const rec = path.join(base, `rec-${hex()}.jsonl`)
  const r = spawnSync(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], {
    encoding: 'utf8', timeout: 30_000,
    env: { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_CMD_RECORD: rec },
  })
  const raw = fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : ''
  const lines = raw.split('\n').filter(Boolean)
  return { exit: r.status, raw, lines, rec: lines.length ? JSON.parse(lines[0]) : null }
}
const NAME = /^[a-z][a-z0-9_-]{0,31}$/
const CODE = /^[a-z][a-z0-9_]{0,31}$/

function expectClean(r, secrets) {
  assert.equal(r.lines.length, 1, `기록 줄 수: ${JSON.stringify(r.raw)}`)
  for (const s of secrets) assert.ok(!r.raw.includes(s), `기록에 입력 글이 들어감: ${r.raw}`)
  assert.match(r.rec.name, NAME, `name 꼴: ${r.raw}`)
}

test('mab <무작위 낱말>: 기록 어디에도 그 낱말이 없고 name 은 고정 꼴', () => {
  const h = hex(); const word = `zq${h}`
  const r = run([word])
  expectClean(r, [word, h])
})
test('mab --<무작위 낱말>=<무작위 낱말2>: 기록에 두 글 모두 없다', () => {
  const h1 = hex(); const h2 = hex()
  const r = run([`--zq${h1}=zq${h2}`])
  expectClean(r, [h1, h2])
})
test('mab --tab t1 <무작위 낱말>: 기록에 그 낱말이 없다', () => {
  const h = hex()
  const r = run(['--tab', 't1', `zq${h}`])
  expectClean(r, [h])
})
test('mab js 스크립트가 던진 오류의 code 글이 기록 code 에 없다(name 은 js)', () => {
  const h = hex(); const word = `zq${h}`
  const r = run(['js', '-e', `throw Object.assign(new Error("x"), { code: ${JSON.stringify(word)} })`])
  expectClean(r, [word, h])
  assert.equal(r.rec.name, 'js')
  assert.ok(r.rec.code === null || CODE.test(r.rec.code), `code 꼴: ${r.raw}`)
})

// ── 대조: 지금도 통과 ──
test('대조: mab js -e 1 → name js', () => {
  const r = run(['js', '-e', '1']); assert.equal(r.lines.length, 1); assert.equal(r.rec.name, 'js')
})
test('대조: mab skill → name skill', () => {
  const r = run(['skill']); assert.equal(r.lines.length, 1); assert.equal(r.rec.name, 'skill')
})
test('대조: mab --tab t1 click @e1 (앱 없음) → name click·code app_down', () => {
  const r = run(['--tab', 't1', 'click', '@e1'])
  assert.equal(r.lines.length, 1); assert.equal(r.rec.name, 'click'); assert.equal(r.rec.code, 'app_down')
})
test('대조: mab --help → name help', () => {
  const r = run(['--help']); assert.equal(r.lines.length, 1); assert.equal(r.rec.name, 'help')
})
