// M8-3 (사): 실제 앱(시험 모드, 임시 자리)과 흉내 사이트로 G16 을 본다: 조용한 쪽의 없는 요소는 3초 안, 늦게 생기는 요소는 성공, 바쁜 쪽은 일찍 끊지 않음. 15초쯤 걸린다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm83a-'))
const sockDir = fs.mkdtempSync('/tmp/m83s-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let app, sim
test.before(async () => {
  // 띄우기 전 환경 단언: 임시 앱 자리·따로 둔 짧은 엔진 소켓 폴더, 주인 기본 자리 아님
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m83s-') && !sockDir.startsWith('/tmp/mab-ab-'))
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
const open = async (url) => {
  const c = await send({ op: 'tab-create', url })
  await sleep(300)
  return c.data.id
}

test('① 조용한 쪽의 없는 요소 click: 3초 안에 not_found_quiet, 다음 get title 은 1초 안, 있는 요소는 곧바로', async () => {
  const tab = await open(`${sim.app}/slow/fast`)
  const miss = await timed(tab, ['click', '#nope'])
  const next = await timed(tab, ['get', 'title'])
  const hit = await timed(tab, ['click', '#b'])
  console.log('① 없는 요소', miss.ms, '다음 명령', next.ms, '있는 요소', hit.ms)
  assert.equal(miss.r.code, 'not_found_quiet', JSON.stringify(miss.r))
  assert.ok(miss.ms <= 3000, `${miss.ms}ms`)
  assert.ok(!miss.r.error.includes('\n'))
  assert.equal(next.r.ok, true, JSON.stringify(next.r))
  assert.ok(next.ms <= 1000, `${next.ms}ms`)
  assert.equal(hit.r.ok, true, JSON.stringify(hit.r))
  await send({ op: 'tab-close', tab })
})

test('② 2초 뒤 생기는 요소: 기다려 성공, 눌린 것까지 확인', async () => {
  const tab = await open(`${sim.app}/slow/late?ms=2000`)
  const t = await timed(tab, ['click', '#late'])
  const title = await run(tab, ['get', 'title'])
  console.log('② 늦은 요소', t.ms)
  assert.equal(t.r.ok, true, JSON.stringify(t.r))
  assert.equal(title.data.title, 'LATE-clicked')
  await send({ op: 'tab-close', tab })
})

test('③ 바쁜 쪽(300ms 마다 요청·화면 바뀜)의 없는 요소는 4초가 지나도 일찍 끊지 않는다', async () => {
  const tab = await open(`${sim.app}/slow/busy`)
  const pending = run(tab, ['click', '#nope'])
  const state = await Promise.race([pending.then(() => 'done'), sleep(4500).then(() => 'waiting')])
  assert.equal(state, 'waiting')
  await send({ op: 'tab-close', tab })
})
