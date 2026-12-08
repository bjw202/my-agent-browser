// M8-2 (사): 실제 앱(시험 모드, 임시 자리)과 흉내 사이트의 느린 머리(/slow/head?ms=)로 이동 중 명령 한도를 본다. 창은 앞으로 오지 않는다. 40초쯤 걸린다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm82a-'))
const sockDir = fs.mkdtempSync('/tmp/m82s-')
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
const timed = async (tab, args) => {
  const t0 = Date.now()
  const r = await run(tab, args)
  return { r, ms: Date.now() - t0 }
}

async function scenario(start) {
  const c = await send({ op: 'tab-create', url: `${sim.app}/slow/fast` })
  const tab = c.data.id
  await sleep(500)
  assert.equal((await run(tab, ['get', 'title'])).ok, true)
  const began = Date.now()
  const pending = start(tab)
  await sleep(400)
  const click = await timed(tab, ['click', 'body', '--timeout', '1000'])
  const title = await timed(tab, ['get', 'title'])
  await pending
  await sleep(Math.max(0, 8600 - (Date.now() - began)))
  const after = await timed(tab, ['get', 'title'])
  await send({ op: 'tab-close', tab })
  return { click, title, after }
}

test('① 앞 open 이 엔진에 걸려 있는 동안: click·get title 은 한도 + 0.5초 안에 navigating, 끝난 뒤엔 성공', async () => {
  const s = await scenario((tab) => run(tab, ['open', `${sim.app}/slow/head?ms=8000`, '--timeout', '9000']))
  console.log('①', s.click.ms, s.title.ms, s.after.ms)
  assert.equal(s.click.r.code, 'navigating', JSON.stringify(s.click.r))
  assert.ok(s.click.ms <= 1500, `click ${s.click.ms}ms`)
  assert.equal(s.title.r.code, 'navigating', JSON.stringify(s.title.r))
  assert.ok(s.title.ms <= 5500, `get title ${s.title.ms}ms`)
  assert.equal(s.after.r.ok, true, JSON.stringify(s.after.r))
})

test('② eval 로 이동을 건 뒤(명령은 끝남, 주 문서가 이동 중): 같은 두 명령이 navigating, 끝난 뒤엔 성공', async () => {
  const s = await scenario((tab) => run(tab, ['eval', `location.href='/slow/head?ms=8000'`]))
  console.log('②', s.click.ms, s.title.ms, s.after.ms)
  assert.equal(s.click.r.code, 'navigating', JSON.stringify(s.click.r))
  assert.ok(s.click.ms <= 1500, `click ${s.click.ms}ms`)
  assert.equal(s.title.r.code, 'navigating', JSON.stringify(s.title.r))
  assert.ok(s.title.ms <= 5500, `get title ${s.title.ms}ms`)
  assert.equal(s.after.r.ok, true, JSON.stringify(s.after.r))
})
