// S1 자동 확인: 앱을 띄운 채 `node scripts/run-tasks.mjs --runs 3` → 마지막 줄 "성공 15/15, 건너뜀 0".
// 에이전트처럼 명령마다 mab 를 새로 부른다(명령 하나 = 프로세스 하나). 끝나면 이 실행이 만든 탭의 엔진 데몬이 남았는지 센다.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { engineBinary } from '../src/main/engine.mjs'
import { engineSocketDirChecked, readEngineRunDir } from '../src/main/paths.mjs'
import { basicAuth, done, helperFill, login } from './helper.mjs'
import { requireTempApp } from './runner-guard.mjs'
import { leftDaemons, runAll, tallyLine } from './tasks.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const MAB = path.join(ROOT, 'bin', 'mab.mjs')
const runs = Number(process.argv[process.argv.indexOf('--runs') + 1]) || (process.argv.includes('--runs') ? 3 : 1)
const SESSION = `run-tasks-${process.pid}`
// --only T1-T5 또는 --only T6,T8 : 고른 과제만
const onlyArg = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null
const only = onlyArg
  ? onlyArg.split(',').flatMap((x) => {
      const m = x.match(/^T(\d+)-T(\d+)$/)
      return m ? Array.from({ length: +m[2] - +m[1] + 1 }, (_, i) => `T${+m[1] + i}`) : [x]
    })
  : null

const stats = { calls: 0, bytes: 0 } // (M10-2) 셸 명령 한 번 = 호출 1, 바이트 = 표준 출력 + 표준 오류
function mab(args) {
  stats.calls++
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [MAB, '--session', SESSION, ...args], { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      stats.bytes += Buffer.byteLength(stdout ?? '') + Buffer.byteLength(stderr ?? '')
      if (err) return reject(new Error(String(stderr).trim() || err.message))
      try {
        resolve(JSON.parse(stdout))
      } catch {
        reject(new Error(`JSON 아님: ${String(stdout).slice(0, 200)}`))
      }
    })
  })
}

const made = []
const driver = {
  stats: () => ({ ...stats }),
  async newPage(url) {
    const t = await mab(['tab', 'create', '--url', url])
    made.push(t.id)
    return t.id
  },
  // 탭을 만들고 답 전체(영수증 포함)를 돌려준다
  async create(url) {
    const t = await mab(['tab', 'create', '--url', url])
    made.push(t.id)
    return t
  },
  run: (tab, args) => mab(['--tab', tab, ...args]),
  adopt: (tab) => made.push(tab),
  closePage: (tab) => mab(['tab', 'close', tab]),
  // 시험 도우미(사람 몫): 앱이 시험 모드(MAB_TEST_MODE=1)일 때만 통한다. 안 통하면 T12a 가 건너뜀.
  helper: { fill: (tab, sel, text) => helperFill(tab, sel, text), basicAuth: (tab, who) => basicAuth(tab, who), done: (tab) => done(tab), login: (tab, who) => login(tab, who) }
}

// 남은 데몬 세기는 앱이 떠 있을 때 미리 읽어 둔 실행 폴더(readEngineRunDir)로만 한다(감사7). 못 읽으면 "셈 못 함"(null → 실패, 0 으로 통과 안 함).
// 실행 폴더가 이미 없으면 앱이 정상 종료하며 데몬 흔적(.pid·.sock)이 없음을 확인하고 지운 것이므로 0 으로 센다(남았으면 앱은 폴더를 두고 간다).
let runDir = null
function captureRunDir() { try { engineSocketDirChecked(process.env); runDir = readEngineRunDir(process.env) } catch { runDir = null } } // 바탕 폴더 판정 거절은 여기서 먼저 걸린다
// 이 실행이 만든 탭의 남은 데몬 이름 목록. 조회·해석이 실패하면 null(0 으로 치지 않는다).
function liveSessions() {
  if (!runDir) return Promise.resolve(null)
  if (!fs.existsSync(runDir)) return Promise.resolve([])
  return new Promise((resolve) => {
    execFile(engineBinary(), ['session', 'list', '--json'], { env: { ...process.env, AGENT_BROWSER_SOCKET_DIR: runDir } }, (_e, out) => resolve(leftDaemons(out, made)))
  })
}

requireTempApp() // 첫 소켓 연결 전: 임시 앱 자리·따로 둔 엔진 소켓이 아니면 요청 없이 멈춘다(M7-15)
captureRunDir() // 앱이 떠 있는 지금 실행 폴더를 잡아 둔다
try {
  await mab(['tab', 'list'])
} catch (e) {
  console.error(e.message)
  process.exit(3)
}
const shotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-shots-'))
const { ok, total, skipped } = await runAll(driver, { runs, shotDir, only, log: (l) => console.log(l) })
await new Promise((r) => setTimeout(r, 500)) // 데몬은 close 답 뒤 ~100ms 안에 끝난다
const left = await liveSessions()
console.log(`사진 폴더: ${shotDir}`)
console.log(left === null ? '남은 데몬 읽지 못함' : `남은 데몬 ${left.length}${left.length ? ` (${left.join(', ')})` : ''}`)
console.log(left === null ? `실패: 남은 데몬 수를 읽지 못함 — ${tallyLine({ ok, total, skipped })}` : tallyLine({ ok, total, skipped }))
if (total === 0) console.log('실패: 고른 과제가 하나도 없음')
process.exitCode = total > 0 && ok === total && skipped === 0 && left !== null && left.length === 0 ? 0 : 1
