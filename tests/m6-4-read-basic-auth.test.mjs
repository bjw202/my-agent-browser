// M6-4 확인 must 1 재현: 기본 인증 요구가 걸려 있는 동안에도 사람 차례 탭의 읽기 명령은 된다(docs/plan/M6.md 머리 문단 "정한 것").
// 지금은 get title·url·text·snapshot 이 16초쯤 기다린 뒤 "CDP connection failed" 로 끝난다.
// 앱을 시험 모드(조용함, 임시 MAB_HOME)로 한 번 띄운다. 가짜 계정의 글자는 쓰지 않는다(넣지 않은 채 읽기만).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'

const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-read-'))
const sockDir = fs.mkdtempSync('/tmp/bard-')
let app, sim, send, sweep, appLog = ''

before(async () => {
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send } = await import(repo + '/src/cli/mab.mjs'))
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  // 옛: 바탕 폴더 sweep → 새: 기록으로 찾은 이 앱의 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  sweep = () => engineRun({ home, sockDir }).sweep('bard')
  sim = await startSim()
  app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  app.stdout.on('data', (d) => (appLog += d))
  app.stderr.on('data', (d) => (appLog += d))
  for (let i = 0; i < 80 && !appLog.includes('준비됨'); i++) await sleep(250)
  assert.ok(appLog.includes('준비됨'), '앱이 뜨지 않음: ' + appLog.slice(-300))
})

after(async () => {
  if (app && app.exitCode === null && app.signalCode === null) {
    const gone = new Promise((r) => app.once('exit', r))
    app.kill('SIGTERM')
    await Promise.race([gone, sleep(8000)])
    if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL')
  }
  await sweep?.()
  await sim?.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})

test('기본 인증 요구가 걸린 탭: 읽기 명령이 5초 안에 성공으로 돌아오고, 동작은 human_turn', async () => {
  const made = await send({ op: 'tab-create', url: `${sim.app}/basic/` })
  assert.equal(made.ok, true, JSON.stringify(made))
  const t = made.data.id
  const info = (await send({ op: 'tab-list' })).data.tabs.find((x) => x.id === t)
  assert.ok(info.humanTurn?.auth, '기본 인증 칸이 떠 있어야 함')
  for (const args of [['get', 'url'], ['get', 'title'], ['get', 'text', 'body'], ['snapshot']]) {
    const t0 = Date.now()
    const r = await send({ op: 'run', tab: t, args }, { timeoutMs: 30000 })
    const ms = Date.now() - t0
    assert.equal(r.ok, true, `${args.join(' ')}: ${JSON.stringify(r).slice(0, 300)}`)
    assert.ok(ms < 5000, `${args.join(' ')}: ${ms}ms`)
    assert.ok(!JSON.stringify(r).includes('ws://'), '답에 다리 주소')
  }
  // 읽기가 된 뒤에도 사람 차례와 칸은 그대로, 동작은 거절
  assert.ok((await send({ op: 'tab-list' })).data.tabs.find((x) => x.id === t).humanTurn?.auth, '읽기 뒤 칸이 사라짐')
  assert.equal((await send({ op: 'run', tab: t, args: ['click', 'body'] })).code, 'human_turn')
  await send({ op: 'tab-close', tab: t })
})
