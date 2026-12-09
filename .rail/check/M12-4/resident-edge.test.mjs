// M12-4 확인: 상주 실행의 어긴 경우 재현. 임시 MAB_HOME·짧은 /tmp 소켓 폴더·시험 모드 앱. 끝나면 내가 띄운 것만 닫는다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'c124-'))
const sockDir = fs.mkdtempSync('/tmp/c124s-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><meta charset=utf-8><title>쪽</title><body>안녕</body>') })
await new Promise((r) => web.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${web.address().port}`
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const mab = (args) => new Promise((resolve) => {
  const c = spawn(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], { env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = '', err = ''
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (err += d))
  c.on('close', (code) => resolve({ code, out, err }))
})
const list = async () => JSON.parse((await mab(['js', '--list'])).out).residents
// 이 폴더의 --serve 프로세스를 모두 센다(내 MAB_HOME 것만: 환경까지 보기 어려우니 명령줄의 이름으로)
const serving = (name) => execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).split('\n').filter((l) => l.includes('resident.mjs --serve ' + name + ' ')).map((l) => Number(l.trim().split(/\s+/)[0]))
let app
test.before(async () => {
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d)); app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), log.slice(-200))
})
test.after(async () => {
  for (const n of ['race', 'cc', 'dd']) for (const p of serving(n)) { try { process.kill(p) } catch {} }
  app?.kill('SIGTERM'); await sleep(2500); if (app && app.exitCode === null) app.kill('SIGKILL')
  web.close(); fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sockDir, { recursive: true, force: true })
})

test('같은 이름 첫 호출 둘이 동시에 와도 상주 실행은 하나, --stop 뒤 프로세스 0', async () => {
  const s = (await send({ op: 'space-create', name: 'race', url: `${base}/` })).data
  await sleep(800)
  const [a, b] = await Promise.all([mab(['js', '--keep', 'race', '--space', s.space, '-e', 'var n = 1']), mab(['js', '--keep', 'race', '--space', s.space, '-e', 'var n = 2'])])
  assert.deepEqual([a.code, b.code], [0, 0], a.err + b.err)
  const pids = serving('race')
  await mab(['js', '--stop', 'race'])
  await sleep(500)
  const left = serving('race').filter(alive)
  for (const p of left) { try { process.kill(p) } catch {} }
  assert.deepEqual(left, [], `--stop 뒤에도 남은 프로세스 ${left} (처음 뜬 것 ${pids})`)
  assert.equal(pids.length, 1, `상주 실행 프로세스가 ${pids.length}개 떴다`)
})

test('같은 이름 const 를 다시 선언해도 호출이 거절되지 않는다', async () => {
  const s = (await send({ op: 'space-create', name: 'cc', url: `${base}/` })).data
  await sleep(800)
  const a = await mab(['js', '--keep', 'cc', '--space', s.space, '-e', 'const total = 1'])
  const b = await mab(['js', '--keep', 'cc', '-e', 'const total = 2'])
  const c = await mab(['js', '--keep', 'cc', '-e', 'total'])
  await mab(['js', '--stop', 'cc'])
  assert.deepEqual([a.code, b.code, c.out], [0, 0, '2\n'], `a=${a.err} b=${b.err} c=${c.out}${c.err}`)
})

test('구조 분해·함수 선언도 await 가 든 호출 사이에서 이어진다', async () => {
  const s = (await send({ op: 'space-create', name: 'dd', url: `${base}/` })).data
  await sleep(800)
  const t = s.tab
  const a = await mab(['js', '--keep', 'dd', '--space', s.space, '-e', `const { url, title } = { url: await tab("${t}").url(), title: await tab("${t}").title() }; async function grab() { return await tab("${t}").title() }`])
  const b = await mab(['js', '--keep', 'dd', '-e', 'return title'])
  const c = await mab(['js', '--keep', 'dd', '-e', 'return await grab()'])
  await mab(['js', '--stop', 'dd'])
  assert.equal(a.code, 0, a.err)
  assert.equal(b.out, '쪽\n', `구조 분해 변수: ${b.err}`)
  assert.equal(c.out, '쪽\n', `함수 선언: ${c.err}`)
})
