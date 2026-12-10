// M12-6 확인(감사3b 로 새 설계): 감독이 시작 도중 끊기거나 start 가 못 뜨면 띄운 앱이 고아로 남지 않는다.
// 옛 기대 → 새 기대:
//   ① (감독에 SIGTERM, pgrep 으로 자손·표지 앱을 골라 남은 것이 없음) → 이 시험이 spawnGroup 으로 띄운 감독 묶음에 closeOwned(SIGTERM→유예)를 하면 감독이 자기 앱 묶음을 닫아, state.json 의 앱 pid(감독이 적음)가 없어진다. pgrep·ps·표지로 앱을 고르지 않는다.
//   ④ (start 가 못 뜨면 소켓 폴더·임시 자리·포인터를 지우고 표지 앱이 남지 않음) → 같음, 단 지우기는 start 가 감독 묶음이 비었음을 확인한 뒤에만이고, 못 뜬 start 가 띄웠던 앱 pid(진행 중 state.json 에서 읽음)는 지워진 뒤 없다.
// 진짜 Electron: 임시 MAB_HOME·짧은 /tmp 소켓 폴더·MAB_TEST_MODE=1·MAB_QUIET=1 로 짧게 띄우고, 앞 앱 이름을 시작·끝에 견준다.
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { parseStartOpts, parseWrapArgs, spawnGroup } from '../scripts/s14-run.mjs'
import { closeOwned } from './helpers/orphan-targets.mjs'
const root = path.resolve(import.meta.dirname, '..')
// 앱을 띄우는 시험: 임시 MAB_HOME·시험 표지(start 가 자기 임시 자리로 다시 정한다)
const SAFE = { MAB_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'm126f-home-')), MAB_TEST_MODE: '1', MAB_QUIET: '1' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(알 수 없음)' } }
const aliveCheck = (p) => { try { process.kill(p, 0); return true } catch { return false } } // 읽기만(신호 0): 앞서 이 시험의 감독이 적어 둔 pid 가 없어졌는지 단언하는 데만 쓴다. 신호를 보내 닫는 데는 쓰지 않는다.
const readState = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')) } catch { return null } }

test('감독 묶음이 시작 도중 SIGTERM(closeOwned)을 받아도 감독이 띄운 앱이 남지 않는다', { timeout: 90_000 }, async () => {
  const beforeFront = front()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm126o-'))
  const home = path.join(dir, 'home'); fs.mkdirSync(home, { mode: 0o700 })
  const sockDir = fs.mkdtempSync('/tmp/s14s-')
  const runId = crypto.randomBytes(16).toString('hex')
  const env = { ...process.env, MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sockDir, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_S14_RUN: runId }
  delete env.MAB_CMD_RECORD
  const sup = spawnGroup(process.execPath, [path.join(root, 'scripts/s14-run.mjs'), '_supervise', dir, '30', '1', '2'], { env, stdio: 'ignore' })
  let electronPid = 0
  let closed = false
  try {
    for (let i = 0; i < 300 && !electronPid; i++) { await sleep(100); electronPid = readState(dir)?.electron?.pid ?? 0 } // 감독이 앱을 띄운 직후 적는다(준비 전일 수 있음 = 시작 도중)
    assert.ok(electronPid > 0, '감독이 앱을 띄우지 않음')
    assert.equal(readState(dir)?.runId, runId, '감독이 적은 실행 표지가 이 시험이 준 것과 다름')
    closed = await closeOwned([sup], { graceMs: 40_000 }) // 감독 묶음에 SIGTERM → 감독이 자기 앱·도우미 묶음을 닫고 끝남
    assert.equal(closed, true, '감독 묶음이 비었음을 확인하지 못함')
    for (let i = 0; i < 40 && aliveCheck(electronPid); i++) await sleep(250)
    assert.equal(aliveCheck(electronPid), false, `감독이 죽은 뒤 앱(pid ${electronPid})이 고아로 남음(이 시험 정리 도구로는 앱을 닫지 못함: 손으로 확인 필요)`)
    assert.equal(aliveCheck(-electronPid), false, '앱 묶음에 남은 프로세스가 있음')
  } finally {
    await closeOwned([sup], { graceMs: 5000 }) // 이미 닫혔으면 바로 true
    if (!electronPid || !aliveCheck(electronPid)) for (const d of [dir, sockDir]) { try { fs.rmSync(d, { recursive: true, force: true }) } catch {} }
  }
  assert.equal(front(), beforeFront, '앞 앱 이름이 바뀜(이 시험 밖의 주인 조작일 수 있음)')
})

test('start 옵션: 숫자가 아니거나 범위 밖이면 한 줄 오류(NaN 없음), 정상값은 통과', () => {
  for (const bad of [['--items', 'abc'], ['--session-sec', 'x'], ['--minutes', 'NaN'], ['--items', '0'], ['--items', '201'], ['--items', '2.5'], ['--minutes', '0'], ['--items']]) {
    const r = parseStartOpts(bad)
    assert.ok(r.err && !r.err.includes('\n'), `거절돼야 함: ${bad.join(' ')}`)
  }
  assert.deepEqual(parseStartOpts([]), { sessionSec: 300, minutes: 30, items: 30 })
  assert.deepEqual(parseStartOpts(['--items', '2', '--session-sec', '30']), { sessionSec: 30, minutes: 30, items: 2 })
  const out = spawnSync(process.execPath, [path.join(root, 'scripts/s14-run.mjs'), 'start', '--items', 'abc'], { encoding: 'utf8', env: { ...process.env, ...SAFE, MAB_S14_POINTER: path.join(os.tmpdir(), 'm126f-never') } })
  assert.equal(out.status, 2)
  assert.ok(!/NaN/.test(out.stdout + out.stderr))
})

test('감싸개 인자 나누기: 값 있는 옵션의 값은 위치 인자가 아니다', () => {
  const a = parseWrapArgs(['--timeout-ms', '60000', 'fill', '#note', 'AAA'])
  assert.equal(a.name, 'fill')
  assert.equal(a.key, parseWrapArgs(['fill', '#note', 'AAA']).key)
  assert.equal(parseWrapArgs(['--tab', 't1', 'wait-human', '--timeout-ms', '5000']).name, 'wait-human')
})

test('start 가 시간 안에 못 뜨면 감독 묶음이 비었음을 확인한 뒤 소켓 폴더·임시 자리·포인터 파일을 지우고, 띄웠던 앱은 남지 않는다', { timeout: 120_000 }, async () => {
  const beforeFront = front()
  const ptr = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'm126f-')), 'ptr')
  const socks = () => new Set(fs.readdirSync('/tmp').filter((n) => n.startsWith('s14s-')))
  const beforeSocks = socks()
  // start 를 이 시험의 자식으로 돌리며(끝나면 알림 받음) 진행 중 state.json 에서 감독이 적은 앱 pid 를 읽어 둔다. 너무 일찍 포기하면 앱이 안 떠 있어도 통과하므로 앱은 약 0.05초 뒤 뜨고 준비는 약 1초 뒤라 대기 0.5초로 포기하게 한다.
  const child = spawn(process.execPath, [path.join(root, 'scripts/s14-run.mjs'), 'start', '--session-sec', '30', '--items', '2'], { env: { ...process.env, ...SAFE, MAB_S14_POINTER: ptr, MAB_S14_START_WAIT_MS: '500' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''; child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d))
  const exited = new Promise((r) => child.on('close', (c) => r(c)))
  let electronPid = 0; let dir = ''
  try {
    for (let i = 0; i < 2400 && child.exitCode === null; i++) {
      await sleep(25)
      if (!dir && fs.existsSync(ptr)) dir = fs.readFileSync(ptr, 'utf8').trim()
      if (dir && !electronPid) electronPid = readState(dir)?.electron?.pid ?? 0
    }
    const code = await exited
    assert.equal(code, 1, out) // 0 이면 0.5초 안에 앱이 준비돼 버린 것(그 경우 아래 stop 으로 닫는다)
    assert.ok(electronPid > 0, `포기 전에 감독이 앱을 띄운 것을 못 봄(이 시험이 의미 없음): ${out}`)
    assert.ok(dir && !fs.existsSync(dir), `임시 자리가 남음: ${out}`)
    assert.ok(!fs.existsSync(ptr), '포인터 파일이 남음')
    assert.deepEqual([...socks()].filter((n) => !beforeSocks.has(n)), [], '소켓 폴더가 남음')
    assert.ok(/실행 표지: MAB_S14_RUN=[0-9a-f]{32,}/.test(out), '실행 표지를 알려야 함')
    assert.ok(!out.includes('확인하지 못해'), out)
    for (let i = 0; i < 40 && aliveCheck(electronPid); i++) await sleep(250)
    assert.equal(aliveCheck(electronPid), false, `start 가 포기한 뒤 앱(pid ${electronPid})이 남음(손으로 확인 필요)`)
  } finally {
    if (child.exitCode === null) { try { child.kill('SIGTERM') } catch {} } // 이 시험이 띄운 start 만
    if (fs.existsSync(ptr)) { // 0 으로 끝나(준비돼 버림) 감독이 남은 경우: stop 으로 정식 종료
      spawnSync(process.execPath, [path.join(root, 'scripts/s14-run.mjs'), 'stop'], { env: { ...process.env, ...SAFE, MAB_S14_POINTER: ptr }, timeout: 100_000 })
    }
  }
  assert.equal(front(), beforeFront, '앞 앱 이름이 바뀜(이 시험 밖의 주인 조작일 수 있음)')
})
