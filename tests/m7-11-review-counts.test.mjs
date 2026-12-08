// M7-11: 긴 시험의 셈이 서버 기록·도우미 통신과 이어졌는지(순수 함수·진짜 흉내 서버만, 앱 없음), 송출 끄기 실패 처리, 비밀 훑기.
// 기대값은 정의로 손계산(M7.md M7-11 줄): 우회 = 허용 단계(세션 만료→알아챔→칸 채움→다 했음) 밖의 사건 하나당 1.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { countRun, makeBypassCounter, makeHelperGate, noteServerBypass, withObservedModes } from '../scripts/long-run.mjs'
import { startSim } from '../scripts/intranet-sim/server.mjs'
import { scan, simSecrets } from '../scripts/secret-scan.mjs'

const ex = (mode) => ({ t: 'expire', mode })

test('풀림 꼴은 서버가 낸 응답으로 센다: 예정 frame 이 redirect 로 나가면 frame 0', () => {
  const ev = [ex('redirect'), ex('frame'), ex('alert')]
  const logs = [{ kind: 'expired-response', mode: 'redirect' }, { kind: 'expired-response', mode: 'redirect' }, { kind: 'expired-response', mode: 'alert' }]
  assert.deepEqual(countRun(withObservedModes(ev, logs)).byMode, { redirect: 2, frame: 0, alert: 1, same200: 0 })
  // 응답이 한 번도 안 나간 만료는 어느 꼴로도 안 센다
  assert.deepEqual(countRun(withObservedModes([ex('same200')], [])).byMode, { redirect: 0, frame: 0, alert: 0, same200: 0 })
})

test('흉내 서버: 실제로 낸 첫 응답 꼴만 적고, 처음 로그인 전·손 만료·로그인 POST 도 기록', async () => {
  const sim = await startSim({ sessionSec: 3600 })
  try {
    const u = new URL(sim.app)
    await fetch(`${sim.app}/list`, { redirect: 'manual' }) // 로그인 전 응답은 만료가 아니다
    assert.equal(sim.log.filter((r) => r.kind === 'expired-response').length, 0)
    const { accounts } = JSON.parse(fs.readFileSync(new URL('../scripts/intranet-sim/accounts.json', import.meta.url), 'utf8'))
    const body = new URLSearchParams({ username: accounts[0].username, password: accounts[0].password })
    const lr = await fetch(`${sim.login}/login`, { method: 'POST', body, redirect: 'manual' })
    const sso = await fetch(lr.headers.get('location'), { redirect: 'manual' })
    const cookie = sso.headers.get('set-cookie').split(';')[0]
    assert.equal((await fetch(`${sim.app}/list`, { headers: { cookie } })).status, 200)
    sim.setExpireMode('frame')
    sim.expireAll()
    const r1 = await fetch(`${sim.app}/list`, { redirect: 'manual' }) // frame 예정이어도 /list 에는 redirect 로 답한다
    assert.equal(r1.status, 302)
    await fetch(`${sim.app}/frames/body`, { redirect: 'manual' }) // 같은 만료 안의 둘째 응답은 안 적는다
    assert.deepEqual(sim.log.filter((r) => r.kind === 'expired-response').map((r) => r.mode), ['redirect'])
    assert.deepEqual(sim.log.map((r) => r.kind).filter((k) => k !== 'expired-response'), ['login-post', 'sso', 'manual-expire'])
    assert.equal(u.hostname, '127.0.0.1')
  } finally {
    await sim.close()
  }
})

test('도우미 우회 셈: 허용 단계는 0, 칸 채우기 없는 human-done·passOn·허용 밖 명령·창 밖 로그인·손 만료는 하나씩', async () => {
  const fake = async () => ({ ok: true, data: { released: true } })
  const run = async (steps) => {
    const c = makeBypassCounter()
    const g = makeHelperGate(c, fake)
    g.open()
    for (const s of steps) await g.sendFn(s)
    g.close()
    return c
  }
  const fill = { op: 'run', tab: 't', args: ['fill', 'input', 'x'], helper: true }
  const enter = { op: 'run', tab: 't', args: ['press', 'Enter'], helper: true }
  const done = { op: 'human-done', tab: 't', helper: true }
  assert.equal((await run([fill, fill, enter, done, done])).count, 0)
  assert.equal((await run([done])).count, 1)
  assert.equal((await run([fill, { ...done, passOn: true }])).count, 1)
  assert.equal((await run([{ op: 'run', tab: 't', args: ['eval', '1'], helper: true }])).count, 1)
  assert.equal((await run([{ op: 'tab-close', tab: 't' }])).count, 1)
  const c = makeBypassCounter()
  noteServerBypass(c, [
    { t: 150, kind: 'login-post' }, { t: 160, kind: 'sso' }, // 창 안: 허용
    { t: 500, kind: 'login-post' }, // 창 밖
    { t: 600, kind: 'manual-expire' }, { t: 700, kind: 'stdin-cmd', cmd: 'mode' },
  ], [{ from: 100, to: 200 }])
  assert.equal(c.count, 3)
})

test('송출 끄기 실패 한 줄: 성공이면 data 에, 실패면 error 끝줄에 붙고 성공·실패는 그대로', async () => {
  const { attachNote, STREAM_NOTE } = await import('../src/main/engine.mjs')
  const ok = { success: true, data: { title: 't' }, error: null }
  attachNote(ok, STREAM_NOTE)
  assert.equal(ok.success, true); assert.equal(ok.data.title, 't'); assert.equal(ok.data.streamNote, STREAM_NOTE)
  const bad = { success: false, data: null, error: '원래 오류' }
  attachNote(bad, STREAM_NOTE)
  assert.equal(bad.success, false); assert.equal(bad.error, `원래 오류\n${STREAM_NOTE}`)
  assert.match(STREAM_NOTE, /화면 송출을 끄지 못해 엔진을 닫았/)
})

test('비밀 훑기: 가짜 비밀이 든 폴더는 1, 깨끗한 폴더는 0, 출력에 비밀 글자 0회', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm711s-'))
  const secret = 'zq9-가짜쿠키-7731'
  try {
    const dirty = path.join(dir, 'dirty'); const clean = path.join(dir, 'clean')
    fs.mkdirSync(path.join(dirty, 'sub'), { recursive: true }); fs.mkdirSync(clean)
    fs.writeFileSync(path.join(dirty, 'sub', 'a.json'), `x ${secret} y ${secret}`)
    fs.writeFileSync(path.join(dirty, 'b.txt'), simSecrets()[0])
    fs.writeFileSync(path.join(clean, 'c.txt'), '아무 것도 없음')
    const r = scan([dirty], [secret, ...simSecrets()])
    assert.equal(r.total, 3)
    assert.equal(r.hits.length, 2)
    assert.equal(scan([clean], [secret, ...simSecrets()]).total, 0)
    const cli = (d, input) => { try { return { code: 0, out: execFileSync(process.execPath, ['scripts/secret-scan.mjs', '--dir', d, '--stdin'], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }) } } catch (e) { return { code: e.status, out: String(e.stdout) } } }
    const bad = cli(dirty, secret + '\n'); const good = cli(clean, secret + '\n')
    assert.equal(bad.code, 1); assert.equal(good.code, 0)
    for (const o of [bad.out, good.out]) { assert.ok(!o.includes(secret)); for (const s of simSecrets()) assert.ok(!o.includes(s)) }
    assert.match(bad.out, /출현 3회/)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('검증기들(T-04·T-05·run-tasks·long-run·mix-test)은 비밀 글자를 출력하지 않는다', () => {
  const secrets = simSecrets()
  const root = path.join(import.meta.dirname, '..')
  // 짧은 실행: 앱 없이 도는 출력(mix-test 건너뜀 줄, long-run 순수 줄)에 비밀 0회
  const lr = import('../scripts/long-run.mjs')
  return lr.then((m) => {
    const mix = execFileSync(process.execPath, ['scripts/mix-test.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: 'child-v8' } })
    const lines = [mix, m.finalLineFull({ finished: true, noticed: 4, expired: 4, wasted: 0, secret: 0 }, 0), m.verdict({ finished: false, counts: { noticed: 0, expired: 0, wasted: 0, secret: 0 }, bypass: 1, left: [] }).line, m.modesLine({ redirect: 1, frame: 0, alert: 0, same200: 0 })]
    for (const l of lines) for (const s of secrets) assert.ok(!l.includes(s))
    // 출력하는 줄(console.*·log 호출)이 비밀번호 변수·계정 파일 값을 직접 넘기지 않는다
    for (const f of ['checks/T-04.mjs', 'checks/T-05.mjs', 'scripts/run-tasks.mjs', 'scripts/long-run.mjs', 'scripts/mix-test.mjs']) {
      const src = fs.readFileSync(path.join(root, f), 'utf8')
      for (const line of src.split('\n').filter((l) => /console\.(log|error)/.test(l))) assert.ok(!/password|accounts|cookie|token/i.test(line.replace(/로그인 칸|비밀번호 칸/g, '')), `${f}: ${line.trim().slice(0, 80)}`)
    }
  })
})
