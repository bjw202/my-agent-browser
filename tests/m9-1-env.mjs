// M9-1 시험 공용: 시험 모드(MAB_TEST_MODE=1)·조용한 모드(MAB_QUIET=1)·임시 MAB_HOME·짧은 /tmp 소켓 폴더로 앱을 띄우고 흉내 사이트를 연다. 내 pid 로만 닫는다. HOME 은 안 바꾼다.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { engineRun } from './helpers/engine-run.mjs'

export const root = path.resolve(import.meta.dirname, '..')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const frontApp = () => {
  try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8', timeout: 5000 }).trim() } catch { return '(알 수 없음)' }
}

// entry: 'electron .' 꼴이면 '.', 원문 기록판이면 'tests/m9-1-raw-main.mjs'
export async function startEnv(tag, entry = '.') {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `m91${tag}-`))
  const sockDir = fs.mkdtempSync(`/tmp/m91${tag}-`)
  if (sockDir.startsWith('/tmp/mab-ab-')) throw new Error('기본 엔진 소켓 폴더 금지')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  // 띄우기 전 환경을 글로 단언한다
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }
  console.log(`환경 단언: 시험모드=${env.MAB_TEST_MODE} 조용=${env.MAB_QUIET} 임시앱자리=${home.startsWith(os.tmpdir())} 소켓폴더 /tmp 아래·기본 아님=${sockDir.startsWith('/tmp/m91')} HOME 그대로=${env.HOME === os.homedir()} 앞 앱(시작 전)=${frontApp()}`)
  const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
  const sim = await (await import(path.join(root, 'scripts/intranet-sim/server.mjs'))).startSim()
  const app = spawn(path.join(root, 'node_modules/.bin/electron'), [entry], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  if (!log.includes('준비됨')) { app.kill('SIGTERM'); throw new Error('앱이 안 뜸: ' + log.slice(-200)) }
  const er = engineRun({ home, sockDir })
  er.capture() // 앱이 떠 있는 지금 실행 폴더를 잡아 둔다(앱 뒤에는 기록이 지워질 수 있다)
  const run = (tab, args) => send({ op: 'run', tab, args })
  const open = async (url) => { const c = await send({ op: 'tab-create', url }); await sleep(400); return c.data.id }
  const stop = async () => {
    app.kill('SIGTERM')
    await sleep(2500)
    if (app.exitCode === null) app.kill('SIGKILL')
    await sim.close()
    console.log(`앞 앱(끝난 뒤)=${frontApp()}`)
    const left = er.pidFiles() // 옛: 바탕 폴더 바로 아래 .pid 수 → 새: 실행 폴더 아래 .pid 수(폴더가 없어졌으면 0). 기대(0)는 그대로
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
    return { daemonPidFiles: left }
  }
  return { send, sim, app, run, open, stop, home, sockDir, log: () => log }
}
export const snapText = (r) => String(r?.data?.snapshot ?? r?.data?.text ?? '')
export const refsOf = (r) => r?.data?.refs ?? {}
