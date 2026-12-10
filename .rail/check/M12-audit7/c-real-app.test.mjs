// M12 감사7 ⑧⑨ 실제 앱 시험(짧게): 앱이 시작할 때마다 바탕 폴더 아래 새 실행 폴더(r-…)를 만들어 그것만 쓰고 지운다.
// 지금 코드에서도 끝까지 돌고 실패로 끝나야 한다(시간 한도 안에서, 멈추지 않음).
// 임시 MAB_HOME·짧은 MAB_ENGINE_SOCKET_DIR(/tmp/a7b-…)·MAB_TEST_MODE=1·MAB_QUIET=1, HOME 안 바꿈. 내 손잡이로만 닫는다(숫자 pid·이름 찾기·ps 없음).
// 앞 앱 이름은 시작 전·중·후에 읽기만 한다(osascript, 읽기). 주인 폴더 /tmp/mab-ab-<uid> 는 stat 읽기만.
// 두 번 띄운다(까닭: ⑨ 대조): 1회(⑧ 미끼 + ⑨ 맞는 지난 기록), 2회(⑨ 대조: 기록의 ino 를 틀리게). 관찰값을 먼저 다 모은 뒤 번호별로 시험을 나눠 단언한다.
// 한계: 기록이 아예 없는 첫 실행은 실제 앱으로 보지 않는다(함수 시험 ⑤ 가 맡음). 정상 종료가 아니면(강제 종료) 종료 시험이 실패한다.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { before } from 'node:test'
import * as paths from '../../../src/main/paths.mjs'
import { send } from '../../../src/cli/mab.mjs'
import { Engine } from '../../../src/main/engine.mjs'
import { cleanupOwn } from '../../../tests/helpers/own-procs.mjs'

const repo = path.resolve(import.meta.dirname, '../../..')
const uid = process.getuid?.() ?? 'u'
const ownerDir = `/tmp/mab-ab-${uid}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const made = []
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8', timeout: 5000 }).trim() } catch { return '(읽지 못함)' } }
const ownerStat = () => { try { const s = fs.statSync(ownerDir); return `${s.ino}:${s.mode}:${s.mtimeMs}` } catch { return 'none' } }
const fronts = []
const ownerBefore = ownerStat()
test.after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true })
  console.log(`# 앞 앱 이름: ${fronts.join(' | ')}`)
  console.log(`# 주인 폴더 stat 앞=${ownerBefore} 뒤=${ownerStat()}`)
  assert.equal(ownerStat(), ownerBefore, '주인 폴더가 달라졌다')
})


const real = (p) => { try { return fs.realpathSync(p) } catch { return null } }
const exists = (p) => !!fs.lstatSync(p, { throwIfNoEntry: false })

// 한 번 띄워 관찰값을 모은다. 예외를 던지지 않고 obs.error 에 적는다.
async function runApp({ prep, during, after }) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'a7-h-'))
  const base = fs.mkdtempSync('/tmp/a7b-')
  made.push(home, base)
  const ctx = { home, base, recFile: path.join(home, 'engine-run-dir') }
  prep?.(ctx)
  const env = { ...process.env, MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: base, MAB_TEST_MODE: '1', MAB_QUIET: '1' }
  fronts.push(`시작 전 ${front()}`)
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  const exited = new Promise((res) => p.once('exit', res))
  const obs = { ...ctx, error: null, live: {}, exit: null, forced: false }
  try {
    for (let i = 0; i < 80 && !log.includes('준비됨') && p.exitCode === null; i++) await sleep(250)
    if (!log.includes('준비됨')) obs.error = `앱이 준비되지 않음: ${log.slice(0, 300)}`
    else {
      const sock = path.join(home, 'mab.sock')
      const t = await send({ op: 'tab-create', url: 'about:blank' }, { sock, timeoutMs: 30000 })
      const id = t?.data?.id
      const r = id ? await send({ op: 'run', tab: id, args: ['snapshot'] }, { sock, timeoutMs: 40000 }) : t
      await sleep(500)
      fronts.push(`떠 있는 중 ${front()}`)
      obs.live = { tab: !!t?.ok, snapshot: !!r?.ok, ...(during?.(ctx) ?? {}) }
      p.kill('SIGTERM') // 내 손잡이로만 정상 종료 요청
      const ended = await Promise.race([exited.then(() => true), sleep(25000).then(() => false)])
      if (!ended) { obs.forced = true }
    }
  } catch (e) { obs.error = `시험 도우미 예외: ${e?.message}` }
  finally {
    if (p.exitCode === null && p.signalCode === null) { obs.forced = true; cleanupOwn(p); await Promise.race([exited, sleep(3000)]) }
    obs.exit = { code: p.exitCode, signal: p.signalCode }
    if (obs.forced) { // 강제 종료 길: 바탕과 기록된 실행 폴더의 데몬을 엔진으로 닫는다
      await new Engine({ home, socketDir: base, runId: 'a7' }).sweep().catch(() => {})
      try { const rec = JSON.parse(fs.readFileSync(ctx.recFile, 'utf8')); await new Engine({ home, socketDir: rec.dir, runId: 'a7' }).sweep() } catch {}
    }
    obs.after = after?.(ctx) ?? {}
    fronts.push(`끝난 뒤 ${front()}`)
    console.log(`# 앱 종료: code=${obs.exit.code} signal=${obs.exit.signal} 강제=${obs.forced}`)
  }
  return obs
}

let A, B
before(async () => {
  A = await runApp({
    prep({ base, home, recFile }) {
      const decoy = path.join(base, 'r-decoy'); fs.mkdirSync(decoy, { mode: 0o700 }); fs.writeFileSync(path.join(decoy, 'keep.txt'), 'k')
      fs.writeFileSync(path.join(base, 'mab-old-t1.pid'), '1\n')
      const prev = path.join(base, 'r-prev'); fs.mkdirSync(prev, { mode: 0o700 }); fs.writeFileSync(path.join(prev, 'x.target'), 'x')
      const st = fs.lstatSync(prev)
      fs.writeFileSync(recFile, JSON.stringify({ dir: prev, dev: st.dev, ino: st.ino }) + '\n', { mode: 0o600 })
    },
    during({ base, recFile }) {
      let rec = null
      try { rec = JSON.parse(fs.readFileSync(recFile, 'utf8')) } catch {}
      const dir = rec?.dir
      const files = dir && exists(dir) ? fs.readdirSync(dir) : []
      const isNew = !!dir && real(path.dirname(dir)) === real(base) && path.basename(dir).startsWith('r-') && !['r-prev', 'r-decoy'].includes(path.basename(dir))
      return { recFile: exists(recFile), dir, isNew, hasSock: files.some((n) => n.endsWith('.sock')), hasPid: files.some((n) => n.endsWith('.pid')), prevExists: exists(path.join(base, 'r-prev')) }
    },
    after({ base, recFile }) {
      let keep = null
      try { keep = fs.readFileSync(path.join(base, 'r-decoy', 'keep.txt'), 'utf8') } catch {}
      return { rec: exists(recFile), decoyKeep: keep, decoyPid: exists(path.join(base, 'mab-old-t1.pid')) }
    },
  })
  A.after.runDirExists = A.live.dir ? exists(A.live.dir) : null
  B = await runApp({
    prep({ base, recFile }) {
      const prev = path.join(base, 'r-prev'); fs.mkdirSync(prev, { mode: 0o700 }); fs.writeFileSync(path.join(prev, 'x.target'), 'x')
      const st = fs.lstatSync(prev)
      fs.writeFileSync(recFile, JSON.stringify({ dir: prev, dev: st.dev, ino: st.ino + 1 }) + '\n', { mode: 0o600 })
    },
    after({ base, recFile }) { return { rec: exists(recFile), prevKept: exists(path.join(base, 'r-prev', 'x.target')) } },
  })
  console.log(`# 관찰 A: ${JSON.stringify({ live: A.live, after: A.after, error: A.error })}`)
  console.log(`# 관찰 B: ${JSON.stringify({ after: B.after, error: B.error })}`)
}, { timeout: 200000 })

test('⑧-0 앱 두 번이 끝까지 돌았다(준비됨·탭 명령·정상 종료)', () => {
  for (const o of [A, B]) {
    assert.equal(o.error, null, o.error)
    assert.equal(o.forced, false, '앱이 제때 끝나지 않아 강제로 닫았다')
    assert.equal(o.exit.code, 0, `종료 코드 ${o.exit.code} 신호 ${o.exit.signal}`)
  }
  assert.ok(A.live.tab && A.live.snapshot, `탭·snapshot 명령이 안 됨: ${JSON.stringify(A.live)}`)
})
test('⑧-1 떠 있는 동안: 기록 파일이 있고 dir 는 바탕 바로 아래 새 r-…', () => {
  assert.ok(A.live.recFile, '기록 파일이 없다')
  assert.ok(A.live.isNew, `기록의 dir 가 바탕 바로 아래 새 r-… 가 아니다: ${A.live.dir}`)
})
test('⑧-2 떠 있는 동안: 실행 폴더 안에 데몬 .sock·.pid', () => {
  assert.ok(A.live.hasSock && A.live.hasPid, `sock=${A.live.hasSock} pid=${A.live.hasPid} dir=${A.live.dir}`)
})
test('⑧-3 종료 뒤: 그 실행 폴더와 기록 파일이 없다', () => {
  assert.ok(A.live.isNew, '실행 폴더를 못 알아 종료 뒤 확인을 못 함')
  assert.equal(A.after.runDirExists, false, '실행 폴더가 남았다')
  assert.equal(A.after.rec, false, '기록 파일이 남았다')
})
test('⑧-4 종료 뒤: 미끼 폴더·keep.txt·미끼 파일은 그대로(대조)', () => {
  assert.equal(A.after.decoyKeep, 'k', '미끼 keep.txt 가 달라졌다')
  assert.equal(A.after.decoyPid, true, '미끼 mab-old-t1.pid 가 지워졌다')
})
test('⑨-1 맞는 지난 기록이면 시작 뒤 r-prev 가 없어진다', () => {
  assert.equal(A.live.prevExists, false, 'r-prev 가 시작 뒤에도 남았다')
})
test('⑨-2 대조: 기록의 ino 가 틀리면 r-prev 는 그대로(x.target 도)', () => {
  assert.equal(B.after.prevKept, true, '기록이 틀렸는데 r-prev 를 건드렸다')
})
test('⑨-3 대조: 틀린 기록이었던 앱도 끝나면 기록 파일이 없다', () => {
  assert.equal(B.after.rec, false, '종료 뒤 기록 파일이 남았다')
})
