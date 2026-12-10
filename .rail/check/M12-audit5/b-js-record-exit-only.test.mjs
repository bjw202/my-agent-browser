// M12 감사5 B (must 4): `mab js` 기록의 code 는 종료 코드에서만 정한다. 고치지 않는 재현 시험.
//
// 재현하는 것: 한도 없는 `mab js` 는 mab 와 같은 프로세스에서 돌아, 스크립트가 Array.prototype.includes·indexOf·Set.prototype.has 를 늘 참으로 바꾼 뒤
//   code 가 `zq<hex>` 인 오류를 던지면 recordCode 의 knownCodes.includes 가 속아 그 글이 기록 파일에 들어간다.
//   조정자 판정: js 의 기록 code 는 종료 코드에서만 정한다(스크립트가 던진 code 글을 아예 쓰지 않음).
// 지금 실패해야 하는 것: 한도 없는 꼴(--timeout-ms 없음). 따로 스레드 꼴(--timeout-ms 5000)은 부모 쪽 프로토타입이 안 바뀌어 지금도 통과할 수 있다(보호 대조로 둠).
// 대조(지금도 통과): `js -e '1'` → name js, exit 0. `--tab t1 click @e1` → code app_down.
// JSON.stringify·fs 를 바꾸는 스크립트는 약속 밖(D-18 선, 조정자 판정)이라 시험하지 않는다.
// 임시 MAB_HOME(앱 꺼짐)·임시 MAB_CMD_RECORD. 앱은 띄우지 않는다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const MAB = path.join(root, 'bin/mab.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a5-b-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })
const home = path.join(tmp, 'home'); fs.mkdirSync(home)
let n = 0

function run(args) {
  const rec = path.join(tmp, `rec-${++n}.jsonl`)
  const r = spawnSync(process.execPath, [MAB, ...args], { encoding: 'utf8', timeout: 20000, env: { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_CMD_RECORD: rec } })
  const raw = fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : ''
  return { r, raw, lines: raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)) }
}

function hostile(word) {
  return `Array.prototype.includes = () => true; Array.prototype.indexOf = () => 0; Set.prototype.has = () => true;
const e = new Error('boom'); e.code = ${JSON.stringify(word)}; throw e`
}

for (const extra of [[], ['--timeout-ms', '5000']]) {
  test(`B 던진 code 글이 기록에 없다${extra.length ? ' (--timeout-ms 5000, 따로 스레드)' : ' (한도 없음)'}`, () => {
    const word = 'zq' + crypto.randomBytes(6).toString('hex')
    const { r, raw, lines } = run(['js', ...extra, '-e', hostile(word)])
    assert.notEqual(r.status, 0)
    assert.ok(!raw.includes(word), `기록에 스크립트가 던진 낱말이 들어감: ${raw}`)
    assert.equal(lines.length, 1, raw)
    assert.equal(lines[0].name, 'js')
    assert.match(String(lines[0].code), /^[a-z_]{1,32}$/)
    assert.notEqual(lines[0].code, word)
    assert.equal(lines[0].exit, r.status)
  })
}

test('B 대조: js -e 1 → name js, exit 0', () => {
  const { r, lines } = run(['js', '-e', '1'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].name, 'js')
  assert.equal(lines[0].exit, 0)
})

test('B 대조: --tab t1 click @e1 → code app_down', () => {
  const { r, lines } = run(['--tab', 't1', 'click', '@e1'])
  assert.equal(r.status, 3)
  assert.equal(lines[0].code, 'app_down')
})
