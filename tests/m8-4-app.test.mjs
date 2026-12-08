// M8-4 (마): 실제 앱(시험 모드, 임시 자리)과 흉내 사이트로 G22 를 본다: 끝없는 고리 eval 과 안 풀리는 약속 eval 을 끊고, 곧바로 eval 1+1 이 2. 15초쯤 걸린다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm84a-'))
const sockDir = fs.mkdtempSync('/tmp/m84s-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let app, sim
test.before(async () => {
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m84s-') && !sockDir.startsWith('/tmp/mab-ab-'))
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

for (const [name, code] of [
  ['끝없는 고리', 'while(true){}'],
  ['안 풀리는 약속', 'new Promise(()=>{})'],
]) {
  test(`${name} eval: 한도(--timeout 1500) + 1초 안에 eval_timeout·late, 곧바로 eval 1+1 이 2(1초 안), 탭 그대로`, async () => {
    const tab = await open(`${sim.app}/slow/fast`)
    const url0 = (await run(tab, ['get', 'url'])).data?.url
    const { r, ms } = await timed(tab, ['eval', code, '--timeout', '1500'])
    assert.equal(r.ok, false, JSON.stringify(r))
    assert.equal(r.code, 'eval_timeout', JSON.stringify(r))
    assert.equal(r.late, true)
    assert.ok(r.error.includes('끝나지 않아 끊었습니다') && !r.error.includes('\n'), r.error)
    assert.ok(ms >= 1400 && ms <= 2500, `${ms}ms`)
    const next = await timed(tab, ['eval', '1+1'])
    assert.equal(next.r.ok, true, JSON.stringify(next.r))
    assert.equal(JSON.stringify(next.r.data).includes('2'), true)
    assert.ok(next.ms <= 1000, `다음 eval ${next.ms}ms`)
    assert.equal((await run(tab, ['get', 'url'])).data?.url, url0)
    console.log(`  ${name}: 끊김 답 ${ms}ms, 다음 eval ${next.ms}ms`)
  })
}
