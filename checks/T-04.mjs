// T-04 검증기(S8): 흉내 사이트에 사람 몫(시험 도우미)으로 로그인 → 앱을 SIGTERM 으로 끄기 → 다시 켜기 → 업무 주소가 업무 쪽인지.
// 쓰는 법: node checks/T-04.mjs   (제품 앱 `electron .` 을 시험 모드로, 주인 앱 자료와 섞이지 않게 임시 MAB_HOME·엔진 소켓 폴더로 띄운다)
// 종료 코드: 0 통과, 1 실패. 앱 창이 잠깐 두 번 뜬다. 끝나면 띄운 앱·흉내 사이트·임시 폴더를 모두 지운다.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const variant = 'app'
const home = fs.mkdtempSync(path.join(os.tmpdir(), `t04-${variant}-`))
const sockDir = fs.mkdtempSync('/tmp/t04ab-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import('../src/cli/mab.mjs')
const { login } = await import('../scripts/helper.mjs')
const { startSim } = await import('../scripts/intranet-sim/server.mjs')
const acct = JSON.parse(fs.readFileSync(new URL('../scripts/intranet-sim/accounts.json', import.meta.url))).accounts[0]
const sim = await startSim({ sessionSec: 1800 })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const electron = path.resolve('node_modules/.bin/electron')
async function up() {
  const p = spawn(electron, ['.'], { env: { ...process.env, MAB_TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d))
  p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 60 && !log.includes('준비됨'); i++) await sleep(250)
  if (!log.includes('준비됨')) throw new Error('앱이 뜨지 않음: ' + log.slice(-300))
  return { p, log: () => log }
}
async function down(a) {
  const t = Date.now()
  a.p.kill('SIGTERM')
  await new Promise((r) => a.p.once('exit', r))
  return Date.now() - t
}
const run = async (args, tab) => send({ op: 'run', tab, args })
const out = {}
try {
  let a = await up()
  let r = await send({ op: 'tab-create', url: sim.app + '/' })
  const t1 = r.data.id
  await sleep(500)
  out.before = (await run(['get', 'url'], t1)).data?.url?.replace(sim.login, 'LOGIN').replace(sim.app, 'APP')
  await login(t1, acct)
  await sleep(800)
  out.afterLogin = (await run(['get', 'title'], t1)).data?.title
  out.quitMs = await down(a)
  a = await up()
  const t0 = Date.now()
  r = await send({ op: 'tab-create', url: sim.app + '/' })
  await sleep(500)
  const t2 = r.data.id
  out.afterRestartUrl = (await run(['get', 'url'], t2)).data?.url?.replace(sim.login, 'LOGIN').replace(sim.app, 'APP')
  out.afterRestartTitle = (await run(['get', 'title'], t2)).data?.title
  out.reopenMs = Date.now() - t0
    out.homeMode = (fs.statSync(home).mode & 0o777).toString(8)
  await down(a)
  out.pass = out.afterRestartTitle === '업무 첫 화면'
} finally {
  sim.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
}
console.log(JSON.stringify(out))
console.log(out.pass ? '통과: 껐다 켠 뒤에도 로그인 유지' : '실패: 껐다 켜니 로그인 쪽')
process.exit(out.pass ? 0 : 1)
