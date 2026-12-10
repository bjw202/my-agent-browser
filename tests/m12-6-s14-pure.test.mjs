// M12-6: S14 긴 일 확인 도구의 세는 법·글(앱을 띄우지 않음). 기대값은 s14-run.mjs 머리 주석의 정의로 손계산.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildEvents, guideText, outcomeOf, parseResult, parseWrapArgs, retryCounts, s14Counts, s14Line, s14Verdict, taskText, workFinished } from '../scripts/s14-run.mjs'

const root = path.resolve(import.meta.dirname, '..')
const accounts = JSON.parse(fs.readFileSync(path.join(root, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts

test('불러오기만 하면 아무것도 띄우지 않는다: 불러온 프로세스가 곧 끝나고 출력·포인터 파일이 없다', () => {
  const ptr = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'm126p-')), 'ptr')
  const r = spawnSync(process.execPath, ['-e', `import(${JSON.stringify(path.join(root, 'scripts/s14-run.mjs'))})`], { env: { ...process.env, MAB_S14_POINTER: ptr }, encoding: 'utf8', timeout: 10000 })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout + r.stderr, '')
  assert.ok(!fs.existsSync(ptr))
})

test('감싸개 인자 읽기: 명령 이름·하위 명령만, 넣은 글은 해시에도 안 든다', () => {
  assert.deepEqual(parseWrapArgs(['--tab', 't2', 'fill', '#note', 'ZQ-SECRET-TEXT']).name, 'fill')
  const a = parseWrapArgs(['--tab', 't2', 'fill', '#note', 'AAA'])
  const b = parseWrapArgs(['fill', '#note', 'BBB', '--tab', 't2'])
  assert.equal(a.key, b.key) // 같은 선택자면 글이 달라도 같은 키
  assert.notEqual(a.key, parseWrapArgs(['fill', '#other', 'AAA']).key)
  assert.equal(parseWrapArgs(['keyboard', 'type', 'ZQ-SECRET-TEXT']).key, null)
  assert.equal(parseWrapArgs(['dialog', 'accept', 'ZQ-SECRET-TEXT']).key, null)
  assert.equal(parseWrapArgs(['tab', 'list']).skip, true)
  assert.equal(parseWrapArgs(['skill', 'sim']).skip, true)
  assert.equal(parseWrapArgs(['--tab', 't1', 'wait-human', '--timeout-ms', '5']).name, 'wait-human')
  assert.equal(parseWrapArgs(['--tab', 't1', 'get', 'text', 'body']).sub, 'text')
})

test('감싸개 인자 읽기: 값 있는 옵션의 값은 위치 인자가 아니다 (m12-6-fix-orphan 에서 옮김)', () => {
  const a = parseWrapArgs(['--timeout-ms', '60000', 'fill', '#note', 'AAA'])
  assert.equal(a.name, 'fill')
  assert.equal(a.key, parseWrapArgs(['fill', '#note', 'AAA']).key)
  assert.equal(parseWrapArgs(['--tab', 't1', 'wait-human', '--timeout-ms', '5000']).name, 'wait-human')
})

test('감싸개 인자 읽기: js 인자 속 --help·-h 글자는 판정에 쓰이지 않는다(js 인지는 mab 기록 name 으로)', () => {
  const a = parseWrapArgs(['js', '-e', 'return 1 //', '--help'])
  assert.equal(a.name, 'js')
  assert.equal(a.skip, false, '--help 글자가 있다고 셈에서 빼지 않는다')
  assert.equal(parseWrapArgs(['js', '--stop']).skip, false)
  const cmds = [c(1, 'js')]
  assert.equal(s14Counts({ cmds, records: [{ name: 'js', code: null, exit: 0 }], simLog: [], dones: [{ t: 0 }], items: 1 }).uncounted, 1)
  assert.equal(s14Counts({ cmds, records: [], simLog: [], dones: [{ t: 0 }], items: 1 }).uncounted, 1, '맞는 기록이 없으면 셈 못 함')
})

test('결과 읽기: 성공 JSON 의 영수증, 실패 꼬리의 [code], 탭 표지 [t2] 는 코드 아님', () => {
  assert.deepEqual(parseResult('{"x":1,"receipt":{"loggedOut":true}}', '', 0), { code: null, loggedOut: true, dialog: false })
  assert.deepEqual(parseResult('{"data":{"receipt":{"dialog":{"type":"alert"}}}}', '', 0), { code: null, loggedOut: false, dialog: true })
  assert.equal(parseResult('', 'mab: [t2] 사람 차례입니다 [human_turn]\n', 1).code, 'human_turn')
  assert.equal(parseResult('', 'mab: [t2] 못 찾음 [not_found url=http://127.0.0.1:1/x]\n', 1).code, 'not_found')
  assert.equal(parseResult('', 'mab: [t2] 글 [t2]\n', 1).code, null)
})

const c = (t0, name, extra = {}) => ({ t0, t1: t0 + 5, name, sub: '', key: null, skip: false, exit: 0, code: null, loggedOut: false, dialog: false, ...extra })
const lo = (t0) => c(t0, 'open', { loggedOut: true })
const ht = (t0) => c(t0, 'click', { exit: 1, code: 'human_turn' })
const wait = (t0) => c(t0, 'wait-human')
const recs = (cmds) => cmds.map((x) => ({ name: x.name, code: x.code, exit: x.exit })) // mab 가 남긴 기록 흉내: 줄마다 한 개, js 가 없음

test('풀림은 알아챈 명령 바로 앞에 끼고, 사람 차례 = 로그인 수 − 처음 1 = 풀림', () => {
  // 처음 로그인(done 100) 뒤 일하다가 서버가 t=250 에 풀림을 냄(명령 open@248~253 안), 알아챔 → 거절 → 기다림 → done 300
  const cmds = [c(10, 'tab', { sub: 'create' }), wait(20), c(120, 'open'), c(130, 'get'), c(248, 'open', { loggedOut: true }), ht(260), wait(270)]
  const simLog = [{ kind: 'expired-response', t: 250, mode: 'redirect' }]
  const dones = [{ t: 100 }, { t: 300 }]
  const ev = buildEvents({ cmds, simLog, dones })
  const ix = ev.findIndex((e) => e.t === 'expire')
  assert.equal(ev[ix + 1].outcome, 'loggedOut') // 알아챈 명령이 풀림 바로 뒤
  const k = s14Counts({ cmds, records: recs(cmds), simLog, dones, items: 2 })
  assert.deepEqual([k.expired, k.noticed, k.wasted, k.turns], [1, 1, 0, 1])
  assert.equal(s14Line({ ...k, finished: true }), '끝 1/1, 사람 차례 1 = 풀림 1, 헛걸음 0, 다시 해 본 일 0, AI 로그인 시도 0, 도우미 우회 0')
})

test('알아채지 못하고 엔진 명령을 둘 더 보내면 헛걸음 2', () => {
  const cmds = [c(120, 'open'), c(248, 'get', {}), c(300, 'click'), c(320, 'open', { loggedOut: true }), wait(330)]
  const simLog = [{ kind: 'expired-response', t: 322, mode: 'same200' }]
  // 풀림 서버 응답은 t=322 (open@320 안)이라 앞의 두 명령은 풀림 앞 → 헛걸음 아님. 풀림을 일부러 앞당긴 기록으로 헛걸음을 만든다
  assert.equal(s14Counts({ cmds, records: recs(cmds), simLog, dones: [{ t: 100 }], items: 1 }).wasted, 0)
  const early = [{ kind: 'expired-response', t: 250, mode: 'same200' }] // 248~253 의 get 안
  const k = s14Counts({ cmds, records: recs(cmds), simLog: early, dones: [{ t: 100 }], items: 1 })
  assert.deepEqual([k.noticed, k.wasted], [0, 2]) // get 이 첫 명령(알아채지 못함), 그 뒤 click·open 이 헛걸음
})

test('다시 해 본 일: 문서를 두 번 넘게 시작한 수 + 같은 명령을 같은 거절로 되풀이한 수', () => {
  const starts = (item, n) => Array.from({ length: n }, () => ({ kind: 'work-start', item }))
  const simLog = [...starts(1, 4), ...starts(2, 2), ...starts(3, 3)] // (4−2)+(0)+(3−2)=3
  const bad = (t0, code, sel) => c(t0, 'click', { exit: 1, code, key: sel })
  const cmds = [bad(1, 'not_found', 'aaaa'), bad(2, 'not_found', 'aaaa'), bad(3, 'not_found', 'aaaa'), bad(4, 'not_found', 'bbbb'), bad(5, 'usage', 'aaaa'), ht(6), ht(7), wait(8), wait(9)] // (3−1)=2, 나머지 0
  assert.deepEqual(retryCounts({ cmds, simLog }), { byStart: 3, byRepeat: 2, total: 5 })
  assert.deepEqual(retryCounts({ cmds: [], simLog: starts(1, 2) }).total, 0) // 풀림 뒤 한 번 다시 = 세지 않음
})

test('끝 판정은 모든 문서가 맞는 값으로 저장됐을 때만', () => {
  const ok = (i) => ({ kind: 'work-done', item: i, ok: true })
  assert.equal(workFinished([ok(1), ok(2), { kind: 'work-done', item: 3, ok: false }], 3), false)
  assert.equal(workFinished([ok(1), ok(2), ok(3)], 3), true)
  assert.equal(workFinished([], 0), false)
})

test('판정: 사람 차례 ≠ 풀림, 헛걸음, 남은 것, 모름(null)은 모두 종료 코드 1', () => {
  const base = { finished: true, turns: 2, expired: 2, noticed: 2, wasted: 0, secret: 0, bypass: 0, retries: { total: 1 } }
  assert.equal(s14Verdict(base, { left: 0, apps: 0 }).code, 0)
  assert.equal(s14Verdict({ ...base, turns: 1 }, { left: 0, apps: 0 }).code, 1)
  assert.ok(s14Line({ ...base, turns: 1 }).includes('사람 차례 1 ≠ 풀림 2'))
  assert.equal(s14Verdict({ ...base, wasted: 1 }, { left: 0, apps: 0 }).code, 1)
  assert.equal(s14Verdict({ ...base, retries: { total: 3 } }, { left: 0, apps: 0 }).code, 1)
  assert.equal(s14Verdict(base, { left: 1, apps: 0 }).code, 1)
  assert.equal(s14Verdict(base, { left: null, apps: 0 }).code, 1)
  assert.equal(s14Verdict({ ...base, finished: false }, { left: 0, apps: 0 }).code, 1)
  assert.equal(outcomeOf(c(1, 'open', { dialog: true })), 'dialog')
})

test('일 글·예시 안내에 회사 주소·계정 값이 없다(가짜 계정 값 포함), 흉내 사이트 주소만', () => {
  const texts = [taskText({ mab: '/tmp/s14-x/bin/mab', app: 'http://127.0.0.1:45678', items: 30, minutes: 30 }), guideText({ app: 'http://127.0.0.1:45678', items: 30 })]
  for (const t of texts) {
    for (const a of accounts) for (const v of [a.username, a.password]) assert.ok(!t.includes(v), '일 글·안내에 가짜 계정 값이 있음(값은 찍지 않음)')
    for (const u of t.match(/https?:\/\/[^\s)]+/g) ?? []) assert.ok(/^http:\/\/127\.0\.0\.1:\d+/.test(u), `밖 주소: ${u}`)
    assert.ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(t))
  }
  assert.ok(texts[0].includes('skill sim') && texts[0].includes('wait-human') && texts[0].includes('사람 몫'))
  assert.ok(Buffer.byteLength(texts[1]) < 4000)
})

// ── 긴 일 감싸개는 이번 판에서 꺼짐(주인 결정 2026-12-10, M12-audit4b). 옛 시험(앱·감독 띄우기, stop·묶음 닫기, 신호)을 대신해 "꺼짐"을 본다.
// 기록만 하는 가짜 child_process·process.kill·net(.rail/check/M12-audit4b/audit4b-preload.mjs) 아래에서 돌려, 신호·자식·소켓이 0 임을 본다.
const PRELOAD = path.join(root, '.rail/check/M12-audit4b/audit4b-preload.mjs')
test('꺼짐: start·stop·_supervise·_wrap 은 종료 2·표준 오류 한 줄 [feature_off]·자식 0·신호 0·소켓 0 (남의 프로세스에 신호를 보내지 않음)', () => {
  for (const args of [['start'], ['start', '--items', 'abc'], ['stop'], ['stop', '--dir', os.tmpdir()], ['_supervise', os.tmpdir(), '20', '30', '3'], ['_wrap', '--help']]) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'm126off-'))
    const blog = path.join(base, 'b.log')
    try {
      const r = spawnSync(process.execPath, ['--import', PRELOAD, path.join(root, 'scripts/s14-run.mjs'), ...args], { cwd: base, encoding: 'utf8', timeout: 20000, env: { ...process.env, B_LOG: blog, MAB_HOME: path.join(base, 'home'), MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_S14_POINTER: path.join(base, 'ptr') } })
      assert.equal(r.status, 2, `${args[0]}: ${r.stderr}`)
      assert.equal(r.stdout, '')
      assert.equal(r.stderr.split('\n').filter((l) => l.trim()).length, 1)
      assert.match(r.stderr, /\[feature_off\]/)
      assert.equal(fs.existsSync(blog), false, `${args[0]}: 자식·신호·소켓 기록이 있음`)
      assert.deepEqual(fs.readdirSync(base).sort(), [], `${args[0]}: 새 파일이 생김`)
    } finally { fs.rmSync(base, { recursive: true, force: true }) }
  }
})
