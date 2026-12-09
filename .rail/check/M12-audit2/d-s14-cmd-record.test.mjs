// M12 감사2 #6 — s14 셈은 mab 가 직접 남긴 명령 기록으로. 주인 결정 2026-12-10.
// 새 설계: 환경 변수 MAB_CMD_RECORD=<파일> 이 있을 때만 mab(bin/mab.mjs → src/cli/mab.mjs)이 부를 때마다 그 파일에 JSON 한 줄
//   {"name":<mab 가 해석한 명령 이름>,"code":<실패 code 또는 null>,"exit":<종료 코드>} 을 0600 으로 덧붙인다. 인자·값·출력 글은 넣지 않는다.
//   s14 감싸개가 이 변수를 넣고, 셈(s14Counts)은 감싸개 줄이 아니라 이 기록의 name 으로 js 를 가른다. 감싸개 줄에 맞는 mab 기록이 없으면 그 줄은 "셈 못 함".
// 계약(시험이 정함): s14Counts 는 `records`(mab 기록 객체 배열) 필드를 받는다. 감싸개 줄 cmds[i] 와 mab 기록 records[i] 는 같은 순서·같은 부름이다(i 번째끼리 맞춤).
//   기록 객체는 {name, code, exit}. 줄 수가 모자라거나(맞는 기록 없음) 이름이 js 면 셈 못 함(uncounted)에 든다.
// 지금 실패해야 함: ①(기록 파일이 안 생김) ②(기록 안 생김) ④(감싸개가 skip 이어도 기록이 js 면 셈 못 함) ⑤(맞는 기록 없으면 셈 못 함).
// 지금도 통과해야 함(대조): ③ 변수 없이 부르면 파일이 안 생긴다, ⑥ 기록이 줄과 맞고 js 가 없으면 지금처럼 판정 통과.
// "인자를 다시 파싱(--help 글자 보기 등)해서 가르지 않는다" 는 시험으로 못 본다(구현 모양): 대신 ① 에서 `--help` 가 붙은 js 부름이 name js 로 남는지로 본다.
// mab 는 임시 MAB_HOME(앱 꺼짐)으로 부른다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const { s14Counts, s14Verdict } = await import(path.join(root, 'scripts/s14-run.mjs'))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a2d-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })

function mab(args, { record = true } = {}) {
  const home = fs.mkdtempSync(path.join(tmp, 'h-')); const cwd = fs.mkdtempSync(path.join(tmp, 'w-'))
  const rec = path.join(cwd, 'rec.jsonl')
  const env = { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1' }
  delete env.MAB_CMD_RECORD
  if (record) env.MAB_CMD_RECORD = rec
  const r = spawnSync(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], { cwd, env, encoding: 'utf8', timeout: 30_000 })
  const lines = fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8').split('\n').filter(Boolean) : null
  return { r, rec, cwd, lines, mode: lines ? fs.statSync(rec).mode & 0o777 : null }
}

test('① mab js -e \'return 40+2 //\' --help: 기록에 name js 한 줄, 기록 어디에도 40+2 가 없고, 0600', () => {
  const x = mab(['js', '-e', 'return 40+2 //', '--help'])
  assert.ok(x.lines, '기록 파일이 안 생김')
  assert.equal(x.lines.length, 1, x.lines.join('|'))
  const j = JSON.parse(x.lines[0])
  assert.equal(j.name, 'js'); assert.equal(typeof j.exit, 'number'); assert.ok('code' in j)
  assert.deepEqual(Object.keys(j).sort(), ['code', 'exit', 'name'])
  assert.equal(fs.readFileSync(x.rec, 'utf8').includes('40+2'), false)
  assert.equal(x.mode, 0o600)
  assert.equal(j.exit, x.r.status, '기록의 종료 코드가 실제와 다름')
})
test('② mab skill·mab --help 는 기록의 name 이 js 가 아니다', () => {
  for (const args of [['skill'], ['--help']]) {
    const x = mab(args)
    assert.ok(x.lines && x.lines.length === 1, `${args}: 기록이 없음`)
    assert.notEqual(JSON.parse(x.lines[0]).name, 'js', args.join(' '))
  }
})
test('대조 ③: MAB_CMD_RECORD 없이 부르면 기록 파일이 안 생긴다', () => {
  const x = mab(['skill'], { record: false })
  assert.equal(x.lines, null); assert.deepEqual(fs.readdirSync(x.cwd), [])
})

// ── s14Counts 에 mab 기록 ──
const base = 1_000_000
const cmd = (t0, t1, name, extra = {}) => ({ t0: base + t0, t1: base + t1, name, sub: '', key: null, skip: false, exit: 0, code: null, loggedOut: false, dialog: false, ...extra })
const rec = (name) => ({ name, code: null, exit: 0 })
const simLog = [{ kind: 'work-done', ok: true, item: 1, t: base + 100 }]
const dones = [{ t: base - 10, from: base - 10 }]
const verdict = (cmds, records) => { const c = s14Counts({ cmds, records, simLog, dones, items: 1 }); return { c, v: s14Verdict(c, { left: 0, apps: 0 }) } }

test('④ 감싸개 줄은 skip=true 인데 mab 기록 name=js 이면 셈 못 함 ≥1 이고 판정은 통과가 아니다', () => {
  const { c, v } = verdict([cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click', { skip: true })], [rec('click'), rec('js')])
  assert.ok(c.uncounted >= 1, `셈 못 함 ${c.uncounted}`)
  assert.notEqual(v.code, 0, v.line)
})
test('⑤ 감싸개 줄에 맞는 mab 기록이 없으면 그 줄은 셈 못 함', () => {
  const { c, v } = verdict([cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click')], [rec('click')])
  assert.ok(c.uncounted >= 1, `셈 못 함 ${c.uncounted}`)
  assert.notEqual(v.code, 0, v.line)
  const none = verdict([cmd(1000, 1100, 'click')], [])
  assert.ok(none.c.uncounted >= 1, `기록이 아예 없음: 셈 못 함 ${none.c.uncounted}`)
})
test('대조 ⑥: 감싸개 줄마다 mab 기록이 있고 js 가 없으면 통과(셈 못 함 0)', () => {
  const { c, v } = verdict([cmd(1000, 1100, 'click'), cmd(1200, 1300, 'click')], [rec('click'), rec('click')])
  assert.equal(c.uncounted, 0); assert.equal(v.code, 0, v.line)
})
