// M12-4(G39): 이름 붙인 상주 실행. 시험 모드 실제 앱 + 흉내 쪽(127.0.0.1). 임시 MAB_HOME, 짧은 /tmp 엔진 소켓 폴더, 조용한 모드.
// 앱을 띄우므로 주인 키보드 포커스·운영체제 창은 건드리지 않는다(앞 앱 이름이 앞뒤로 같음을 마지막에 본다).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm124-'))
const sockDir = fs.mkdtempSync('/tmp/m124s-')
const FAKE_TOKEN = 'ws://127.0.0.1:1/' + 'a1'.repeat(32)
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const { hoistTopLevel } = await import(path.join(root, 'src/cli/resident.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PAGES = {
  '/plain': '<!doctype html><meta charset=utf-8><title>평범한 쪽</title><body>안녕<input id=q></body>',
  '/pw': '<!doctype html><meta charset=utf-8><title>로그인 쪽</title><body><input type=password id=p value="zzpw-9876"></body>',
}
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGES[q.url.split('?')[0]] ?? '') })
await new Promise((r) => web.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${web.address().port}`
const lbase = base.replace('127.0.0.1', 'localhost') // 비밀번호 칸이 나온 호스트는 로그인 사이트가 되므로(D-18) 그런 쪽은 다른 호스트 이름으로
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(알 수 없음)' } }
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const mab = (args, env = {}) => new Promise((resolve) => {
  const c = spawn(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  let err = ''
  c.stdout.on('data', (d) => (out += d))
  c.stderr.on('data', (d) => (err += d))
  c.on('close', (code) => resolve({ code, out, err }))
})
const list = async () => JSON.parse((await mab(['js', '--list'])).out).residents
let app
let frontBefore
let appPid
const started = []
test.before(async () => {
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m124s-') && !sockDir.startsWith('/tmp/mab-ab-'))
  frontBefore = front()
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  appPid = app.pid
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), log.slice(-200))
})
test.after(async () => {
  for (const r of await list().catch(() => [])) { try { process.kill(r.pid) } catch {} } // 남았으면 내가 띄운 것만
  app?.kill('SIGTERM')
  await sleep(2500)
  if (app && app.exitCode === null) app.kill('SIGKILL')
  web.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})
const newSpace = async (name, url) => { const d = (await send({ op: 'space-create', name, url })).data; await sleep(900); return d }

test('꼭대기 선언 바꾸기: 꼭대기 var·let·const 이름 = 만 바꾸고 안쪽·글자 안은 그대로', () => {
  assert.equal(hoistTopLevel('var n = 41'), 'globalThis.n = 41')
  assert.equal(hoistTopLevel('const a = 1; let b = 2\nvar c = 3'), 'globalThis.a = 1; globalThis.b = 2\nglobalThis.c = 3')
  assert.equal(hoistTopLevel('function f(){ var z = 1; return z }\nvar y = "var q = 1"'), 'function f(){ var z = 1; return z }\nglobalThis.y = "var q = 1"')
  assert.equal(hoistTopLevel('if (x) { const k = 1 }'), 'if (x) { const k = 1 }')
})

test('같은 이름은 변수가 이어지고 다른 이름은 따로, 호출당 시간 중앙값을 적는다', async () => {
  const s = await newSpace('상주 시험', `${base}/plain`)
  const a1 = await mab(['js', '--keep', 'ra', '--space', s.space, '-e', 'var n = 41'])
  assert.equal(a1.code, 0, a1.err)
  const a2 = await mab(['js', '--keep', 'ra', '-e', 'n + 1'])
  assert.deepEqual([a2.code, a2.out], [0, '42\n'], a2.err)
  const b1 = await mab(['js', '--keep', 'rb', '--space', s.space, '-e', 'typeof n'])
  assert.equal(b1.out, 'undefined\n', '다른 이름은 변수가 따로')
  // await 를 쓰는 호출에서도 꼭대기 선언이 이어진다
  const t = s.tab
  const w1 = await mab(['js', '--keep', 'ra', '-e', `const tt = tab("${t}"); const ttl = await tt.title()`])
  assert.deepEqual([w1.code, w1.out], [0, ''], w1.err)
  assert.equal((await mab(['js', '--keep', 'ra', '-e', 'await tt.title()'])).out, '평범한 쪽\n', 'await 한 식은 그 값을 돌려준다')
  const w2 = await mab(['js', '--keep', 'ra', '-e', 'return tt.id + ":" + ttl'])
  assert.equal(w2.out, `${t}:평범한 쪽\n`, w2.err)
  // 시간: 상주 호출 vs 새로 띄우는 mab js (같은 한 줄 요청)
  const med = (xs) => xs.sort((x, y) => x - y)[Math.floor(xs.length / 2)]
  const timeIt = async (args, n = 9) => { const xs = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); const r = await mab(args); assert.equal(r.code, 0, r.err); xs.push(performance.now() - t0) } return med(xs) }
  const resident = await timeIt(['js', '--keep', 'ra', '-e', `await tab("${t}").title()`])
  const fresh = await timeIt(['js', '-e', `return await tab("${t}").title()`])
  console.log(`호출당 시간 중앙값: 상주 ${resident.toFixed(0)}ms · 새로 띄운 mab js ${fresh.toFixed(0)}ms`)
  assert.ok(resident < 5000 && fresh < 5000)
  const rows = await list()
  assert.deepEqual(rows.map((r) => r.name).sort(), ['ra', 'rb'])
})

test('소켓 폴더 0700·소켓 0600, 같은 이름 두 호출은 차례로', async () => {
  const dir = path.join(home, 'res')
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700)
  assert.equal(fs.statSync(path.join(dir, 'ra.sock')).mode & 0o777, 0o600)
  const A = mab(['js', '--keep', 'ra', '-e', 'await new Promise((r) => setTimeout(r, 700)); globalThis.order = (globalThis.order ?? "") + "A"'])
  await sleep(150)
  const B = mab(['js', '--keep', 'ra', '-e', 'globalThis.order = (globalThis.order ?? "") + "B"'])
  await Promise.all([A, B])
  assert.equal((await mab(['js', '--keep', 'ra', '-e', 'order'])).out, 'AB\n')
})

test('다리 주소·토큰이 상주 실행의 환경·인자·답에 없다', async () => {
  const s = await newSpace('토큰 시험', `${base}/plain`)
  const r = await mab(['js', '--keep', 'rt', '--space', s.space, '-e', '1'], { AGENT_BROWSER_CDP: FAKE_TOKEN })
  assert.equal(r.code, 0, r.err)
  const pid = (await list()).find((x) => x.name === 'rt').pid
  const env = execFileSync('ps', ['eww', '-p', String(pid)], { encoding: 'utf8' })
  const args = execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  for (const [what, text] of [['환경', env], ['인자', args], ['답', r.out + r.err]]) {
    assert.ok(!text.includes('a1'.repeat(32)), `${what}에 토큰이 있다`)
    assert.ok(!/AGENT_BROWSER/.test(text) || what === '답', `${what}에 AGENT_BROWSER 가 있다`)
  }
  assert.ok(!/AGENT_BROWSER_CDP=/.test(env))
  const fromInside = await mab(['js', '--keep', 'rt', '-e', 'typeof process'])
  assert.ok(!fromInside.out.includes('a1'))
  assert.ok(!/AGENT_BROWSER|127\.0\.0\.1:\d+\/[0-9a-f]{20}/.test(JSON.stringify(await list())))
})

test('쿠키 값은 상주 실행 안에서도 가려지고(지우기는 거절), 비밀번호 칸 입력은 거절된다', async () => {
  const s = await newSpace('비밀 시험', `${lbase}/plain`)
  const t = s.tab
  assert.equal((await send({ op: 'run', tab: t, args: ['eval', "document.cookie = 'sid=ckval7777xyz; path=/'; 1"] })).ok, true)
  const direct = await send({ op: 'run', tab: t, args: ['cookies', 'get'] })
  const viaRes = await mab(['js', '--keep', 'rs', '--space', s.space, '-e', `JSON.stringify(await tab("${t}").run("cookies", "get"))`])
  assert.equal(direct.ok, true)
  assert.ok(!JSON.stringify(direct).includes('ckval7777xyz'), '한 줄 명령도 값을 가린다(기준)')
  assert.equal(viaRes.code, 0, viaRes.err)
  assert.ok(!(viaRes.out + viaRes.err).includes('ckval7777xyz'), '상주 실행 답에도 쿠키 값이 없다')
  assert.match(viaRes.out, /"name":"sid"/, '이름은 보인다')
  const clearDirect = await send({ op: 'run', tab: t, args: ['cookies', 'clear'] })
  const clearRes = await mab(['js', '--keep', 'rs', '-e', `await tab("${t}").run("cookies", "clear")`])
  assert.deepEqual([clearDirect.ok, clearDirect.code], [false, 'usage'])
  assert.equal(clearRes.code, 2)
  assert.match(clearRes.err, /\[usage/)
  // 쪽에 비밀번호 칸이 생기게 한 뒤 그 칸에 넣기
  const add = await mab(['js', '--keep', 'rs', '-e', `await tab("${t}").eval(() => { const i = document.createElement('input'); i.type = 'password'; i.id = 'pp'; document.body.append(i); return 1 })`])
  assert.equal(add.code, 0, add.err)
  const fill = await mab(['js', '--keep', 'rs', '-e', `await tab("${t}").run("fill", "#pp", "mypw-5555")`])
  assert.equal(fill.code, 1, fill.out)
  assert.match(fill.err, /\[(secret_input|strict_tab)/)
  assert.ok(!(fill.out + fill.err).includes('mypw-5555'))
  const read = await mab(['js', '--keep', 'rs', '-e', `await tab("${t}").value("#pp")`])
  assert.equal(read.code, 1)
  assert.match(read.err, /\[(secret_input|strict_tab)/)
})

test('묶기: 작업 공간 밖 탭·새 작업 공간은 거절, 새 탭은 묶인 작업 공간에 열린다', async () => {
  const s1 = await newSpace('묶음 하나', `${base}/plain`)
  const s2 = await newSpace('묶음 둘', `${base}/plain`)
  const out = await mab(['js', '--keep', 'rbd', '--space', s1.space, '-e', `await tab("${s2.tab}").title()`])
  assert.equal(out.code, 1)
  assert.match(out.err, /\[bind_outside/)
  const ns = await mab(['js', '--keep', 'rbd', '-e', 'await newSpace("x")'])
  assert.match(ns.err, /\[bind_outside/)
  const nt = await mab(['js', '--keep', 'rbd', '-e', 'const p = await newTab("about:blank"); return p.id'])
  assert.equal(nt.code, 0, nt.err)
  const sp = (await send({ op: 'space-list' })).data.spaces.find((x) => x.id === s1.space)
  assert.ok(sp.tabs.includes(nt.out.trim()), '새 탭은 묶인 작업 공간 안')
  const other = await mab(['js', '--keep', 'rbd', '-e', `await tab("${s2.tab}").run("get", "title")`])
  assert.match(other.err, /\[bind_outside/)
  const bad = await mab(['js', '--keep', 'rbd', '--space', 's999', '-e', '1'])
  assert.equal(bad.code, 0, '이미 떠 있으면 --space 는 처음 묶은 곳이 그대로(다시 묶지 않음)')
})

test('로그인한 탭에는 처음부터 묶이지 못한다', async () => {
  const s = await newSpace('로그인 쪽', `${lbase}/pw`)
  await sleep(700)
  await send({ op: 'run', tab: s.tab, args: ['get', 'title'] }) // 앱이 비밀번호 칸을 알게 한다
  const tl = (await send({ op: 'tab-list' })).data.tabs.find((t) => t.id === s.tab)
  assert.equal(tl.strict, true)
  const before = (await list()).length
  const r = await mab(['js', '--keep', 'rl', '--space', s.space, '-e', '1'])
  assert.equal(r.code, 1)
  assert.match(r.err, /\[strict_tab/)
  assert.equal((await list()).length, before, '상주 실행이 남지 않음')
})

test('묶인 탭이 도중에 로그인한 탭이 되면 그 뒤 호출은 거절된다', async () => {
  const s = await newSpace('도중 로그인', `${base}/plain`)
  await sleep(700)
  const ok = await mab(['js', '--keep', 'rm', '--space', s.space, '-e', `await tab("${s.tab}").title()`])
  assert.equal(ok.code, 0, ok.err)
  const go = await mab(['js', '--keep', 'rm', '-e', `await tab("${s.tab}").goto("${lbase}/pw")`])
  assert.equal(go.code, 0, go.err)
  await sleep(500)
  const next = await mab(['js', '--keep', 'rm', '-e', `await tab("${s.tab}").title()`])
  const later = await mab(['js', '--keep', 'rm', '-e', `await tab("${s.tab}").title()`])
  assert.equal(later.code, 1, later.out)
  assert.match(later.err, /\[strict_tab/)
  assert.match(next.err, /\[strict_tab/, '로그인한 탭이 된 것을 안 뒤 첫 호출부터 거절')
  assert.ok(!(next.out + next.err + later.out + later.err).includes('zzpw-9876'))
})

test('오래 안 쓰면 스스로 끝난다', async () => {
  const s = await newSpace('한가함', `${base}/plain`)
  const r = await mab(['js', '--keep', 'ri', '--space', s.space, '-e', '1'], { MAB_RESIDENT_IDLE_MS: '1200' })
  assert.equal(r.code, 0, r.err)
  const pid = (await list()).find((x) => x.name === 'ri').pid
  for (let i = 0; i < 40 && alive(pid); i++) await sleep(150)
  assert.equal(alive(pid), false)
  assert.ok(!(await list()).some((x) => x.name === 'ri'))
})

test('--stop 뒤 그 프로세스는 없고(pid), 없는 이름은 한 줄 거절', async () => {
  const rows = await list()
  assert.ok(rows.length >= 2)
  for (const r of rows) {
    const st = await mab(['js', '--stop', r.name])
    assert.equal(st.code, 0, st.err)
    assert.equal(alive(r.pid), false, `${r.name} pid ${r.pid} 가 남음`)
  }
  assert.deepEqual(await list(), [])
  const none = await mab(['js', '--stop', 'nope'])
  assert.equal(none.code, 2)
  assert.match(none.err, /\[usage\]/)
  assert.equal((await mab(['js', '--keep', 'bad name!', '-e', '1'])).code, 2)
})

test('앞 앱 이름이 시험 앞뒤로 같다', () => assert.equal(front(), frontBefore))

test('앱이 꺼지면 상주 실행도 스스로 끝난다(마지막 시험)', async () => {
  const s = await newSpace('앱 끄기', `${base}/plain`)
  const r = await mab(['js', '--keep', 'rz', '--space', s.space, '-e', '1'], { MAB_RESIDENT_POLL_MS: '300' })
  assert.equal(r.code, 0, r.err)
  const pid = (await list()).find((x) => x.name === 'rz').pid
  app.kill('SIGTERM')
  for (let i = 0; i < 60 && app.exitCode === null; i++) await sleep(250)
  assert.notEqual(app.exitCode === null && app.signalCode === null, true, '앱이 꺼졌다')
  for (let i = 0; i < 60 && alive(pid); i++) await sleep(250)
  assert.equal(alive(pid), false, '앱 끄기 뒤 상주 실행이 남음')
  assert.equal((await list()).length, 0)
})
