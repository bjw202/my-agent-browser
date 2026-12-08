// M4-1: 사내 흉내 사이트
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { startSim } from '../scripts/intranet-sim/server.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ACC = path.join(root, 'scripts/intranet-sim/accounts.json')
const { username, password } = JSON.parse(fs.readFileSync(ACC, 'utf8')).accounts[0]
const get = (url, cookie) => fetch(url, { redirect: 'manual', headers: cookie ? { cookie } : {} })
const post = (url, user, pw) => fetch(url, {
  method: 'POST', redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ username: user, password: pw }),
})

// 로그인해서 업무 쪽 쿠키를 돌려준다
async function login(sim, nextPath = '/') {
  const r1 = await post(`${sim.login}/login?next=${encodeURIComponent(sim.app + nextPath)}`, username, password)
  assert.equal(r1.status, 302)
  const sso = r1.headers.get('location')
  assert.ok(sso.startsWith(`${sim.app}/sso`))
  const r2 = await get(sso)
  assert.equal(r2.status, 302)
  const setCookie = r2.headers.get('set-cookie')
  return { setCookie, cookie: setCookie.split(';')[0], next: r2.headers.get('location') }
}

test('127.0.0.1 에만 열리고 두 출처는 포트가 다르다', async () => {
  const sim = await startSim()
  try {
    assert.match(sim.login, /^http:\/\/127\.0\.0\.1:\d+$/)
    assert.match(sim.app, /^http:\/\/127\.0\.0\.1:\d+$/)
    assert.notEqual(sim.login, sim.app)
  } finally { await sim.close() }
  // 실행 파일로 띄워 첫 줄 JSON 과 실제 듣는 주소를 본다
  const child = spawn(process.execPath, [path.join(root, 'scripts/intranet-sim/server.mjs')], { stdio: ['ignore', 'pipe', 'pipe'] })
  try {
    const line = await new Promise((res, rej) => {
      let b = ''
      child.stdout.on('data', (d) => { b += d; if (b.includes('\n')) res(b.split('\n')[0]) })
      child.once('error', rej)
      setTimeout(() => rej(new Error('시작 줄 없음')), 5000)
    })
    const o = JSON.parse(line)
    assert.equal(new URL(o.login).hostname, '127.0.0.1')
    assert.equal((await get(o.app + '/')).status, 302)
  } finally { child.kill() }
})

test('듣는 소켓 주소가 127.0.0.1 뿐이다', async () => {
  const child = spawn(process.execPath, [path.join(root, 'scripts/intranet-sim/server.mjs')], { stdio: ['ignore', 'pipe', 'ignore'] })
  try {
    const line = await new Promise((res) => { let b = ''; child.stdout.on('data', (d) => { b += d; if (b.includes('\n')) res(b.split('\n')[0]) }) })
    const o = JSON.parse(line)
    const { execFileSync } = await import('node:child_process')
    const out = execFileSync('lsof', ['-nP', '-a', '-p', String(child.pid), '-iTCP', '-sTCP:LISTEN'], { encoding: 'utf8' })
    const addrs = out.split('\n').slice(1).filter(Boolean).map((l) => l.match(/(\S+):(\d+) \(LISTEN\)/))
    assert.equal(addrs.length, 2)
    for (const m of addrs) assert.equal(m[1], '127.0.0.1')
    assert.ok(o.app)
  } finally { child.kill() }
})

test('로그인 없이 업무 쪽 → 로그인 쪽 302, next 에 원래 주소', async () => {
  const sim = await startSim()
  try {
    for (const p of ['/', '/list', '/item/3']) {
      const r = await get(sim.app + p)
      assert.equal(r.status, 302)
      const loc = new URL(r.headers.get('location'))
      assert.equal(loc.origin, sim.login)
      assert.equal(loc.pathname, '/login')
      assert.equal(loc.searchParams.get('next'), sim.app + p)
    }
  } finally { await sim.close() }
})

test('시험 계정 로그인 → 업무 첫 화면, 쿠키에 Expires·Max-Age 없음', async () => {
  const sim = await startSim()
  try {
    const form = await (await get(`${sim.login}/login`)).text()
    assert.match(form, /name="username"/)
    assert.match(form, /type="password" name="password"/)
    const { setCookie, cookie, next } = await login(sim, '/')
    assert.ok(/httponly/i.test(setCookie))
    assert.ok(!/expires|max-age/i.test(setCookie))
    const home = await get(sim.app + next, cookie)
    assert.equal(home.status, 200)
    assert.match(await home.text(), /업무 첫 화면/)
    const list = await (await get(sim.app + '/list', cookie)).text()
    assert.equal((list.match(/\/item\/\d+/g) ?? []).length, 10)
    assert.match(await (await get(sim.app + '/item/4', cookie)).text(), /상세/)
  } finally { await sim.close() }
})

test('틀린 비밀번호는 거절되고 같은 표는 한 번만 쓴다', async () => {
  const sim = await startSim()
  try {
    const bad = await post(`${sim.login}/login`, username, password + 'x')
    assert.equal(bad.status, 401)
    assert.match(await bad.text(), /아이디 또는 비밀번호가 틀렸습니다/)
    const r1 = await post(`${sim.login}/login`, username, password)
    const sso = r1.headers.get('location')
    assert.equal((await get(sso)).status, 302)
    assert.equal((await get(sso)).status, 400)
  } finally { await sim.close() }
})

test('sessionSec 2: 로그인 → 3초 쉼 → 다시 로그인 쪽', async () => {
  const sim = await startSim({ sessionSec: 2 })
  try {
    const { cookie } = await login(sim, '/list')
    assert.equal((await get(sim.app + '/list', cookie)).status, 200)
    await new Promise((r) => setTimeout(r, 3000))
    const r = await get(sim.app + '/list', cookie)
    assert.equal(r.status, 302)
    assert.equal(new URL(r.headers.get('location')).origin, sim.login)
  } finally { await sim.close() }
})

test('비밀번호 글자는 레포 안에서 accounts.json 에만 있고, 서버 출력에도 없다', async () => {
  const hits = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['.git', 'node_modules'].includes(e.name)) continue
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (fs.statSync(p).size < 5e6 && fs.readFileSync(p).includes(password)) hits.push(path.relative(root, p))
    }
  }
  walk(root)
  assert.deepEqual(hits, ['scripts/intranet-sim/accounts.json'])
  // 로그인(맞는 것·틀린 것)을 겪은 서버의 출력에 비밀번호 0회
  const child = spawn(process.execPath, [path.join(root, 'scripts/intranet-sim/server.mjs')], { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', (d) => { out += d })
  child.stderr.on('data', (d) => { out += d })
  try {
    await new Promise((res) => { const t = setInterval(() => { if (out.includes('\n')) { clearInterval(t); res() } }, 20) })
    const o = JSON.parse(out.split('\n')[0])
    await post(`${o.login}/login`, username, password + 'x')
    await post(`${o.login}/login`, username, password)
    await new Promise((r) => setTimeout(r, 200))
  } finally { child.kill() }
  assert.ok(!out.includes(password))
})
