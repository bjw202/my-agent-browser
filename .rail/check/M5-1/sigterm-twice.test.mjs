// 재현: SIGTERM 을 연달아 두 번 받으면 두 번째가 정리를 끊어 이 앱 엔진 데몬이 남는다(완료 기준 "끝난 뒤 이 앱 데몬 0").
// 앱 창이 잠깐 뜬다. 임시 MAB_HOME·소켓 폴더만 쓴다.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
const repo = path.resolve(import.meta.dirname, '../../..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-'))
const sockDir = fs.mkdtempSync('/tmp/twab-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(repo + '/src/cli/mab.mjs')
const { Engine, engineBinary, engineEnv } = await import(repo + '/src/main/engine.mjs')
const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const daemons = () => JSON.parse(execFileSync(engineBinary(), ['session', 'list', '--json'], { env: Object.fromEntries(Object.entries(engineEnv({ socketDir: sockDir })).filter(([, v]) => v !== undefined)), encoding: 'utf8' })).data?.sessions?.length

test('SIGTERM 두 번 보낸 뒤에도 이 앱 데몬 0', async () => {
  const sim = await startSim({})
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  try {
    for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
    assert.ok(log.includes('준비됨'))
    const r = await send({ op: 'tab-create', url: sim.app + '/' })
    assert.ok(r.ok)
    await sleep(500)
    const gone = new Promise((res) => p.once('exit', res))
    p.kill('SIGTERM'); await sleep(30); p.kill('SIGTERM')
    await gone
    assert.equal(daemons(), 0, '두 번째 SIGTERM 이 정리를 끊어 데몬이 남음')
  } finally {
    if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
    await new Engine({ home, socketDir: sockDir, runId: 'tw' }).sweep().catch(() => {})
    sim.close(); fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sockDir, { recursive: true, force: true })
  }
})
