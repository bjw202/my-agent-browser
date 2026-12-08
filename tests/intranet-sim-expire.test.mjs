// M6-1: 사내 흉내 사이트 — 풀림 꼴 넷·기본 인증·도는 중 바꾸기
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { startSim } from '../scripts/intranet-sim/server.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { username, password } = JSON.parse(fs.readFileSync(path.join(root, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts[0]
const get = (url, headers = {}) => fetch(url, { redirect: 'manual', headers })

async function loginAt(login, app, nextPath = '/') {
  const r1 = await fetch(`${login}/login?next=${encodeURIComponent(app + nextPath)}`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }),
  })
  const r2 = await get(r1.headers.get('location'))
  return r2.headers.get('set-cookie').split(';')[0]
}
const loginSim = (sim, p) => loginAt(sim.login, sim.app, p)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('꼴마다 세션 없는 요청의 응답이 그 꼴이고, 세션 있는 요청은 업무 쪽', async () => {
  const sim = await startSim()
  try {
    const cookie = await loginSim(sim, '/list')
    for (const mode of ['redirect', 'frame', 'alert', 'same200']) {
      sim.setExpireMode(mode)
      const ok = await get(sim.app + '/list', { cookie })
      assert.equal(ok.status, 200)
      assert.match(await ok.text(), /목록/)
    }
    sim.setExpireMode('redirect')
    const r = await get(sim.app + '/list')
    assert.equal(r.status, 302)
    assert.equal(new URL(r.headers.get('location')).origin, sim.login)

    sim.setExpireMode('same200')
    const s = await get(sim.app + '/list')
    assert.equal(s.status, 200)
    const sb = await s.text()
    assert.match(sb, /type="password"/)
    assert.doesNotMatch(sb, /<h1>목록<\/h1>/)

    sim.setExpireMode('alert')
    const a = await get(sim.app + '/list')
    assert.equal(a.status, 200)
    const ab = await a.text()
    assert.match(ab, /alert\(/)
    assert.ok(ab.includes('/login?next='))
    assert.match(ab, /location/)

    sim.setExpireMode('frame')
    const fs0 = await (await get(sim.app + '/frames')).text()
    assert.match(fs0, /<frameset/)
    const srcs = [...fs0.matchAll(/<frame [^>]*src="([^"]+)"/g)].map((m) => m[1])
    assert.equal(srcs.length, 3)
    let withLogin = 0
    for (const src of srcs) {
      const fr = await get(sim.app + src)
      assert.equal(fr.status, 200)
      if (/type="password"/.test(await fr.text())) withLogin++
    }
    assert.equal(withLogin, 1)
    // 세션 있으면 세 프레임 다 업무 쪽
    for (const src of srcs) assert.doesNotMatch(await (await get(sim.app + src, { cookie })).text(), /type="password"/)
  } finally { await sim.close() }
})

test('시작 옵션 expireMode, 모르는 꼴은 거절', async () => {
  const sim = await startSim({ expireMode: 'same200' })
  try {
    assert.equal((await get(sim.app + '/')).status, 200)
    assert.throws(() => sim.setExpireMode('nope'))
  } finally { await sim.close() }
})

test('업무 쪽 늘리기: frameset·비밀번호 칸 쪽·숨은 비밀번호 칸 쪽', async () => {
  const sim = await startSim()
  try {
    const cookie = await loginSim(sim)
    const fsx = await (await get(sim.app + '/frames', { cookie })).text()
    assert.match(fsx, /<frameset/)
    const pw = await (await get(sim.app + '/account/password', { cookie })).text()
    assert.ok((pw.match(/type="password"/g) ?? []).length >= 1)
    const hid = await (await get(sim.app + '/account/hidden', { cookie })).text()
    assert.match(hid, /display:\s*none/)
    assert.match(hid, /width:\s*0/)
    assert.doesNotMatch(hid.replace(/<input[^>]*>/g, ''), /type="password"/)
  } finally { await sim.close() }
})

test('기본 인증 쪽: 자격 없으면 401+WWW-Authenticate, 맞으면 200, 틀리면 401', async () => {
  const sim = await startSim()
  try {
    const r = await get(sim.app + '/basic/')
    assert.equal(r.status, 401)
    assert.match(r.headers.get('www-authenticate'), /^Basic realm="[^"]+"/)
    const auth = (u, p) => ({ authorization: 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') })
    const ok = await get(sim.app + '/basic/', auth(username, password))
    assert.equal(ok.status, 200)
    assert.equal((await get(sim.app + '/basic/', auth(username, password + 'x'))).status, 401)
  } finally { await sim.close() }
})

test('expireAll 은 다음 요청부터 먹는다', async () => {
  const sim = await startSim()
  try {
    const cookie = await loginSim(sim, '/list')
    assert.equal((await get(sim.app + '/list', { cookie })).status, 200)
    sim.expireAll()
    assert.equal((await get(sim.app + '/list', { cookie })).status, 302)
    const c2 = await loginSim(sim, '/list')
    assert.equal((await get(sim.app + '/list', { cookie: c2 })).status, 200)
  } finally { await sim.close() }
})

test('sessionMaxSec: 쉬지 않고 요청해도 로그인 뒤 그 초가 지나면 끝난다', async () => {
  const sim = await startSim({ sessionMaxSec: 1.5 })
  try {
    const cookie = await loginSim(sim, '/list')
    const end = Date.now() + 1000
    while (Date.now() < end) { assert.equal((await get(sim.app + '/list', { cookie })).status, 200); await sleep(150) }
    await sleep(900)
    assert.equal((await get(sim.app + '/list', { cookie })).status, 302)
  } finally { await sim.close() }
})

test('명령줄: 시작 줄만 출력, 표준 입력 expire·mode 가 먹는다, 127.0.0.1', async () => {
  const child = spawn(process.execPath, [path.join(root, 'scripts/intranet-sim/server.mjs'), '--expire-mode', 'alert'], { stdio: ['pipe', 'pipe', 'pipe'] })
  let out = ''
  let err = ''
  child.stdout.on('data', (d) => { out += d })
  child.stderr.on('data', (d) => { err += d })
  try {
    await new Promise((res, rej) => { const t = setInterval(() => { if (out.includes('\n')) { clearInterval(t); res() } }, 20); setTimeout(() => rej(new Error('시작 줄 없음')), 5000) })
    const o = JSON.parse(out.split('\n')[0])
    assert.equal(new URL(o.app).hostname, '127.0.0.1')
    assert.match(await (await get(o.app + '/')).text(), /alert\(/)
    const cookie = await loginAt(o.login, o.app)
    assert.equal((await get(o.app + '/', { cookie })).status, 200)
    child.stdin.write('expire\nmode same200\n')
    await sleep(400)
    const r = await get(o.app + '/', { cookie })
    assert.equal(r.status, 200)
    assert.match(await r.text(), /type="password"/)
    assert.equal(out.trim().split('\n').length, 1)
    assert.ok(!out.includes(password) && !err.includes(password))
  } finally { child.kill() }
})

test('비밀번호 글자는 accounts.json 에만(이 시험 파일·서버 파일에 없음)', () => {
  for (const f of ['tests/intranet-sim-expire.test.mjs', 'scripts/intranet-sim/server.mjs']) {
    assert.ok(!fs.readFileSync(path.join(root, f), 'utf8').includes(password), f)
  }
})
