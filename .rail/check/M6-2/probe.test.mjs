// M6-2 확인: 시간·늦은 풀림·숨겼다 보였다·두 번 연달아
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
const repo = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-'))
const sockDir = fs.mkdtempSync('/tmp/pbab-')
let app, side, send, sweep, appLog = ''
const hung = []
const run = (tab, args) => send({ op: 'run', tab, args })
const reasonOf = (r) => r?.data?.receipt?.loggedOut ?? r?.receipt?.loggedOut ?? null
const LOGIN = '<h1>login</h1><input type=password name=p>'
before(async () => {
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send } = await import(repo + '/src/cli/mab.mjs'))
  const { Engine } = await import(repo + '/src/main/engine.mjs')
  sweep = () => new Engine({ home, socketDir: sockDir, runId: 'pb' }).sweep().catch(() => {})
  side = http.createServer((req, res) => {
    const h = { 'content-type': 'text/html' }
    if (req.url === '/hang') { hung.push(res); res.writeHead(200, h); res.write('<p>'); return setTimeout(() => res.end(), 8000) }
    if (req.url === '/frame') { res.writeHead(200, h); return res.end('<h1>f</h1><iframe src="/hang" style="width:300px;height:100px"></iframe><a id=x href="/">x</a><button id=b onclick="document.title=1">b</button>') }
    if (req.url === '/slowbounce') { setTimeout(() => { res.writeHead(302, { location: '/login' }); res.end() }, 3500); return }
    if (req.url === '/login') { res.writeHead(200, h); return res.end(LOGIN) }
    if (req.url === '/busy') { res.writeHead(200, h); return res.end('<h1>busy</h1><button id=b onclick="const t=Date.now();while(Date.now()-t<1500);">b</button>') }
    if (req.url === '/toggle') { res.writeHead(200, h); return res.end('<h1>t</h1><div id=w style="display:none"><input type=password></div><button id=show onclick="w.style.display=\'block\'">s</button><button id=hide onclick="w.style.display=\'none\'">h</button>') }
    if (req.url === '/offscreen') { res.writeHead(200, h); return res.end('<h1>o</h1><input type=password style="position:absolute;left:-9999px;opacity:0"><button id=b>b</button>') }
    if (req.url === '/latelink') { res.writeHead(200, h); return res.end('<h1>late</h1><a id=go href="/slowbounce">go</a><a id=ok href="/">ok</a>') }
    res.writeHead(200, h); res.end('<h1>보통</h1><a id="x" href="/frame">f</a><button id=b>b</button>')
  })
  await new Promise((r) => side.listen(0, '127.0.0.1', r))
  side.url = `http://127.0.0.1:${side.address().port}`
  app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  app.stdout.on('data', (d) => (appLog += d)); app.stderr.on('data', (d) => (appLog += d))
  for (let i = 0; i < 80 && !appLog.includes('준비됨'); i++) await sleep(250)
})
after(async () => {
  for (const r of hung) try { r.end() } catch {}
  if (app && app.exitCode === null) { const g = new Promise((r) => app.once('exit', r)); app.kill('SIGTERM'); await Promise.race([g, sleep(8000)]); if (app.exitCode === null) app.kill('SIGKILL') }
  await sweep?.(); side?.close()
  fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sockDir, { recursive: true, force: true })
})
const open = async (url) => { const c = await send({ op: 'tab-create', url }); assert.ok(c.ok); return c.data.id }
const timed = async (t, args) => { const s = Date.now(); const r = await run(t, args); return [Date.now() - s, r] }

test('시간: 멈춘 프레임이 있는 쪽·한참 바쁜 쪽에서 풀림 아닌 동작 답이 얼마나 느린가', async () => {
  const t = await open(side.url + '/')
  await run(t, ['click', '#x'])
  await sleep(300)
  const [h] = await timed(t, ['hover', '#x'])
  const out = []
  for (let i = 0; i < 3; i++) out.push((await timed(t, ['click', '#b']))[0])
  console.log(`[probe] 멈춘 iframe: hover ${h}ms click ${out}`)
  const t2 = await open(side.url + '/busy')
  const [h2] = await timed(t2, ['hover', '#b'])
  const [c2, r2] = await timed(t2, ['click', '#b'])
  console.log(`[probe] 바쁜 쪽: hover ${h2}ms click ${c2}ms ${JSON.stringify(r2).slice(0, 150)}`)
  const t3 = await open(side.url + '/')
  const base = []; for (let i = 0; i < 3; i++) base.push((await timed(t3, ['click', '#b']))[0])
  console.log(`[probe] 보통: click ${base}`)
  assert.ok(Math.min(...out) - Math.min(...base) < 600, `멈춘 프레임 쪽 늘어남 ${Math.min(...out) - Math.min(...base)}ms`)
})

test('늦은 풀림(0.9초 뒤 튕김): 답에는 없고 다음 동작에도 영영 안 알린다', async () => {
  const t = await open(side.url + '/latelink')
  const [ms, r] = await timed(t, ['click', '#go'])
  console.log(`[probe] latebounce reply ${ms}ms reason=${reasonOf(r)}`)
  await sleep(4500)
  const g = await run(t, ['eval', 'location.pathname'])
  console.log(`[probe] 뒤 동작: ${JSON.stringify(g).slice(0, 120)} reason=${reasonOf(g)}`)
  assert.equal(reasonOf(r) ?? reasonOf(g), 'newPasswordField', '늦게 온 풀림을 아무 답도 알리지 않음')
})

test('숨겼다 보였다: 두 번 연달아 풀림은 두 번 다 알린다', async () => {
  const t = await open(side.url + '/toggle')
  const a = await run(t, ['click', '#show']); assert.equal(reasonOf(a), 'newPasswordField')
  await run(t, ['click', '#hide'])
  const b = await run(t, ['click', '#show']); assert.equal(reasonOf(b), 'newPasswordField')
})

test('화면 밖·투명 칸은 보이는 칸이 아니다', async () => {
  const t = await open(side.url + '/')
  const o = await run(t, ['open', side.url + '/offscreen'])
  assert.equal(reasonOf(o), null, '화면 밖(left:-9999px)·opacity:0 칸을 보이는 칸으로 셈')
})
