// 진짜 앱(시험 모드·조용함·임시 자리)에서 엔진 state save 로 쿠키·저장소 값이 파일로 나가는지 본다. 값 글자는 횟수만.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const count = (h, n) => String(h).split(n).length - 1
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm71d-'))
const sockDir = fs.mkdtempSync('/tmp/m71d-')
const PC = 'STATE-page-cookie-6677kkll', LS = 'STATE-page-storage-8899mmnn'
let app, side, send, sweep, log = ''
before(async () => {
  process.env.MAB_HOME = home; process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send } = await import(repo + '/src/cli/mab.mjs'))
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  // 옛: 바탕 폴더 sweep → 새: 기록으로 찾은 이 앱의 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  sweep = () => engineRun({ home, sockDir }).sweep('m71d')
  side = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `pagec=${PC}; Path=/` })
    res.end(`<h1>x</h1><script>localStorage.setItem('prefs','${LS.slice(0, 8)}'+'${LS.slice(8)}')</script>`)
  })
  await new Promise((r) => side.listen(0, '127.0.0.1', r))
  app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  app.stdout.on('data', (d) => (log += d)); app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'))
})
after(async () => {
  app.kill('SIGTERM'); await new Promise((r) => { app.once('exit', r); setTimeout(r, 8000) })
  if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL')
  await sweep(); side.close()
  for (const d of [home, sockDir]) fs.rmSync(d, { recursive: true, force: true })
})
test('must: 엔진 state save 가 쿠키 값·저장소 값을 파일로 내보낸다(cookies·storage 가림을 돌아감)', async () => {
  const c = await send({ op: 'tab-create', url: `http://127.0.0.1:${side.address().port}/p` })
  const t = c.data.id; await sleep(800)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm71e-')); const f = path.join(dir, 's.json')
  const r = await send({ op: 'run', tab: t, args: ['state', 'save', f] }, { timeoutMs: 30000 })
  const txt = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''
  const n = { cookie: count(txt, PC), storage: count(txt, LS) }
  fs.rmSync(dir, { recursive: true, force: true })
  await send({ op: 'tab-close', tab: t })
  assert.ok(r.ok === false || (n.cookie === 0 && n.storage === 0), `state save 성공=${r.ok}, 파일 안 값 횟수 ${JSON.stringify(n)}`)
})
