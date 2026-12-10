// M12 감사3b #D — 끝나지 않은 호출은 셈 못 함(#5). 주인 결정 2026-12-10.
// 계약: 감싸개(_wrap)는 mab 를 띄우기 전에 <s14 로그 폴더>/rec/<rec>.start 빈 파일을 남긴다. s14Counts 는 `started`(시작 표시가 있는 rec 이름 배열)를 받아
//   cmds 에 같은 rec 줄이 없는 것이 하나라도 있으면 uncounted ≥ 1. stop 은 rec 폴더의 .start 들을 started 로 넘긴다.
// 지금 실패해야 함: ① started 를 무시해 uncounted 0·판정 0 ③ .start 가 안 남는다 ④ stop 이 .start 를 안 본다.
// 지금도 통과해야 함(대조): ② started 가 모두 cmds 에 있으면 uncounted 0·통과.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { BASE, root, runStop, S14, tmp } from './lib.mjs'

const { s14Counts, s14Verdict } = await import(S14)
const cmd = (t0, t1, name, rec, extra = {}) => ({ t0: BASE + t0, t1: BASE + t1, name, sub: '', key: null, skip: false, exit: 0, code: null, loggedOut: false, dialog: false, rec, ...extra })
const recd = (name) => ({ name, code: null, exit: 0 })
const simLog = [{ kind: 'work-done', ok: true, item: 1, t: BASE + 100 }]
const dones = [{ t: BASE - 10, from: BASE - 10 }]
const R1 = '1111111111111111'; const R2 = '2222222222222222'; const R3 = '3333333333333333'
const run = (cmds, records, started) => { const c = s14Counts({ cmds, records, simLog, dones, items: 1, started }); return { c, v: s14Verdict(c, { left: 0, apps: 0 }) } }

test('① started 에 cmds 줄 없는 rec 이 하나 있으면 uncounted ≥ 1 이고 판정은 통과가 아니다', () => {
  const { c, v } = run([cmd(1000, 1100, 'click', R1), cmd(1200, 1300, 'click', R2)], [recd('click'), recd('click')], [R1, R2, R3])
  assert.ok(c.uncounted >= 1, `셈 못 함 ${c.uncounted}`)
  assert.notEqual(v.code, 0, v.line)
})
test('대조 ②: started 의 모든 rec 이 cmds 에 있으면 그 까닭으로 셈 못 함이 늘지 않는다(통과)', () => {
  const { c, v } = run([cmd(1000, 1100, 'click', R1), cmd(1200, 1300, 'click', R2)], [recd('click'), recd('click')], [R1, R2])
  assert.equal(c.uncounted, 0); assert.equal(v.code, 0, v.line)
  const none = run([cmd(1000, 1100, 'click', R1)], [recd('click')], [])
  assert.equal(none.c.uncounted, 0)
})

test('③ _wrap 을 --help 로 한 번 돌리면 rec 폴더에 .start 하나와 cmds 줄 하나가 같은 rec 으로 남고, .start 가 mab 기록보다 먼저 생겼다', { timeout: 60_000 }, () => {
  const d = fs.mkdtempSync(path.join(tmp, 'w-')); const home = fs.mkdtempSync(path.join(tmp, 'h-'))
  const log = path.join(d, 'cmds.jsonl')
  const env = { ...process.env, MAB_S14_LOG: log, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1' }
  delete env.MAB_CMD_RECORD
  spawnSync(process.execPath, [S14, '_wrap', '--help'], { env, encoding: 'utf8', timeout: 40_000 })
  const lines = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  assert.equal(lines.length, 1)
  const rec = lines[0].rec
  const files = fs.readdirSync(path.join(d, 'rec'))
  assert.deepEqual(files.filter((f) => f.endsWith('.start')), [`${rec}.start`], `rec 폴더: ${files}`)
  assert.equal(fs.statSync(path.join(d, 'rec', `${rec}.start`)).size, 0, '.start 는 빈 파일')
  const recFile = path.join(d, 'rec', `${rec}.jsonl`)
  if (fs.existsSync(recFile)) assert.ok(fs.statSync(path.join(d, 'rec', `${rec}.start`)).birthtimeMs <= fs.statSync(recFile).birthtimeMs, '.start 가 mab 기록보다 늦게 생김')
})

test('④ stop 은 rec 폴더의 .start 들을 넘겨, cmds 줄 없는 .start 가 있으면 마지막 줄이 "셈 못 함"·종료 1', { timeout: 120_000 }, async () => {
  const r = await runStop({ setup: (dir) => { fs.mkdirSync(path.join(dir, 'rec')); fs.writeFileSync(path.join(dir, 'rec', `${R3}.start`), '') } })
  assert.ok(r.last.includes('셈 못 함'), `마지막 줄: ${r.last}`)
  assert.equal(r.code, 1)
})
test('대조 ④: .start 가 없으면 마지막 줄에 "셈 못 함" 이 없다', { timeout: 120_000 }, async () => {
  const r = await runStop()
  assert.equal(r.last.includes('셈 못 함'), false, `마지막 줄: ${r.last}`)
})
