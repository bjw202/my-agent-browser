// 잠긴 재현 .rail/check/M12-audit2/a-resident-off.test.mjs 를 검사 명령(node --test)이 돌게 옮긴 것(리더, 상주 실행 꺼짐 주인 결정 2026-12-10). 뜻은 바꾸지 않았다.
// M12 감사2 #2·#3·#4·#5 — 상주 실행(`mab js --keep`)은 이번 판에서 끈다. 주인 결정 2026-12-10.
// 계약:
//  1. `mab js --keep x -e '1'`·`mab js --list`·`mab js --stop x` 는 앱이 없어도(임시 MAB_HOME) 종료 코드 2, 표준 오류 한 줄, 그 줄에 `[feature_off]` 와 `mab js -e`, 표준 출력 빈 글.
//  2. src/cli/resident.mjs 파일이 없고, src/·bin/·scripts/ 의 어떤 파일도 resident.mjs 를 가져오거나 띄우지 않는다.
//  3. 앱 쪽: 소켓 요청에 bind 가 있으면 무엇이든 엔진·탭 동작 없이 code 'feature_off'. bind 없는 같은 요청은 거절되지 않는다.
//  4. `mab skill` 출력에 상주 실행 안내(`mab js --keep`·`--stop`·`--list`, "상주" 글자)가 없다. `mab js` 설명 줄은 그대로.
//     ※ 계약 원문은 "`--keep` 글자가 없다" 지만 `space finish --keep`·`space reclaim` 안내(상주와 무관, 계속 있어야 함)에도 `--keep` 이 있어 통째로는 통과할 꼴이 없다.
//       그래서 `js --keep`(상주 꼴)과 "상주" 만 본다. 리더가 다르게 정하면 알려 달라.
// 지금 실패해야 함: 1(세 부름), 2(파일·가져오기), 3(bind 붙은 읽기·쓰기 거절), 4(상주 안내가 skill 에 있음).
// 지금도 통과해야 함(대조): 3 의 bind 없는 같은 요청, 4 의 `mab js` 설명 줄.
// 앱을 띄우지 않는다: mab 는 임시 MAB_HOME(소켓 없음)으로, 앱 쪽은 가짜 탭·가짜 엔진으로 진짜 commands 처리기만 쓴다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { world, ZERO } from '../.rail/check/M12-8/a-fake.mjs'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'a2a-'))
process.on('exit', () => { try { fs.rmSync(home, { recursive: true, force: true }) } catch {} })
const mab = (...args) => {
  const r = spawnSync(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], { encoding: 'utf8', timeout: 30_000, env: { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1' } })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

for (const args of [['js', '--keep', 'x', '-e', '1'], ['js', '--list'], ['js', '--stop', 'x']]) {
  test(`mab ${args.join(' ')}: 앱이 없어도 종료 2·한 줄 [feature_off]·대신 mab js -e`, () => {
    const r = mab(...args)
    assert.equal(r.code, 2, `종료 코드 ${r.code} / ${r.err}`)
    assert.equal(r.out, '')
    const lines = r.err.split('\n').filter(Boolean)
    assert.equal(lines.length, 1, r.err)
    assert.ok(lines[0].includes('[feature_off]'), lines[0])
    assert.ok(lines[0].includes('mab js -e'), lines[0])
  })
}

test('src/cli/resident.mjs 가 없다', () => {
  assert.equal(fs.existsSync(path.join(root, 'src/cli/resident.mjs')), false)
})
test('src·bin·scripts 의 어떤 파일도 resident.mjs 를 가져오거나 띄우지 않는다', () => {
  const hits = []
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p) } else if (/\.(mjs|js|cjs|json|sh)$/.test(e.name) && /resident\.mjs/.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(root, p))
    }
  }
  for (const d of ['src', 'bin', 'scripts']) walk(path.join(root, d))
  assert.deepEqual(hits, [])
})

// ── 앱 쪽: bind 붙은 요청 ──
function app() {
  const calls = { create: 0, close: 0, assign: 0 }
  const w = world({ over: (x) => ({ strictOf: () => false, humanTurnOf: () => null, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null, handleDialog: async () => { calls.dialog = (calls.dialog ?? 0) + 1; return true } }) })
  for (const k of ['create', 'close', 'assign']) { const f = w.tabs[k].bind(w.tabs); w.tabs[k] = (...a) => (calls[k]++, f(...a)) }
  return { w, calls }
}
const BOUND = [
  ['읽기 get title', (a) => ({ op: 'run', tab: a.tab, args: ['get', 'title'] })],
  ['쓰기 click', (a) => ({ op: 'run', tab: a.tab, args: ['click', '@e1'] })],
  ['쓰기 fill', (a) => ({ op: 'run', tab: a.tab, args: ['fill', '@e1', '합성글'] })],
  ['탭 만들기', (a) => ({ op: 'tab-create', url: 'http://127.0.0.1:9/x', space: a.space })],
  ['공간 목록', () => ({ op: 'space-list' })],
]
for (const [name, mkReq] of BOUND) {
  test(`bind 붙은 ${name}: 엔진 0회·탭 쓰기 0회·code feature_off`, async () => {
    const { w, calls } = app()
    const a = (await w.h({ op: 'space-create', name: 'p' })).data
    const base = { ...calls }; const logN = w.log.length
    const r = await w.h({ ...mkReq(a), bind: a.space })
    assert.equal(r.code, 'feature_off', JSON.stringify(r))
    assert.equal(w.log.length, logN, '엔진이 불림')
    assert.deepEqual(calls, base, '탭 쓰기가 일어남')
  })
}
test('대조: bind 없는 같은 읽기·쓰기는 거절되지 않는다(엔진 1회씩)', async () => {
  const { w } = app()
  const a = (await w.h({ op: 'space-create', name: 'p' })).data
  const r1 = await w.h({ op: 'run', tab: a.tab, args: ['get', 'title'] })
  const r2 = await w.h({ op: 'run', tab: a.tab, args: ['click', '@e1'] })
  assert.notEqual(r1.code, 'feature_off', JSON.stringify(r1)); assert.notEqual(r2.code, 'feature_off', JSON.stringify(r2))
  assert.equal(w.count('get'), 1); assert.equal(w.count('click'), 1)
})

// ── mab skill ──
test('mab skill: 상주 실행 안내가 없다', () => {
  const r = mab('skill')
  assert.ok(r.out.length > 100, `skill 출력이 비었음: ${r.err}`)
  assert.doesNotMatch(r.out, /js --keep/, '`mab js --keep` 안내가 남음')
  assert.doesNotMatch(r.out, /js --(stop|list)/)
  assert.doesNotMatch(r.out, /상주/)
})
test('대조: mab skill 에 mab js 설명 줄은 그대로 있다', () => {
  const r = mab('skill')
  assert.match(r.out, /mab js <<'EOF'/); assert.match(r.out, /mab js -e '<코드>'/)
})
