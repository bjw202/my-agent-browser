// M12 감사4b A: 긴 일 감싸개(scripts/s14-run.mjs)를 이번 판에서 끈다(주인 결정 2026-12-10, 항목 102). 고치지 않는 재현 시험 — 고침이 끝나면 이 파일이 모두 통과여야 한다.
//
// 재현하는 것(지금 실패해야 함):
//   A1 start(옵션 여러 꼴)·stop·stop --dir·_supervise·_wrap --help 는 종료 코드 2, 표준 오류 한 줄 `[feature_off]`, 표준 출력 빈 글,
//      child_process·process.kill·소켓 열기/잇기 0번, 넘긴 임시 폴더(--dir·TMPDIR·포인터 폴더·cwd)와 임시 MAB_HOME 아래 새 파일 0.
//      모두 audit4b-preload.mjs(기록만 하는 가짜)로 감싼 자식에서 돈다. 지금 코드는 start 가 앱·흉내 사이트를 띄우려 하므로(가짜 spawn 에서 막힘) 실패한다. 진짜 Electron·흉내 사이트는 띄우지 않는다.
//      ※ `_wrap` 은 꺼진 판에서 mab 를 대신 부르지 않는다(대신 `mab` 를 직접 쓰라는 한 줄, feature_off). 고칠 작업자가 `_wrap` 을 "그대로 mab 를 부르기"로 남기고 싶다면 이 계약과 부딪히므로 멈추고 리더에게 묻는다.
//   A2 모듈 내보내기에 spawnGroup·closeGroup·controlReply·controlPathOf·parseStartOpts(그리고 spawn·close·kill·control·listen·connect·supervis 가 든 이름)가 없다. 미리 불러오기로 감싼 채 가져오기만 해도 cp·kill·소켓 부름 0.
//   A4 tests/helpers/orphan-targets.mjs 는 없거나, 있다면 프로세스를 닫는 함수(closeOwned 등)를 내보내지 않는다.
//   A5 문서: docs/NEXT.md 에 "긴 일 감싸개" 다음 판 항목(앞에서 한 프로세스·자기 손잡이로 닫기·끝난 뒤 셈, 따로 도는 stop·state 파일·소켓 없음, 그룹 신호는 우두머리를 거두기 전까지만)이 있고,
//      docs/PLAN.md·CLAUDE.md·README*·`mab skill`·`mab skill sim` 출력(임시 MAB_HOME, 앱 꺼짐)·.claude/rules/spaces-resident.md 에 `s14-run.mjs start` 를 쓰라는 글이 없다(글 검색). docs/plan/*.md 지난 기록 표는 보지 않는다.
// 대조(지금도 통과해야 함): A3 셈 순수 함수 s14Counts·s14Verdict·s14Line 이 그대로 있고 정상 입력은 통과(0), 나쁜 입력은 1. A2 의 "순수 함수 이름은 남아 있음".
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '../../..')
const S14 = path.join(root, 'scripts/s14-run.mjs')
const PRELOAD = path.join(import.meta.dirname, 'audit4b-preload.mjs')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a4b-a-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })

const mk = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d }
const walk = (d) => { const out = []; const go = (p) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name); out.push(f); if (e.isDirectory()) go(f) } }; try { go(d) } catch {} return out.sort() }
const readLog = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])

// 미리 불러오기로 감싼 자식으로 s14-run.mjs 를 돈다. 감시하는 폴더(dir 인자·TMPDIR·포인터 폴더·cwd·MAB_HOME)는 시작 전후 목록을 견준다.
function runS14(name, args, { dirs = [] } = {}) {
  const base = mk(name)
  const home = mk(`${name}/home`), tdir = mk(`${name}/tmpdir`), ptrDir = mk(`${name}/ptr`), cwd = mk(`${name}/cwd`)
  const watched = [home, tdir, ptrDir, cwd, ...dirs]
  const before = watched.map(walk)
  const blog = path.join(base, 'b.log')
  const r = spawnSync(process.execPath, ['--import', PRELOAD, S14, ...args], {
    cwd, encoding: 'utf8', timeout: 20000,
    env: { ...process.env, B_LOG: blog, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1', TMPDIR: tdir, MAB_S14_POINTER: path.join(ptrDir, 'ptr') }
  })
  const log = readLog(blog)
  const created = watched.map((d, i) => walk(d).filter((f) => !before[i].includes(f))).flat()
  return { r, log, created }
}

const offLine = (name, args, opts) => {
  const { r, log, created } = runS14(name, args, opts)
  assert.equal(r.status, 2, `종료 코드 2 여야 함(실제 ${r.status} signal=${r.signal}) stderr=${String(r.stderr).slice(0, 300)}`)
  const lines = String(r.stderr).split('\n').filter((l) => l.trim())
  assert.equal(lines.length, 1, `표준 오류는 한 줄: ${JSON.stringify(r.stderr).slice(0, 300)}`)
  assert.match(lines[0], /\[feature_off\]/)
  assert.equal(r.stdout, '', '표준 출력은 빈 글')
  assert.deepEqual(log.filter((x) => x.k === 'cp'), [], 'child_process 부름 0')
  assert.deepEqual(log.filter((x) => x.k === 'kill'), [], 'process.kill 부름 0')
  assert.deepEqual(log.filter((x) => x.k === 'net'), [], '소켓 열기/잇기 0')
  assert.deepEqual(created, [], '새 파일 0')
}

test('A1 start 는 옵션 꼴과 상관없이 feature_off 한 줄·아무것도 안 띄움', () => {
  for (const [i, args] of [['start'], ['start', '--session-sec', '20'], ['start', '--session-sec=20', '--minutes', '1', '--items', '2'], ['start', '--minutes', '30', '--items', '3', '--session-sec', '300'], ['start', '--bogus']].entries()) {
    offLine(`start${i}`, args)
  }
})

test('A1 stop · stop --dir <임시> 는 feature_off, 신호·소켓·파일 0', () => {
  offLine('stop0', ['stop'])
  const d = mk('stopdir')
  offLine('stop1', ['stop', '--dir', d], { dirs: [d] })
})

test('A1 _supervise 와 _wrap 은 감독을 띄우지도 mab 를 대신 부르지도 않고 feature_off', () => {
  const d = mk('supdir')
  offLine('sup', ['_supervise', d, '20', '30', '3'], { dirs: [d] })
  offLine('wrap', ['_wrap', '--help'])
})

const SRC = (extra = '') => `import(${JSON.stringify(pathToFileURL(S14).href)}).then((m) => { console.log(JSON.stringify(Object.keys(m).sort())) ${extra} })`
function importNames() {
  const base = mk('imp'); const blog = path.join(base, 'b.log'); const home = mk('imp/home')
  const r = spawnSync(process.execPath, ['--import', PRELOAD, '-e', SRC()], { encoding: 'utf8', timeout: 20000, env: { ...process.env, B_LOG: blog, MAB_HOME: home, MAB_S14_POINTER: path.join(base, 'ptr') } })
  assert.equal(r.status, 0, r.stderr)
  return { names: JSON.parse(r.stdout.trim().split('\n').at(-1)), log: readLog(blog), r }
}

test('A2 가져오기만 해도 cp·kill·소켓 0, 프로세스를 띄우거나 닫거나 통로를 여는 이름은 내보내지 않음', () => {
  const { names, log, r } = importNames()
  assert.equal(r.stderr, '')
  assert.deepEqual(log, [], '가져오기만 해도 기록 0')
  for (const n of ['spawnGroup', 'closeGroup', 'controlReply', 'controlPathOf', 'parseStartOpts']) assert.ok(!names.includes(n), `${n} 는 내보내지 않는다`)
  assert.deepEqual(names.filter((n) => /spawn|close|kill|control|listen|connect|supervis/i.test(n)), [])
})

test('A2 대조: 순수 함수 이름은 그대로 남아 있다', () => {
  const { names } = importNames()
  for (const n of ['parseWrapArgs', 'parseResult', 'outcomeOf', 'buildEvents', 'retryCounts', 'workFinished', 'bypassCount', 'uncountedJs', 'missingStarted', 's14Counts', 's14Line', 's14Verdict', 'guideText', 'taskText']) assert.ok(names.includes(n), `${n} 가 남아 있어야 함`)
})

test('A3 대조: 셈 순수 함수는 그대로, 정상 입력 통과(0)·나쁜 입력 실패(1)', async () => {
  const m = await import(pathToFileURL(S14).href)
  const ok = (i) => ({ kind: 'work-done', item: i, ok: true })
  const k = m.s14Counts({ cmds: [], records: [], simLog: [ok(1)], dones: [{ t: 100 }], items: 1 })
  assert.equal(k.finished, true); assert.equal(k.uncounted, 0)
  assert.equal(m.s14Verdict(k, { left: 0, apps: 0 }).code, 0)
  assert.match(m.s14Line(k), /끝 1\/1/)
  assert.equal(m.s14Verdict({ ...k, wasted: 1 }, { left: 0, apps: 0 }).code, 1)
  assert.equal(m.s14Verdict(k, { left: null, apps: 0 }).code, 1)
})

test('A4 tests/helpers/orphan-targets.mjs 는 없거나 프로세스를 닫는 함수를 내보내지 않는다', async () => {
  const f = path.join(root, 'tests/helpers/orphan-targets.mjs')
  if (!fs.existsSync(f)) return
  const m = await import(pathToFileURL(f).href)
  const bad = Object.keys(m).filter((n) => typeof m[n] === 'function' && /close|kill|stop|signal|owned/i.test(n))
  assert.deepEqual(bad, [], `프로세스를 닫는 함수 내보냄: ${bad}`)
})

// ── A5 문서(글 검색) ──
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const START_RE = /s14-run(?:\.mjs)?\s+start\b/

test('A5 docs/NEXT.md 에 "긴 일 감싸개" 다음 판 항목(앞에서 한 프로세스·손잡이·끝난 뒤 셈·stop/state/소켓 없음·그룹 신호 우두머리)이 있다', () => {
  const rows = read('docs/NEXT.md').split('\n').filter((l) => l.includes('긴 일 감싸개'))
  assert.ok(rows.length >= 1, '긴 일 감싸개 항목 없음')
  const row = rows.join('\n')
  for (const [re, what] of [[/한 프로세스/, '앞에서 한 프로세스로 돎'], [/손잡이/, '자기 손잡이로 닫음'], [/끝난 뒤[^|\n]{0,12}셈/, '끝난 뒤 셈'], [/stop/, '따로 도는 stop 없음'], [/state/, 'state 파일 없음'], [/소켓/, '소켓 없음'], [/그룹/, '그룹 신호'], [/우두머리/, '우두머리를 거두기 전까지만']]) assert.match(row, re, `NEXT.md 긴 일 감싸개 항목에 "${what}" 글이 없음`)
})

test('A5 PLAN.md·CLAUDE.md·README·spaces-resident.md 에 `s14-run.mjs start` 를 쓰라는 글이 없다', () => {
  const files = ['docs/PLAN.md', 'CLAUDE.md', '.claude/rules/spaces-resident.md', ...fs.readdirSync(root).filter((n) => /^README/i.test(n))]
  for (const f of files) assert.doesNotMatch(read(f), START_RE, `${f} 에 s14-run.mjs start 글이 남아 있음`)
})

test('A5 `mab skill`·`mab skill sim` 출력(임시 MAB_HOME, 앱 꺼짐)에 `s14-run.mjs start` 글이 없다', () => {
  const home = mk('skillhome')
  for (const args of [['skill'], ['skill', 'sim']]) {
    const r = spawnSync(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], { encoding: 'utf8', timeout: 20000, env: { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1' } })
    assert.doesNotMatch(r.stdout + r.stderr, START_RE, `mab ${args.join(' ')} 출력에 s14-run.mjs start 글`)
  }
})
