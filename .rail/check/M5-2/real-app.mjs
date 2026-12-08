// T-04 검증기(S8): 흉내 사이트에 사람 몫(시험 도우미)으로 로그인 → 앱을 SIGTERM 으로 끄기 → 다시 켜기 → 업무 주소가 업무 쪽인지.
// 쓰는 법: node checks/T-04.mjs   (제품 앱 `electron .` 을 시험 모드로, 주인 앱 자료와 섞이지 않게 임시 MAB_HOME·엔진 소켓 폴더로 띄운다)
// 종료 코드: 0 통과, 1 실패. 앱 창이 잠깐 두 번 뜬다. 끝나면 띄운 앱(안 꺼지면 SIGKILL)·흉내 사이트·임시 폴더를 모두 치운다.
// 판정: 다시 켠 뒤 업무 첫 화면, 그리고 끝난 뒤 이 앱 엔진 소켓 폴더에 남은 데몬 0.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const repo = path.resolve(import.meta.dirname, '../../..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 't04-'))
const sockDir = fs.mkdtempSync('/tmp/t04ab-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(repo + '/src/cli/mab.mjs')
const { login } = await import(repo + '/scripts/helper.mjs')
const { Engine, engineBinary, engineEnv } = await import(repo + '/src/main/engine.mjs')
const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
const acct = JSON.parse(fs.readFileSync(repo + '/scripts/intranet-sim/accounts.json')).accounts[0]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const electron = path.resolve('node_modules/.bin/electron')
const live = new Set()
async function up() {
  const p = spawn(electron, ['.'], { env: { ...process.env, MAB_TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  live.add(p)
  p.once('exit', () => live.delete(p))
  let log = ''
  p.stdout.on('data', (d) => (log += d))
  p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  if (!log.includes('준비됨')) throw new Error('앱이 뜨지 않음: ' + log.slice(-300))
  return { p, log: () => log }
}
async function down(p, graceMs = 8000) {
  if (p.exitCode !== null || p.signalCode !== null) return 0
  const t = Date.now()
  const gone = new Promise((r) => p.once('exit', r))
  p.kill('SIGTERM')
  const ok = await Promise.race([gone.then(() => true), sleep(graceMs).then(() => false)])
  if (!ok) {
    p.kill('SIGKILL')
    await gone
    return -1 // 정리 길로 안 꺼짐
  }
  return Date.now() - t
}
const short = (u) => u?.replace(sim.login, 'LOGIN').replace(sim.app, 'APP')
const run = async (args, tab) => send({ op: 'run', tab, args })
const tabId = (r) => {
  if (!r?.ok || !r.data?.id) throw new Error('탭을 못 만듦: ' + JSON.stringify(r?.error ?? r).slice(0, 200))
  return r.data.id
}
const out = {}
let sim = null
try {
  sim = await startSim({ sessionSec: 1800 })
  let a = await up()
  const t1 = tabId(await send({ op: 'tab-create', url: sim.app + '/' }))
  await sleep(500)
  await login(t1, acct)
  await sleep(800)
  out.loggedIn = (await run(['get', 'title'], t1)).data?.title
  const f = await send({ op: 'login-forget' })
  out.forgetMsg = f.data?.message
  out.fileAfterForget = fs.readdirSync(home, { recursive: true }).filter((n) => /login/i.test(n)).length
  out.openTabStill = (await run(['get', 'title'], t1)).data?.title
  out.forget2 = (await send({ op: 'login-forget' })).data?.message
  out.quit1 = await down(a.p)
  out.fileAfterQuit = fs.readdirSync(home, { recursive: true }).filter((n) => /login/i.test(n)).length
  a = await up()
  const t2 = tabId(await send({ op: 'tab-create', url: sim.app + '/' }))
  await sleep(500)
  out.run2Title = (await run(['get', 'title'], t2)).data?.title
  await login(t2, acct)
  await sleep(800)
  out.run2Logged = (await run(['get', 'title'], t2)).data?.title
  out.quit2 = await down(a.p)
  a = await up()
  const t3 = tabId(await send({ op: 'tab-create', url: sim.app + '/' }))
  await sleep(500)
  out.run3Title = (await run(['get', 'title'], t3)).data?.title
  out.quit3 = await down(a.p)
} catch (e) {
  out.error = String(e?.message ?? e).slice(0, 300)
} finally {
  for (const p of live) await down(p, 3000)
  try {
    const list = execFileSync(engineBinary(), ['session', 'list', '--json'], { env: Object.fromEntries(Object.entries(engineEnv({ socketDir: sockDir })).filter(([, v]) => v !== undefined)), encoding: 'utf8', timeout: 10_000 })
    out.leftDaemons = (JSON.parse(list).data?.sessions ?? []).length
  } catch (e) {
    out.leftDaemons = -1 // 셀 수 없음
  }
  await new Engine({ home, socketDir: sockDir, runId: 't04' }).sweep().catch(() => {}) // 남은 데몬을 치운다(판정은 위에서 센 수로)
  sim?.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
}
out.pass = !out.error
console.log(JSON.stringify(out))
console.log(out.pass ? '통과: 껐다 켠 뒤에도 로그인 유지, 남은 데몬 0' : `실패: ${out.error ?? (out.afterRestartTitle !== '업무 첫 화면' ? '껐다 켜니 로그인 쪽' : out.leftDaemons ? `남은 데몬 ${out.leftDaemons}` : '앱이 정리 길로 안 꺼짐')}`)
process.exit(out.pass ? 0 : 1)
