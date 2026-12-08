// M8-5 확인: 나가기 전 확인을 건 쪽에서 reload·back·forward 도 곧바로 leave_blocked 여야 한다(skill 안내문이 그렇게 약속함).
// 지금은 reload 가 10초 걸려 ok:true, back·forward 도 ok:true 로 나간다(진짜 앱). 임시 자리·시험 모드·조용한 모드.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
test('진짜 앱: 나가기 전 확인 쪽에서 reload·back·forward 가 1초 안에 leave_blocked', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'chk85r-'))
  const sockDir = fs.mkdtempSync('/tmp/chk85rs-')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
  const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
  const sim = await startSim()
  const app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  try {
    for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
    const c = await send({ op: 'tab-create', url: `${sim.app}/slow/leave` })
    const tab = c.data.id
    await sleep(400)
    const R = (args) => send({ op: 'run', tab, args })
    // 앞으로 갈 기록을 먼저 만든다(조정자 허락 2026-12-09): 기록이 없으면 forward 는 이동을 시도하지 않아 나가기 전 확인 신호가 생길 수 없다.
    // 아직 확인이 안 걸린 쪽에서 다른 쪽으로 갔다가 back 으로 돌아온 뒤 칸을 채운다. 판정은 그대로.
    await R(['open', `${sim.app}/slow/fast`])
    await R(['back'])
    await sleep(400)
    await R(['fill', '#f', '메모 합성'])
    const bad = []
    for (const args of [['reload'], ['back'], ['forward']]) {
      const t0 = Date.now()
      const r = await R(args)
      const ms = Date.now() - t0
      if (r.code !== 'leave_blocked' || ms > 1000) bad.push(`${args[0]}: ${ms}ms ${JSON.stringify(r).slice(0, 120)}`)
    }
    assert.deepEqual(bad, [])
  } finally {
    app.kill('SIGTERM')
    await sleep(2500)
    if (app.exitCode === null) app.kill('SIGKILL')
    await sim.close()
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
  }
})
