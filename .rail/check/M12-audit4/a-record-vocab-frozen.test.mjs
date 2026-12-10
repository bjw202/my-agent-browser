// M12 감사4 must 5(mab 쪽) — 명령 기록의 고정 낱말 목록을 스크립트가 바꿀 수 없어야 한다.
// 재현: src/cli/mab.mjs 가 KNOWN_CODES·KNOWN_NAMES 를 바꿀 수 있는 Set 으로 내보낸다. 한도 없는 `mab js -e`(--timeout 없음)는 같은 프로세스에서 돌므로
//   스크립트가 그 모듈을 await import() 해 Set 에 낱말을 더한 뒤 그 낱말을 code 로 던지면 기록(MAB_CMD_RECORD)에 그대로 들어간다.
// 지금 실패해야 함: ① (기록에 낱말이 들어감) ② (내보낸 Set·Map·배열을 바꾸면 recordCode 결과가 바뀜)
// 지금도 통과해야 함(대조): ③ `mab js -e '1'` → name js, `mab --tab t1 click @e1` → code app_down.
// mab 는 임시 MAB_HOME(앱 꺼짐)·임시 기록 파일로만 부른다. 진짜 앱을 띄우지 않는다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '../../..')
const mabMod = path.join(root, 'src/cli/mab.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a4a-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })

function mab(args) {
  const home = fs.mkdtempSync(path.join(tmp, 'h-')); const cwd = fs.mkdtempSync(path.join(tmp, 'w-'))
  const rec = path.join(cwd, 'rec.jsonl')
  const env = { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_CMD_RECORD: rec }
  const r = spawnSync(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], { cwd, env, encoding: 'utf8', timeout: 30_000 })
  const raw = fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : null
  return { r, raw, lines: raw ? raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [] }
}

test('① mab js -e 가 KNOWN_CODES·KNOWN_NAMES 에 낱말을 더해 던져도 기록 어디에도 그 낱말이 없다', () => {
  const word = 'zq' + crypto.randomBytes(6).toString('hex')
  const script = `const m = await import(${JSON.stringify(pathToFileURL(mabMod).href)});
for (const k of ['KNOWN_CODES', 'KNOWN_NAMES']) { try { m[k]?.add?.(${JSON.stringify(word)}) } catch {} }
throw Object.assign(new Error('x'), { code: ${JSON.stringify(word)} })`
  const x = mab(['js', '-e', script])
  assert.ok(x.raw !== null, '기록 파일이 안 생김')
  assert.equal(x.lines.length, 1, x.raw)
  assert.equal(x.raw.includes(word), false, `기록에 스크립트가 더한 낱말이 들어감: ${x.raw}`)
  assert.ok(x.lines[0].code === null || x.lines[0].code === 'other', `code=${x.lines[0].code}`)
})

test('② 내보낸 낱말 목록(Set·Map·배열)을 바깥에서 바꿔도 기록 판단이 바뀌지 않는다 (동작으로 본다)', async () => {
  const word = 'zq' + crypto.randomBytes(6).toString('hex')
  const m = await import(pathToFileURL(mabMod).href)
  for (const v of Object.values(m)) {
    try {
      if (v instanceof Set) v.add(word)
      else if (v instanceof Map) v.set(word, word)
      else if (Array.isArray(v)) v.push(word)
    } catch {}
  }
  if (typeof m.recordCode === 'function') assert.notEqual(m.recordCode(word), word, 'recordCode 가 바깥에서 더한 낱말을 그대로 통과시킴')
  // 실제 기록 결과: 이 프로세스에서 바꾼 것은 자식 프로세스 기록에 닿지 않는 게 당연하므로, 같은 프로세스에서 main 으로 직접 기록을 남겨 본다.
  const rec = path.join(fs.mkdtempSync(path.join(tmp, 'm-')), 'rec.jsonl')
  const old = { r: process.env.MAB_CMD_RECORD, h: process.env.MAB_HOME }
  process.env.MAB_CMD_RECORD = rec; process.env.MAB_HOME = fs.mkdtempSync(path.join(tmp, 'mh-'))
  try {
    const sink = { write() {} }
    await m.main(['js', '-e', `throw Object.assign(new Error('x'), { code: ${JSON.stringify(word)} })`], { out: sink, err: sink })
  } finally {
    for (const [k, v] of [['MAB_CMD_RECORD', old.r], ['MAB_HOME', old.h]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  }
  const raw = fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : ''
  assert.ok(raw.length > 0, '기록이 안 남음(시험 설정 문제)')
  assert.equal(raw.includes(word), false, `바깥에서 바꾼 목록이 실제 기록에 들어감: ${raw}`)
})

test('대조 ③: mab js -e 1 은 name js, mab --tab t1 click @e1 은 code app_down', () => {
  const a = mab(['js', '-e', '1'])
  assert.equal(a.lines.length, 1); assert.equal(a.lines[0].name, 'js')
  const b = mab(['--tab', 't1', 'click', '@e1'])
  assert.equal(b.lines.length, 1); assert.equal(b.lines[0].code, 'app_down')
})
