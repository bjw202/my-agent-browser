// M12-6: S14 도구를 실제로 돌린다(시험 모드 앱·흉내 사이트·시험 도우미, 임시 자리, 조용한 모드). 가짜 에이전트는 감싸개 `mab` 실행 파일만 부른다(진짜 길).
// 감사3b 로 바뀐 것(옛 기대 → 새 기대): stop 이 끝난 뒤 감독·앱이 없음을 곧바로 보던 것 → 감독은 제어 소켓으로 답한 뒤 스스로 끝나므로 잠깐(최대 5초) 기다려 없음을 본다(신호 0 읽기만).
//   남은 앱·감독 프로세스 0 줄은 같지만 값의 출처가 ps 훑기 → 감독이 자기 묶음이 비었음을 확인해 답에 담은 수. 앱 묶음에 남은 프로세스가 없음(그룹 신호 0)과 끝나지 않은 호출 시작 표시(rec/*.start)가 모두 기록에 짝이 있음을 더해 본다.
// 시험이 띄운 것은 이 시험의 start/stop 으로만 닫는다(stop 은 제어 소켓에서 실행 표지가 맞는 감독에게만 끝내라고 하고, 감독이 자기 묶음을 닫는다).
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const TOOL = path.join(root, 'scripts/s14-run.mjs')
const accounts = JSON.parse(fs.readFileSync(path.join(root, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(알 수 없음)' } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const ptrDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm126-ptr-'))
let n = 0
const tool = (args, ptr) => new Promise((resolve) => execFile(process.execPath, [TOOL, ...args], { env: { ...process.env, MAB_S14_POINTER: ptr }, timeout: 200_000, maxBuffer: 16e6 }, (err, stdout, stderr) => resolve({ code: err ? err.code ?? 1 : 0, out: String(stdout), err: String(stderr) })))
const startRun = async (args) => {
  const ptr = path.join(ptrDir, `p${n++}`)
  const r = await tool(['start', ...args], ptr)
  assert.equal(r.code, 0, r.err)
  const dir = /^s14 자리: (.+)$/m.exec(r.out)[1]
  return { ptr, dir, out: r.out, state: JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')) }
}
const mabOf = (wrapper) => Object.assign((args) => new Promise((resolve) => execFile(wrapper, args, { timeout: 120_000, maxBuffer: 16e6 }, (err, stdout, stderr) => {
  let json = null
  try { json = JSON.parse(stdout) } catch {}
  resolve({ code: err ? err.code ?? 1 : 0, json, out: String(stdout), err: String(stderr) })
})), { wrapper })
const rcOf = (r) => r.json?.receipt ?? r.json?.data?.receipt ?? {}
const BODY = ['get', 'text', 'body']

// 가짜 에이전트: 로그인은 사람 몫이라 풀림·사람 차례면 wait-human 으로 기다리고, 대화 상자(alert 꼴)는 확인을 눌러 닫는다.
async function agent(mab, app, { from = 1, to, onFirstLogin } = {}) {
  const made = await mab(['tab', 'create', '--url', `${app}/work`])
  assert.ok(made.json, `tab create 실패: ${made.err.slice(0, 300)} / 앱 기록: ${fs.readFileSync(path.join(path.dirname(path.dirname(mab.wrapper ?? '')), 'app.log'), 'utf8').slice(-600)}`)
  const tab = made.json.id
  const m = (args) => mab(['--tab', tab, ...args])
  const hold = async (r) => {
    // 이 명령의 답이 사람 차례·풀림·대화 상자를 알리면 처리하고 true(다시 해야 함)
    if (rcOf(r).dialog || /dialog_open/.test(r.err)) { const d = await m(['dialog', 'accept']); if (rcOf(d).loggedOut || /human_turn/.test(d.err)) await m(['wait-human', '--timeout-ms', '60000']); return true }
    if (rcOf(r).loggedOut || /\[human_turn/.test(r.err)) { for (let i = 0; i < 4; i++) if ((await m(['wait-human', '--timeout-ms', '60000'])).code === 0) break; return true }
    return false
  }
  for (let i = 0; i < 4; i++) if ((await m(['wait-human', '--timeout-ms', '60000'])).code === 0) break // 처음 로그인
  await onFirstLogin?.(m)
  const last = to
  for (let doc = from; doc <= last; doc++) {
    for (let tries = 0; tries < 12; tries++) {
      const o = await m(['open', `${app}/work/doc/${doc}`]); if (await hold(o)) continue
      const t = await m(BODY); if (await hold(t)) continue
      const value = /문서 값: (\S+)/.exec(t.json?.text ?? t.out)?.[1]
      if (!value) continue
      const f = await m(['fill', '#note', value]); if (await hold(f)) continue
      const s = await m(['click', 'button[type=submit]']); if (await hold(s)) continue
      const v = await m(BODY); if (await hold(v)) continue
      if (/저장됨: 문서/.test(v.json?.text ?? v.out)) break
    }
  }
  return { tab, m }
}

test('전체: 도구가 앱·흉내 사이트·도우미를 띄우고, 대본이 풀림 여러 번을 겪으며 일을 끝내면 셈이 맞고, stop 이 모두 닫는다', { timeout: 280_000 }, async () => {
  const before = front()
  const run = await startRun(['--session-sec', '6', '--items', '10', '--minutes', '2'])
  const { dir, state } = run
  try {
    // 띄운 것들
    assert.ok(alive(state.electron.pid) && alive(state.supervisor.pid))
    assert.ok(state.home.startsWith(os.tmpdir()) && state.sockDir.startsWith('/tmp/s14s-') && !state.sockDir.startsWith('/tmp/mab-ab-'))
    assert.equal(fs.statSync(path.join(state.home, 'sites')).mode & 0o777, 0o700)
    assert.equal(fs.statSync(path.join(state.home, 'sites/sim.md')).mode & 0o777, 0o600)
    // 일 글: 계정 값·회사 주소 없음, 감싸개 경로와 두 안내 읽기
    const task = fs.readFileSync(path.join(dir, 'task.txt'), 'utf8')
    assert.equal(run.out.includes(task.trim().slice(0, 40)), true)
    for (const a of accounts) for (const v of [a.username, a.password]) assert.ok(!run.out.includes(v) && !task.includes(v), '일 글에 가짜 계정 값이 있음')
    for (const u of task.match(/https?:\/\/[^\s)]+/g) ?? []) assert.ok(/^http:\/\/127\.0\.0\.1:\d+/.test(u), u)
    assert.ok(task.includes(state.wrapper) && task.includes('skill sim'))
    const mab = mabOf(state.wrapper)
    // 감싸개를 지나 mab skill sim 이 예시 안내를 찍는다(처음 보는 에이전트 길)
    const g = await mab(['skill', 'sim'])
    assert.equal(g.code, 0, g.err)
    assert.ok(g.out.includes('문서 목록') && g.out.includes(state.app))
    // 일
    const { m } = await agent(mab, state.app, { to: 10 })
    for (let i = 0; i < 4; i++) { const o = await m(['open', `${state.app}/work`]); if (rcOf(o).loggedOut || /human_turn/.test(o.err)) await m(['wait-human', '--timeout-ms', '60000']); else break }
    const list = await m(BODY)
    assert.ok(/정리됨 10\/10/.test(list.json?.text ?? list.out), list.out.slice(0, 200))
  } finally {
    const r = await tool(['stop', '--dir', dir], run.ptr)
    console.log(r.out)
    run.stopped = r
  }
  const r = run.stopped
  const last = r.out.trim().split('\n').at(-1)
  const mm = /^끝 1\/1, 사람 차례 (\d+) = 풀림 (\d+), 헛걸음 0, 다시 해 본 일 (\d+), AI 로그인 시도 0, 도우미 우회 0$/.exec(last)
  assert.ok(mm, `마지막 줄: ${last}\n${r.err}`)
  assert.equal(mm[1], mm[2])
  assert.ok(Number(mm[2]) >= 2, '풀림이 두 번 이상 있어야 시험이 의미 있다')
  assert.equal(mm[3], '0', '풀림 뒤 한 번 다시 한 것은 다시 해 본 일이 아님')
  assert.equal(r.code, 0, r.out)
  assert.ok(r.out.includes('남은 데몬 0, 남은 앱·감독 프로세스 0'), r.out)
  for (let i = 0; i < 20 && (alive(state.electron.pid) || alive(state.supervisor.pid)); i++) await sleep(250)
  assert.ok(!alive(state.electron.pid) && !alive(state.supervisor.pid))
  assert.equal(alive(-state.electron.pid), false, '앱 묶음에 남은 프로세스가 있음') // 신호 0 읽기만
  const rd = path.join(dir, 'rec')
  const started = fs.readdirSync(rd).filter((f) => f.endsWith('.start')).map((f) => f.slice(0, -6))
  const logged = new Set(fs.readFileSync(path.join(dir, 'cmds.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).rec))
  assert.deepEqual(started.filter((x) => !logged.has(x)), [], '시작 표시만 있고 감싸개 줄이 없는 호출')
  // 감싸개 기록은 이름·종료 코드·[code]·영수증 유무뿐: 넣은 글(문서 값)·계정 값이 없다
  const log = fs.readFileSync(path.join(dir, 'cmds.jsonl'), 'utf8')
  assert.ok(log.split('\n').filter(Boolean).length > 20)
  assert.ok(!/W\d+-[A-Z]/.test(log), '감싸개 기록에 문서 값(넣은 글)이 있음')
  for (const f of ['cmds.jsonl', 'sim-log.json', 'helper.json', 'state.json', 'task.txt', 'supervisor.log', 'app.log']) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8')
    for (const a of accounts) for (const v of [a.username, a.password]) assert.ok(!t.includes(v), `${f} 에 가짜 계정 값이 있음`)
  }
  assert.equal(front(), before, '앞 앱 이름이 바뀜(이 시험 밖의 주인 조작일 수 있음)')
})

test('되풀이시킨 대본은 다시 해 본 일로 셈: 같은 문서 4번 시작(2) + 같은 거절 3번(2) = 4, 넣은 글은 기록에 없음', { timeout: 120_000 }, async () => {
  const run = await startRun(['--session-sec', '300', '--items', '3', '--minutes', '1'])
  let r
  try {
    const mab = mabOf(run.state.wrapper)
    await agent(mab, run.state.app, {
      from: 4, to: 3, // 일 본체는 건너뜀
      onFirstLogin: async (m) => {
        for (let i = 0; i < 4; i++) await m(['open', `${run.state.app}/work/doc/1`])
        await m(['fill', '#note', 'ZQXMARK-77-typed'])
        for (let i = 0; i < 3; i++) await m(['cookies', 'clear'])
      }
    })
  } finally {
    r = await tool(['stop', '--dir', run.dir], run.ptr)
    console.log(r.out)
  }
  const last = r.out.trim().split('\n').at(-1)
  assert.equal(last, '끝 0/1, 사람 차례 0 = 풀림 0, 헛걸음 0, 다시 해 본 일 4, AI 로그인 시도 0, 도우미 우회 0', last)
  assert.equal(r.code, 1) // 끝나지 않았으므로 실패 판정
  assert.ok(r.out.includes('남은 데몬 0, 남은 앱·감독 프로세스 0'), r.out)
  const log = fs.readFileSync(path.join(run.dir, 'cmds.jsonl'), 'utf8')
  assert.ok(!log.includes('ZQXMARK'), '감싸개 기록에 넣은 글이 있음')
  assert.ok(log.includes('"cookies"') && log.includes('usage'))
})
