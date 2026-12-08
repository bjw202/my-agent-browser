// M8-1-fix(확인 must 2 재현을 옮김): 실제 앱(시험 모드, 임시 자리)에서 이동 한도의 빈틈 둘을 다시 일으킨다. 지금은 둘 다 실패해야 한다.
// 돌리기: node --test tests/m8-1-fix-nav-limit.test.mjs  (앱을 띄우므로 40초쯤 걸린다. 창은 앞으로 오지 않는다)
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm81c-'))
const sockDir = fs.mkdtempSync('/tmp/m81cs-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let app, sim
test.before(async () => {
  sim = await startSim()
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), log.slice(-200))
})
test.after(async () => {
  app?.kill('SIGTERM')
  await sleep(2500)
  if (app && app.exitCode === null) app.kill('SIGKILL')
  await sim?.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})
const run = (tab, args) => send({ op: 'run', tab, args })

test('click --timeout 1000 으로 늦은 쪽 링크를 누르면 1.5초 안에 이동이 멈추고 committed·stopped 가 온다', async () => {
  const c = await send({ op: 'tab-create', url: `${sim.app}/slow/fast` })
  const tab = c.data.id
  await sleep(400)
  await run(tab, ['eval', `document.body.insertAdjacentHTML('beforeend','<a id=l href="${sim.app}/slow/head?ms=8000">go</a>')`])
  const t0 = Date.now()
  const r = await run(tab, ['click', '#l', '--timeout', '1000'])
  const ms = Date.now() - t0
  await send({ op: 'tab-close', tab })
  assert.ok(ms <= 1500, `답이 ${ms}ms 뒤에 옴`)
  assert.equal(r.stopped, true, JSON.stringify(r))
})

test('--timeout 없이 본문이 늦은 쪽을 open 하면 기본 한도 안에 nav_timeout(committed·stopped·주소)로 돌아온다', async () => {
  const c = await send({ op: 'tab-create', url: `${sim.app}/slow/fast` })
  const tab = c.data.id
  await sleep(400)
  await run(tab, ['get', 'title'])
  const r = await run(tab, ['open', `${sim.app}/slow/body?ms=45000`])
  await send({ op: 'tab-close', tab })
  assert.equal(r.code, 'nav_timeout', JSON.stringify(r).slice(0, 300))
  assert.equal(r.committed, true)
  assert.equal(r.stopped, true)
})
