// M6-3 확인용 탐침: 앱을 시험 모드·조용함·임시 자리로 띄워 사람 차례 경계를 찌른다.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'

const repo = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const front = () => execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim()
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm63-'))
const sockDir = fs.mkdtempSync('/tmp/m63s-')
let app, sim, send, sweep, appLog = '', f0
const accounts = JSON.parse(fs.readFileSync(path.join(repo, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts[0]

before(async () => {
  f0 = front()
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send } = await import(repo + '/src/cli/mab.mjs'))
  const { Engine } = await import(repo + '/src/main/engine.mjs')
  sweep = () => new Engine({ home, socketDir: sockDir, runId: 'm63' }).sweep().catch(() => {})
  sim = await startSim()
  app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  app.stdout.on('data', (d) => (appLog += d))
  app.stderr.on('data', (d) => (appLog += d))
  for (let i = 0; i < 80 && !appLog.includes('준비됨'); i++) await sleep(250)
  assert.ok(appLog.includes('준비됨'))
})
after(async () => {
  console.log('앞 앱: 시작', f0, '끝', front())
  if (app && app.exitCode === null) { const g = new Promise((r) => app.once('exit', r)); app.kill('SIGTERM'); await Promise.race([g, sleep(8000)]); if (app.exitCode === null) app.kill('SIGKILL') }
  await sweep?.(); await sim?.close()
  fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sockDir, { recursive: true, force: true })
})
const arun = (tab, args, extra = {}) => send({ op: 'run', tab, args, ...extra })
const turnTab = async () => {
  const t = (await send({ op: 'tab-create', url: `${sim.login}/login?next=${encodeURIComponent(sim.app + '/list')}` })).data.id
  return t
}

test('큰 한도: wait-human --timeout-ms 3e9 가 곧바로 끝나면 안 된다', async () => {
  const t = await turnTab()
  const t0 = Date.now()
  const r = await Promise.race([send({ op: 'wait-human', tab: t, timeoutMs: 3_000_000_000 }, { timeoutMs: 5000 }), sleep(2500).then(() => 'still-waiting')])
  console.log('큰 한도 결과', JSON.stringify(r), Date.now() - t0, 'ms')
  assert.equal(r, 'still-waiting', '한도 30억 ms 인데 곧바로 돌아옴: ' + JSON.stringify(r))
  await send({ op: 'tab-close', tab: t })
})

test('동시 wait-human 둘, 다 했음 연타, 탭 닫힘', async () => {
  const t = await turnTab()
  const a = send({ op: 'wait-human', tab: t, timeoutMs: 15000 }, { timeoutMs: 20000 })
  const b = send({ op: 'wait-human', tab: t, timeoutMs: 15000 }, { timeoutMs: 20000 })
  await sleep(300)
  await send({ op: 'tab-close', tab: t })
  const [ra, rb] = await Promise.all([a, b])
  console.log('닫힘', JSON.stringify(ra), JSON.stringify(rb))
  assert.equal(ra.ok, false); assert.equal(rb.ok, false)
})

test('읽기 명령이 페이지를 바꾸는지: get/is/snapshot/screenshot/dialog 변종', async () => {
  const t = await turnTab()
  const before = (await arun(t, ['get', 'url'])).data
  const tries = [['get', 'cdp-url'], ['snapshot', '-i'], ['screenshot', '--annotate', path.join(home, 'a.png')], ['is', 'visible', 'body'], ['get', 'text', 'body', '--json'], ['dialog', 'status'], ['dialog', 'accept']]
  for (const a of tries) { const r = await arun(t, a); console.log(a.join(' '), '→', r.ok, r.code ?? '', String(r.error ?? '').slice(0, 60)) }
  // 읽기처럼 보이지만 바꾸는 것들: 거절이어야 함
  for (const a of [['find', 'text', '로그인', 'click'], ['wait', '--load', 'load'], ['scroll', 'down'], ['hover', 'body'], ['focus', 'input[name=username]'], ['cookies', 'set', 'a', 'b'], ['storage', 'local', 'set', 'a', 'b'], ['network', 'requests'], ['console'], ['errors'], ['highlight', 'body'], ['get', 'value', 'input[name=username]'], ['snapshot', '--', 'x'], ['SNAPSHOT'], ['Click', 'x'], ['cookies', 'get'], ['storage', 'local']]) {
    const r = await arun(t, a)
    console.log('변종', a.join(' '), '→', r.ok, r.code ?? '', String(r.error ?? '').slice(0, 50))
  }
  assert.equal((await arun(t, ['get', 'url'])).data.url ?? (await arun(t, ['get', 'url'])).data.result, before.url ?? before.result)
  await send({ op: 'tab-close', tab: t })
})

test('mab js 섞기', async () => {
  const t = await turnTab()
  const { runScript } = await import(repo + '/src/cli/script.mjs')
  let out = ''
  const o = { write: (s) => (out += s) }
  try {
    await runScript(`const p = tab("${t}"); const a = await p.title(); const b = await p.eval("1+1"); return [a,b]`, { send, session: null, out: o })
  } catch (e) { console.log('js 섞기 오류', e.code, String(e.message).slice(0, 120)) }
  await send({ op: 'tab-close', tab: t })
})
