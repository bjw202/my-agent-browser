// M8-8 시험 공용(.rail/check/M8-6/_app.mjs 와 같음): 실제 앱(시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 엔진 소켓 폴더)과 흉내 사이트를 띄우고 내 pid 로만 닫는다.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const root = path.resolve(import.meta.dirname, '..')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function startEnv(tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `chk86${tag}-`))
  const sockDir = fs.mkdtempSync(`/tmp/c86${tag}-`)
  if (sockDir.startsWith('/tmp/mab-ab-')) throw new Error('기본 엔진 소켓 폴더 금지')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
  const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
  const sim = await startSim()
  const app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  if (!log.includes('준비됨')) { app.kill('SIGTERM'); throw new Error('앱이 안 뜸: ' + log.slice(-200)) }
  const run = (tab, args) => send({ op: 'run', tab, args })
  const open = async (url) => { const c = await send({ op: 'tab-create', url }); await sleep(400); return c.data.id }
  const stop = async () => {
    app.kill('SIGTERM')
    await sleep(2500)
    if (app.exitCode === null) app.kill('SIGKILL')
    await sim.close()
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
  }
  return { send, sim, app, run, open, stop, home, sockDir }
}
export const timed = async (fn) => { const t0 = Date.now(); const r = await fn(); return { r, ms: Date.now() - t0 } }
