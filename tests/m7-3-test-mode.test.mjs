// M7-3 시험 모드 격리: MAB_TEST_MODE=1 만으로는 도우미 길이 열리지 않는다(앱 자리가 기본 자리가 아니어야 하고, 채울 쪽은 127.0.0.1·localhost·[::1]).
// 실제 앱 시험은 HOME 을 바꾸지 않는다(키체인 창 사고, 2026-12-08). "기본 자리로 뜬 앱"은 시험 모드를 끄기만 하는 MAB_TEST_AS_OWNER_HOME=1 로 흉내 낸다. 주인의 진짜 앱 자리는 쓰지 않는다. 가짜 계정만.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { HELPER_ORIGIN_MSG, createHandler, isLocalOrigin } from '../src/main/commands.mjs'
import { defaultMabHome, isTestProfile, needsMockKeychain } from '../src/main/paths.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ENDPOINT = `ws://127.0.0.1:49250/${'e'.repeat(64)}`

test('판정 함수(가짜 env 와 홈 경로 인자): 기본 자리·끝 빗금·.. 섞인 기본 자리는 시험 모드 아님, 다른 자리는 시험 모드, 환경 변수 없으면 아님', () => {
  const home = '/nonexistent-m73-home' // 이 폴더는 없다: 경로 글자만 쓴다
  const def = path.join(home, 'Library', 'Application Support', 'my-agent-browser')
  const T = { MAB_TEST_MODE: '1' }
  assert.equal(isTestProfile(T, home), false, 'MAB_HOME 없음 = 기본 자리')
  assert.equal(isTestProfile({ ...T, MAB_HOME: def }, home), false)
  assert.equal(isTestProfile({ ...T, MAB_HOME: def + '/' }, home), false)
  assert.equal(isTestProfile({ ...T, MAB_HOME: path.join(def, 'x', '..') }, home), false)
  assert.equal(isTestProfile({ ...T, MAB_HOME: def + '/../my-agent-browser//' }, home), false)
  assert.equal(isTestProfile({ ...T, MAB_HOME: '' }, home), false)
  assert.equal(isTestProfile({ ...T, MAB_HOME: '/nonexistent-m73-other' }, home), true)
  assert.equal(isTestProfile({ MAB_HOME: '/nonexistent-m73-other' }, home), false, 'MAB_TEST_MODE 없음')
  assert.equal(isTestProfile({ MAB_TEST_MODE: '0', MAB_HOME: '/nonexistent-m73-other' }, home), false)
  // 끄기만 하는 변수: 다른 자리여도 시험 모드가 아니다(켜는 길은 없다)
  assert.equal(isTestProfile({ ...T, MAB_HOME: '/nonexistent-m73-other', MAB_TEST_AS_OWNER_HOME: '1' }, home), false)
  assert.equal(isTestProfile({ MAB_TEST_AS_OWNER_HOME: '1', MAB_HOME: '/nonexistent-m73-other' }, home), false)
  // 심볼릭 링크: 기본 자리를 가리키면 기본 자리, 아니면 시험 모드(임시 폴더 안에서만 만든다)
  const tmp = fs.mkdtempSync('/tmp/m73u-')
  try {
    const realHome = path.join(tmp, 'h')
    const realDef = path.join(realHome, 'Library', 'Application Support', 'my-agent-browser')
    fs.mkdirSync(realDef, { recursive: true })
    fs.symlinkSync(realDef, path.join(tmp, 'link'))
    fs.mkdirSync(path.join(tmp, 'elsewhere'))
    fs.symlinkSync(path.join(tmp, 'elsewhere'), path.join(tmp, 'link2'))
    assert.equal(isTestProfile({ ...T, MAB_HOME: path.join(tmp, 'link') }, realHome), false)
    assert.equal(isTestProfile({ ...T, MAB_HOME: path.join(tmp, 'link2') }, realHome), true)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('흉내 키체인 판정: 표지(MAB_TEST_MODE=1 또는 MAB_QUIET=1)가 있고 앱 자리가 기본 자리가 아닐 때만(맥), MAB_HOME 만 주면 아님', () => {
  const home = '/x/fakehome'
  const tmp = { MAB_HOME: '/tmp/m710-x' }
  assert.equal(needsMockKeychain({ MAB_TEST_MODE: '1', ...tmp }, 'darwin', home), true)
  assert.equal(needsMockKeychain({ MAB_QUIET: '1', ...tmp }, 'darwin', home), true)
  assert.equal(needsMockKeychain({ MAB_TEST_MODE: '1' }, 'darwin', home), false) // 기본 자리(MAB_HOME 없음)
  assert.equal(needsMockKeychain({ MAB_TEST_MODE: '1', MAB_HOME: home + '/Library/Application Support/my-agent-browser' }, 'darwin', home), false) // 기본 자리를 직접 적어도
  assert.equal(needsMockKeychain({ MAB_HOME: '/x/.mab-demo' }, 'darwin', home), false)
  assert.equal(needsMockKeychain({}, 'darwin', home), false)
  assert.equal(needsMockKeychain({ MAB_TEST_MODE: '1', ...tmp }, 'linux', home), false)
})

// 시험·확인·리허설에서 Electron 을 띄우는 곳은 모두 HOME 을 바꾸지 않고 MAB_TEST_MODE=1 이나 MAB_QUIET=1 을 준다(키체인 창·주인 프로필 사고 방지).
test('정적: tests·scripts·checks 의 Electron 띄우는 곳은 HOME 을 안 바꾸고 시험 모드나 조용한 모드를 준다', () => {
  const sites = []
  for (const dir of ['tests', 'scripts', 'checks']) {
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name)
        if (e.isDirectory()) {
          if (e.name !== 'node_modules') walk(f)
        } else if (/\.(mjs|js|cjs)$/.test(e.name)) {
          const src = fs.readFileSync(f, 'utf8')
          const re = /(?:spawn|execFile|exec|fork)\(([\s\S]{0,700}?)stdio/g
          let m
          while ((m = re.exec(src))) if (/electron/i.test(m[1].slice(0, 160))) sites.push({ f, line: src.slice(0, m.index).split('\n').length, call: m[1] })
        }
      }
    }
    walk(path.join(repo, dir))
  }
  assert.ok(sites.length >= 8, `찾은 곳이 너무 적음: ${sites.length}`)
  const bad = []
  for (const s of sites) {
    const okMode = /MAB_TEST_MODE\s*:\s*'1'/.test(s.call) || /MAB_QUIET\s*:\s*'1'/.test(s.call)
    const homeChange = /\bHOME\s*[:=]|USERPROFILE/.test(s.call.replace(/MAB_HOME/g, ''))
    if (!okMode || homeChange) bad.push(`${path.relative(repo, s.f)}:${s.line}`)
  }
  assert.deepEqual(bad, [])
})

// M7-10(조정자 조건): 앱(Electron)을 띄우는 모든 곳(tests·scripts·checks·.rail/check, 셸·json·감싼 함수 포함)은 임시 MAB_HOME 을 준다 — 기본 앱 자리에서 시험·확인·리허설이 돌지 않게.
// 파일 단위로 본다: 앱을 띄우는 낱말(Electron 실행 파일 경로, .bin/electron, `electron .`, npm start, spawn 인자의 electron)이 있는 파일은
// MAB_HOME 을 쓰고 표지(MAB_TEST_MODE·MAB_QUIET)를 주며 HOME 을 바꾸지 않아야 한다. 한 번 더 띄우는 곳마다 MAB_HOME 이 임시 폴더(mkdtemp·os.tmpdir·/tmp)에서 오는지도 본다.
test('정적(M7-10): 앱을 띄우는 모든 파일은 임시 MAB_HOME·표지를 주고 HOME 을 안 바꾼다', () => {
  const LAUNCH = /Electron\.app\/Contents\/MacOS|\.bin\/electron|node_modules\/electron|^\s*(?:MAB_\w+=\S+\s+)*npm (?:run )?start\b|(?:spawn|execFile|execFileSync)\([^)]{0,80}['"`]npm['"`]\s*,\s*\[\s*['"`](?:run['"`]\s*,\s*['"`])?start['"`]|(?:spawn|execFile|execFileSync|exec|execSync|fork)\([^)]{0,200}['"`]electron['"`]|['"`]electron['"`]\s*,\s*\[\s*['"`]\./m
  const files = []
  const walk = (d) => {
    if (!fs.existsSync(d)) return
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name)
      if (e.isDirectory()) {
        if (e.name !== 'node_modules') walk(f)
      } else if (/\.(mjs|js|cjs|sh|zsh|json|ts)$/.test(e.name)) files.push(f)
    }
  }
  for (const dir of ['tests', 'scripts', 'checks', '.rail/check']) walk(path.join(repo, dir))
  const self = path.join(repo, 'tests/m7-3-test-mode.test.mjs')
  const sites = []
  for (const f of files) {
    if (f === self) continue
    const src = fs.readFileSync(f, 'utf8')
    if (LAUNCH.test(src)) sites.push({ f, src })
  }
  assert.ok(sites.length >= 12, `찾은 파일이 너무 적음: ${sites.length}`)
  const bad = []
  for (const { f, src } of sites) {
    const rel = path.relative(repo, f)
    const noHome = src.replace(/MAB_HOME/g, '')
    const reasons = []
    if (!/MAB_HOME/.test(src)) reasons.push('MAB_HOME 없음')
    else if (!/mkdtemp|tmpdir\(\)|['"`]\/tmp\//.test(src)) reasons.push('임시 폴더에서 온 MAB_HOME 이 아님')
    if (!/MAB_TEST_MODE|MAB_QUIET/.test(src)) reasons.push('표지 없음')
    if (/\bHOME\s*[:=]\s*(?!process\.env\.HOME)|USERPROFILE/.test(noHome.replace(/\.HOME\b/g, ''))) reasons.push('HOME 을 바꿈')
    if (reasons.length) bad.push(`${rel}: ${reasons.join(', ')}`)
  }
  console.log(`  (정적 시험이 본 앱 띄우는 파일 ${sites.length}곳)`)
  assert.deepEqual(bad, [])
})

test('출처 판정: 127.0.0.1·localhost·[::1] 만', () => {
  for (const u of ['http://127.0.0.1:8080/a', 'http://localhost/x', 'http://[::1]:3000/']) assert.equal(isLocalOrigin(u), true, u)
  for (const u of ['https://the-internet.herokuapp.com/login', 'http://127.0.0.1.evil.com/', 'http://localhost.evil.com/', 'about:blank', '', undefined, 'not a url']) assert.equal(isLocalOrigin(u), false, String(u))
})

function fakeHandler(originUrl) {
  const filled = []
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', takeReceipt: () => ({}),
    passwordInfo: async () => ({ count: 1, values: [], focused: false }),
    helperOriginOf: () => originUrl,
    helperFill: async (id, sel, text) => (filled.push([id, sel]), true),
  }
  const handle = createHandler({ tabs, engine: { run: async () => ({ success: true, data: {} }) }, settleMs: 0, testMode: true })
  return { handle, filled }
}

test('가짜 탭: 시험 모드여도 127.0.0.1 밖 출처 탭의 도우미 채우기는 거절, 127.0.0.1 은 됨', async () => {
  const out = fakeHandler('https://the-internet.herokuapp.com/login')
  const r = await out.handle({ op: 'run', tab: 't1', args: ['fill', 'input[type=password]', 'x'], helper: true })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'secret_input')
  assert.equal(r.error, HELPER_ORIGIN_MSG)
  assert.deepEqual(out.filled, [])
  const inn = fakeHandler('http://127.0.0.1:5555/login')
  const r2 = await inn.handle({ op: 'run', tab: 't1', args: ['fill', 'input[type=password]', 'x'], helper: true })
  assert.equal(r2.ok, true)
  assert.deepEqual(inn.filled, [['t1', 'input[type=password]']])
})

test('도우미 거절 문구가 까닭을 구별한다', async () => {
  const { helperFill, HelperRefused } = await import(repo + '/scripts/helper.mjs')
  const origin = fakeHandler('https://example.com/')
  await assert.rejects(helperFill('t1', '#a', 'x', { sendFn: origin.handle }), (e) => e instanceof HelperRefused && /127\.0\.0\.1 밖/.test(e.message))
  const off = createHandler({ tabs: { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/' }, engine: { run: async () => ({}) }, settleMs: 0, testMode: false })
  await assert.rejects(helperFill('t1', '#a', 'x', { sendFn: off }), (e) => e instanceof HelperRefused && /기본 앱 자리/.test(e.message))
})

// ── 실제 앱: MAB_TEST_AS_OWNER_HOME=1 로 "기본 앱 자리로 뜬 앱"을 흉내 낸다. HOME 은 바꾸지 않고 앱 자리는 임시 폴더다. ──
test('실제 앱: 기본 앱 자리로 판정되면 MAB_TEST_MODE=1 과 helper 표지에도 도우미·사람 차례 통과가 거절, 그 변수 없이는 도우미가 되고 흉내 키체인으로 로그인 유지도 됨', { timeout: 240000 }, async () => {
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  const accounts = JSON.parse(fs.readFileSync(path.join(repo, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts[0]
  const { Engine } = await import(repo + '/src/main/engine.mjs')
  const { send } = await import(repo + '/src/cli/mab.mjs')
  const helper = await import(repo + '/scripts/helper.mjs')
  const root = fs.mkdtempSync('/tmp/m73r-')
  const ownerLike = path.join(root, 'a')
  const control = path.join(root, 'b')
  const sockDir = path.join(root, 's')
  for (const d of [ownerLike, control]) fs.mkdirSync(d)
  fs.mkdirSync(sockDir, { mode: 0o700 })
  fs.chmodSync(sockDir, 0o700)
  const ownerDefault = defaultMabHome()
  // 띄우기 전에 글로 확인: 앱 환경에 HOME 은 없고(그대로), 시험 모드·조용함이 켜져 있고, 앱 자리는 임시 폴더 아래이며 주인의 앱 자리와 다르다
  const envFor = (home, extra = {}) => {
    const env = { ...process.env, MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sockDir, MAB_TEST_MODE: '1', MAB_QUIET: '1', ...extra }
    assert.equal(env.HOME, process.env.HOME, 'HOME 이 바뀌면 안 됨')
    assert.equal(env.MAB_TEST_MODE, '1')
    assert.equal(env.MAB_QUIET, '1')
    assert.ok(home.startsWith(root + path.sep) && !home.startsWith(ownerDefault), '앱 자리가 임시 폴더 아래가 아님')
    return env
  }
  const sim = await startSim()
  const saved = { home: process.env.MAB_HOME, sock: process.env.MAB_ENGINE_SOCKET_DIR }
  const procs = []
  // 옛: 바탕 폴더 sweep → 새: 그 앱 자리의 기록으로 찾은 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  const sweep = (h) => engineRun({ home: h, sockDir }).sweep('m73')
  async function launch(home, extra) {
    process.env.MAB_HOME = home
    process.env.MAB_ENGINE_SOCKET_DIR = sockDir
    const rec = { log: '' }
    rec.app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...envFor(home, extra), MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
    procs.push(rec.app)
    rec.app.stdout.on('data', (d) => (rec.log += d))
    rec.app.stderr.on('data', (d) => (rec.log += d))
    for (let i = 0; i < 80 && !rec.log.includes('준비됨'); i++) await sleep(250)
    assert.ok(rec.log.includes('준비됨'), '앱이 뜨지 않음: ' + rec.log.slice(-300))
    assert.ok(fs.existsSync(path.join(home, 'electron')), 'Electron 자료 폴더가 임시 앱 자리 아래에 없음')
    assert.ok(rec.log.includes('키체인: 흉내'), '앱 기록에 키체인: 흉내 한 줄이 없음')
    return rec
  }
  async function stop(rec) {
    if (rec.app.exitCode === null && rec.app.signalCode === null) {
      const gone = new Promise((r) => rec.app.once('exit', r))
      rec.app.kill('SIGTERM')
      await Promise.race([gone, sleep(8000)])
      if (rec.app.exitCode === null && rec.app.signalCode === null) rec.app.kill('SIGKILL')
    }
  }
  const loginUrl = `${sim.login}/login?next=${encodeURIComponent(sim.app + '/list')}`
  try {
    // A: 기본 앱 자리로 판정되는 앱
    const a = await launch(ownerLike, { MAB_TEST_AS_OWNER_HOME: '1' })
    assert.ok(a.log.includes('시험 모드를 켜지 않음'), '앱 기록에 한 줄이 없음')
    const t = (await send({ op: 'tab-create', url: loginUrl })).data.id
    await sleep(800)
    const refusals = [
      await send({ op: 'run', tab: t, args: ['fill', 'input[name=username]', accounts.username], helper: true }),
      await send({ op: 'run', tab: t, args: ['fill', 'input[type=password]', accounts.password], helper: true }),
      await send({ op: 'run', tab: t, args: ['click', 'button[type=submit]'], helper: true }),
      await send({ op: 'human-done', tab: t, helper: true }),
      await send({ op: 'human-done', tab: t, helper: true, passOn: true }),
    ]
    for (const r of refusals) {
      assert.equal(r.ok, false)
      assert.equal(r.code, 'secret_input')
      assert.equal(JSON.stringify(r).includes(accounts.password), false)
    }
    await assert.rejects(helper.login(t, accounts, { sendFn: send }), helper.HelperRefused)
    await stop(a)
    await sweep(ownerLike)

    // B: 대조 — 그 변수 없이
    const b = await launch(control)
    assert.ok(!b.log.includes('시험 모드를 켜지 않음'))
    const t2 = (await send({ op: 'tab-create', url: loginUrl })).data.id
    await sleep(800)
    assert.equal(await helper.helperFill(t2, 'input[name=username]', accounts.username, { sendFn: send }), true)
    assert.equal(await helper.helperFill(t2, 'input[type=password]', accounts.password, { sendFn: send }), true)
    const blank = (await send({ op: 'tab-create', url: 'about:blank' })).data.id
    await sleep(500)
    const o = await send({ op: 'run', tab: blank, args: ['fill', 'input[type=password]', accounts.password], helper: true })
    assert.equal(o.ok, false)
    assert.equal(o.code, 'secret_input')
    // 로그인 유지: 흉내 키체인으로도 남기고 되살린다
    const c = await send({ op: 'run', tab: t2, args: ['click', 'button[type=submit]'], helper: true })
    assert.ok(c.ok, JSON.stringify(c).slice(0, 200))
    for (let i = 0; i < 60 && !b.log.includes('로그인을 남겼습니다'); i++) await sleep(250)
    assert.ok(b.log.includes('로그인을 남겼습니다'), '로그인을 남기지 못함: ' + b.log.slice(-300))
    await stop(b)
    await sweep(control)
    const b2 = await launch(control)
    assert.ok(b2.log.includes('로그인을 되살렸습니다'), '로그인을 되살리지 못함: ' + b2.log.slice(-300))
    for (const rec of [a, b, b2]) assert.equal(rec.log.includes(accounts.password), false)
    await stop(b2)
    await sweep(control)
  } finally {
    for (const rec of procs) if (rec.exitCode === null && rec.signalCode === null) rec.kill('SIGKILL')
    if (saved.home === undefined) delete process.env.MAB_HOME
    else process.env.MAB_HOME = saved.home
    if (saved.sock === undefined) delete process.env.MAB_ENGINE_SOCKET_DIR
    else process.env.MAB_ENGINE_SOCKET_DIR = saved.sock
    await sweep(control)
    await sim.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
