// M12 감사8 must 1 재현(실제 실행): `node scripts/long-run.mjs` 가 임시 앱 조건에서 셈 단계까지 도는가.
// 배경: long-run.mjs main() 이 captureRunDir() 를 그 안에서 쓰는 const { engineSocketDirChecked, readEngineRunDir }·let runDir 선언보다 먼저 불러
//   선언 전 사용 오류(ReferenceError)로 죽는다(감사7 고침 6cb47c8 의 회귀). 지금 코드에서는 ①②③ 이 실패해야 한다.
// 임시 MAB_HOME·짧은 MAB_ENGINE_SOCKET_DIR(/tmp/a8-…)·MAB_TEST_MODE=1·MAB_QUIET=1, HOME 안 바꿈. 내 손잡이(spawn 객체)로만 닫는다(이름 찾기·ps·pkill 없음).
// 앞 앱 이름은 시작 전·중·후에 읽기만 한다. 주인 폴더 /tmp/mab-ab-<uid> 는 stat 읽기만.
// 짧게 끝나는 값: --minutes 0 (한 바퀴만 돈다: laps===0 이면 한 번은 돈다) --session-sec 20. 시간 한도 5분.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { before } from 'node:test'
import { cleanupOwn } from '../../../tests/helpers/own-procs.mjs'
import { Engine } from '../../../src/main/engine.mjs'

const repo = path.resolve(import.meta.dirname, '../../..')
const uid = process.getuid?.() ?? 'u'
const ownerDir = `/tmp/mab-ab-${uid}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref()) // 남은 타이머가 시험 프로세스를 붙잡지 않게
const made = []
const fronts = []
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8', timeout: 5000 }).trim() } catch { return '(읽지 못함)' } }
const ownerStat = () => { try { const s = fs.statSync(ownerDir); return `${s.ino}:${s.mode}:${s.mtimeMs}` } catch { return 'none' } }
const ownerBefore = ownerStat()
const LIMIT_MS = 5 * 60_000

test.after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true })
  console.log(`# 앞 앱 이름: ${fronts.join(' | ')}`)
  console.log(`# 주인 폴더 stat 앞=${ownerBefore} 뒤=${ownerStat()}`)
  assert.equal(ownerStat(), ownerBefore, '주인 폴더가 달라졌다')
})

let obs
before(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'a8-h-'))
  const base = fs.mkdtempSync('/tmp/a8-')
  made.push(home, base)
  if (base.startsWith('/tmp/mab-ab-')) throw new Error('기본 엔진 소켓 폴더 금지')
  const env = { ...process.env, MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: base, MAB_TEST_MODE: '1', MAB_QUIET: '1' }
  fronts.push(`시작 전 ${front()}`)
  const t0 = Date.now()
  const app = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let appLog = ''
  app.stdout.on('data', (d) => (appLog += d)); app.stderr.on('data', (d) => (appLog += d))
  const appExited = new Promise((res) => app.once('exit', res))
  obs = { error: null, out: '', err: '', code: null, signal: null, timedOut: false, ms: 0 }
  let child = null
  try {
    for (let i = 0; i < 80 && !appLog.includes('준비됨') && app.exitCode === null; i++) await sleep(250)
    if (!appLog.includes('준비됨')) throw new Error(`앱이 준비되지 않음: ${appLog.slice(0, 300)}`)
    fronts.push(`앱 뜬 뒤 ${front()}`)
    child = spawn(process.execPath, ['scripts/long-run.mjs', '--minutes', '0', '--session-sec', '20'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (d) => (obs.out += d)); child.stderr.on('data', (d) => (obs.err += d))
    const childExit = new Promise((res) => child.once('exit', (code, signal) => res({ code, signal })))
    const r = await Promise.race([childExit, sleep(LIMIT_MS).then(() => null)])
    if (r) { obs.code = r.code; obs.signal = r.signal } else { obs.timedOut = true; child.kill('SIGTERM'); await Promise.race([childExit, sleep(5000)]) }
    fronts.push(`실행기 도는 중/끝 ${front()}`)
  } catch (e) { obs.error = `시험 도우미 예외: ${e?.message}` }
  finally {
    if (child && child.exitCode === null && child.signalCode === null) cleanupOwn(child)
    app.kill('SIGTERM') // 내 손잡이로만 정상 종료 요청
    const ended = await Promise.race([appExited.then(() => true), sleep(25000).then(() => false)])
    if (!ended) { cleanupOwn(app); await Promise.race([appExited, sleep(3000)]); await new Engine({ home, socketDir: base, runId: 'a8' }).sweep().catch(() => {}) }
    obs.ms = Date.now() - t0
    fronts.push(`끝난 뒤 ${front()}`)
    console.log(`# 실행기: code=${obs.code} signal=${obs.signal} 시간초과=${obs.timedOut} ${obs.ms}ms`)
    console.log(`# 실행기 표준 출력 끝: ${obs.out.slice(-600).replace(/\n/g, ' ⏎ ')}`)
    console.log(`# 실행기 표준 오류 앞: ${obs.err.slice(0, 600).replace(/\n/g, ' ⏎ ')}`)
  }
}, { timeout: LIMIT_MS + 90_000 })

test('시험 도우미 자체: 앱이 떴고 실행기가 시간 안에 끝났다(재현 아님, 전제)', () => {
  assert.equal(obs.error, null)
  assert.equal(obs.timedOut, false, '시간 한도 안에 안 끝남')
})

test('① 표준 오류에 ReferenceError·before initialization 이 없다', () => {
  assert.ok(!/ReferenceError|before initialization/.test(obs.err + obs.out), `선언 전 사용 오류: ${obs.err.slice(0, 300)}`)
})

test('② 실행기가 셈 단계까지 가서 마지막 판정 줄을 낸다(종료 코드 0 또는 판정 1)', () => {
  assert.ok(/남은 데몬/.test(obs.out), '남은 데몬을 적는 셈 줄이 출력에 없다')
  assert.ok(/끝 [01]\/1, 풀림 알아챔/.test(obs.out), '마지막 판정 줄(끝 N/1, 풀림 알아챔 …)이 출력에 없다')
  assert.ok(obs.code === 0 || obs.code === 1, `종료 코드 ${obs.code}(0·1 이 아님: 도중에 죽음)`)
})

test('③ 남은 데몬이 "읽지 못함"이 아니라 숫자로 나온다(실행 폴더를 잡았음)', () => {
  assert.ok(/남은 데몬 \d+/.test(obs.out), '남은 데몬 수가 숫자로 안 나옴')
  assert.ok(!/남은 데몬 읽지 못함|남은 데몬 수를 읽지 못함/.test(obs.out), '셈 못 함으로 나옴(실행 폴더를 못 잡음)')
})
