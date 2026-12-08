// M8-3 확인: 요소가 늦게 생기는 쪽에서 그 사이 하위 프레임(iframe)이 적재되면 click 이 doc_changed 로 실패한다(늦은 요소는 기다려 성공해야 함).
// 앱을 시험 모드·임시 자리로 띄운다(주인 화면·키체인 안 건드림). 지금 코드에서는 실패해야 한다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'c83h-'))
const sockDir = fs.mkdtempSync('/tmp/c83s-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const pg = (b) => `<!doctype html><title>T</title><body>${b}</body>`
const srv = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' })
  if (req.url.startsWith('/inner')) return setTimeout(() => res.end(pg('inner')), 200)
  res.end(pg(`<script>setTimeout(()=>{const f=document.createElement('iframe');f.src='/inner';document.body.appendChild(f)},300);setTimeout(()=>{const b=document.createElement('button');b.id='late';b.onclick=()=>{document.title='CLICKED'};b.textContent='x';document.body.appendChild(b)},1500)</script>`))
})
let app
test.before(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'))
})
test.after(async () => {
  app?.kill('SIGTERM')
  await sleep(2500)
  if (app && app.exitCode === null) app.kill('SIGKILL')
  srv.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})
test('늦게 생기는 요소를 기다리는 사이 iframe 이 적재돼도 click 은 성공한다', async () => {
  const c = await send({ op: 'tab-create', url: `http://127.0.0.1:${srv.address().port}/` })
  await sleep(300)
  const r = await send({ op: 'run', tab: c.data.id, args: ['click', '#late'] })
  const title = (await send({ op: 'run', tab: c.data.id, args: ['get', 'title'] })).data?.title
  await send({ op: 'tab-close', tab: c.data.id })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(title, 'CLICKED')
})
