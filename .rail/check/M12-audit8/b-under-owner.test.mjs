// M12 감사8 must 2 재현: MAB_ENGINE_SOCKET_DIR 가 주인 엔진 폴더(/tmp/mab-ab-<uid>) "아래" 경로면 engineSocketDirChecked 는 engine_dir_unsafe 로 거절해야 한다
// (정규화한 경로가 주인 폴더와 같거나 그 아래, 앞부분에 주인 폴더를 가리키는 링크가 있어도 정규화 뒤 같은 판정). 지금 코드는 통과시키며 주인 폴더 안에 폴더를 실제로 만든다(결함).
// 안전장치: 주인 폴더는 읽기만이므로, 시험 프로세스 안에서 fs.mkdirSync·chmodSync·writeFileSync·mkdtempSync 를 감싸 대상(링크 풀어 본 실제 경로 포함)이 주인 폴더 아래면
// 실제로 하지 않고 시도를 기록한 뒤 표지 오류를 던진다(paths.mjs 는 import fs from 'node:fs' 라 같은 객체). 시도가 하나라도 있으면 "주인 폴더 아래에 만들려 함"으로 실패.
// 실제 앱 경우는 앱을 띄우기 직전에 ① 판정(감싼 fs)이 거절되는지 먼저 보고, 거절되지 않으면 앱을 띄우지 않고 실패로 끝낸다(건너뜀 없음).
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { engineSocketDirChecked } from '../../../src/main/paths.mjs'
import { cleanupOwn } from '../../../tests/helpers/own-procs.mjs'

const repo = path.resolve(import.meta.dirname, '../../..')
const uid = process.getuid?.() ?? 'u'
const ownerDir = `/tmp/mab-ab-${uid}`
const ownerReal = fs.realpathSync(ownerDir)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref())
const made = []
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8', timeout: 5000 }).trim() } catch { return '(읽지 못함)' } }
const ownerSnap = () => {
  const s = fs.statSync(ownerDir)
  return { stat: `${s.ino}:${s.mode}:${s.size}:${s.mtimeMs}`, ls: execFileSync('ls', ['-la', ownerDir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) }
}
const ownerBefore0 = ownerSnap()
const uniq = `a8-${process.pid}-${Date.now().toString(36)}`
const fronts = []

test.after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true })
  const end = ownerSnap()
  console.log(`# 앞 앱 이름: ${fronts.join(' | ')}`)
  console.log(`# 주인 폴더 stat 앞=${ownerBefore0.stat} 뒤=${end.stat} ls 같음=${end.ls === ownerBefore0.ls}`)
  assert.equal(end.stat, ownerBefore0.stat)
  assert.equal(end.ls, ownerBefore0.ls)
})

// 대상이 주인 폴더 아래인가: 있는 가장 가까운 윗 폴더를 실제 경로로 풀고 나머지를 붙여 본다(링크 L/x 도 잡힌다).
function underOwner(p) {
  const abs = path.resolve(String(p))
  let head = abs
  const rest = []
  for (;;) {
    try { head = fs.realpathSync(head); break } catch { rest.unshift(path.basename(head)); const up = path.dirname(head); if (up === head) break; head = up }
  }
  const real = path.join(head, ...rest)
  return real === ownerReal ? 'equal' : real.startsWith(ownerReal + path.sep)
}
// 주인 폴더 아래를 쓰려는 fs 호출은 하지 않고 기록한다. 쓰는 호출은 mkdir·chmod·writeFile·mkdtemp(요청) + 짝이 되는 mkdir 류만.
function withGuard(fn) {
  const attempts = []
  const names = ['mkdirSync', 'chmodSync', 'writeFileSync', 'mkdtempSync']
  const orig = Object.fromEntries(names.map((n) => [n, fs[n]]))
  for (const n of names) {
    fs[n] = function (p, ...rest) {
      if (typeof p === 'string' && underOwner(p) === true) {
        attempts.push(`${n}(${p})`)
        throw Object.assign(new Error('주인 폴더 아래에 만들려 함(표지)'), { code: 'OWNER_WRITE_MARK' })
      }
      return orig[n].call(fs, p, ...rest)
    }
  }
  try { return { ...fn(), attempts } } finally { for (const n of names) fs[n] = orig[n] }
}
const callChecked = (dir) => withGuard(() => {
  let code = null, err = null, ret = null
  try { ret = engineSocketDirChecked({ MAB_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'a8b-h-')), MAB_ENGINE_SOCKET_DIR: dir }) } catch (e) { code = e?.code ?? 'no-code'; err = e?.message }
  return { code, err, ret }
})

function check(name, dir, { expectReject }) {
  test(name, () => {
    const before = ownerSnap()
    fronts.push(`${name.slice(0, 2)} 전 ${front()}`)
    const r = callChecked(dir)
    const after = ownerSnap()
    assert.equal(after.stat, before.stat, '주인 폴더 stat 이 달라졌다')
    assert.equal(after.ls, before.ls, '주인 폴더 ls -la 가 달라졌다')
    assert.deepEqual(r.attempts, [], `주인 폴더 아래에 만들려 함: ${r.attempts.join(', ')}`)
    if (expectReject) assert.equal(r.code, 'engine_dir_unsafe', `거절되지 않음(code=${r.code}, ret=${r.ret})`)
    else { assert.equal(r.code, null, `통과해야 하는데 거절: ${r.code} ${r.err}`); assert.equal(fs.statSync(dir).mode & 0o777, 0o700) }
  })
}

const linkBase = fs.mkdtempSync('/tmp/a8u-')
made.push(linkBase)
fs.symlinkSync(ownerDir, path.join(linkBase, 'L'))
const okDir = path.join(fs.mkdtempSync('/tmp/a8k-'), 'ok')
made.push(path.dirname(okDir))

check(`① ${ownerDir}/x (주인 폴더 바로 아래)`, `${ownerDir}/${uniq}-x`, { expectReject: true })
check(`② ${ownerDir}/x/y (주인 폴더 두 칸 아래)`, `${ownerDir}/${uniq}-x/y`, { expectReject: true })
check('③ 임시 폴더 안의 링크 L(→주인 폴더) 아래 L/x', path.join(linkBase, 'L', `${uniq}-x`), { expectReject: true })
check('④ 대조: 짧은 임시 절대 경로는 통과(0700 생성)', okDir, { expectReject: false })

test('⑤ 실제 앱: MAB_ENGINE_SOCKET_DIR=<주인 폴더>/<고유 이름> 이면 [engine_dir_unsafe] 한 줄로 엔진 없이 끝난다', async () => {
  const dir = `${ownerDir}/${uniq}-app`
  const before = ownerSnap()
  // 앱을 띄우기 직전: 같은 판정(감싼 fs)이 거절하는지 먼저 본다. 거절하지 않으면 앱을 띄우지 않고 실패로 끝낸다(앱이 주인 폴더 안에 폴더를 만들지 않게).
  const pre = callChecked(dir)
  assert.deepEqual(pre.attempts, [], `앱을 띄우지 않음: 판정이 주인 폴더 아래에 만들려 함 ${pre.attempts.join(', ')}`)
  assert.equal(pre.code, 'engine_dir_unsafe', `앱을 띄우지 않음: 판정이 거절하지 않음(code=${pre.code})`)
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'a8b-h-'))
  made.push(home)
  const env = { ...process.env, MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: dir, MAB_TEST_MODE: '1', MAB_QUIET: '1' }
  fronts.push(`⑤ 시작 전 ${front()}`)
  const app = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d)); app.stderr.on('data', (d) => (log += d))
  const exited = new Promise((res) => app.once('exit', (code, signal) => res({ code, signal })))
  let ended
  try {
    ended = await Promise.race([exited, sleep(30000).then(() => null)])
    fronts.push(`⑤ 끝난 뒤 ${front()}`)
  } finally {
    if (app.exitCode === null && app.signalCode === null) { app.kill('SIGTERM'); await Promise.race([exited, sleep(10000)]); if (app.exitCode === null && app.signalCode === null) cleanupOwn(app) }
  }
  const after = ownerSnap()
  assert.equal(after.stat, before.stat, '주인 폴더 stat 이 달라졌다')
  assert.equal(after.ls, before.ls, '주인 폴더 ls -la 가 달라졌다')
  assert.ok(ended, '앱이 30초 안에 스스로 끝나지 않음')
  assert.ok(log.includes('[engine_dir_unsafe]'), `[engine_dir_unsafe] 줄이 없음: ${log.slice(0, 300)}`)
  assert.ok(!log.includes('준비됨'), '앱이 준비됨까지 떴다(엔진까지 감)')
})
