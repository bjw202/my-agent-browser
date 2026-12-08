// M7-7 must 13: 긴 시험의 풀림 꼴 넷 집계가 흉내 사이트가 실제로 내보낸 응답이 아니라 "예정한 pendingMode" 를 센다. 예정한 frame 응답이 실제로는 일반 로그인 이동(redirect)으로 돌아와도 frame 이 관측된 것으로 기록된다.
// 장면: 실제 앱(시험 모드·임시 자리) + 진짜 흉내 사이트 + `node scripts/long-run.mjs --session-sec 3 --minutes 0.6` 을 자식 프로세스로 돌리되,
// 로더 훅으로 흉내 사이트의 setExpireMode('frame') 만 'redirect' 로 바꿔 끼운다(서버가 실제로 내는 응답에서 frame 이 사라짐). 사이트·앱·긴 시험 코드는 그대로다.
// 약속(PLAN S9: 풀림 꼴 넷이 다 장면에 있었는지 판정): 실제로 frame 이 한 번도 안 나갔으니 "풀림 꼴별" 줄의 frame 은 0 이고 종료 코드는 1 이다.
// 장면 점검(준비 단계): 나머지 세 꼴(redirect·alert·same200)은 실제로 나가 관측돼야 한다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

// ── 실제 앱 띄우기(이 파일 안에 둠): 시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더만 쓰고 HOME 은 바꾸지 않는다. 앱은 자기 pid 로만 끈다.
const repo = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }
async function startApp(tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `m77${tag}-`))
  const sock = fs.mkdtempSync(`/tmp/m77${tag}-`)
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  // 띄우기 전 환경 단언
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m77') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const sockPath = path.join(home, 'mab.sock')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../../../src/cli/mab.mjs')
  return {
    env, pid: p.pid,
    send: (req) => send(req, { sock: sockPath, timeoutMs: 60_000 }),
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
    },
  }
}
const serve = async (handler) => {
  const web = http.createServer(handler)
  await new Promise((r) => web.listen(0, '127.0.0.1', r))
  return { web, base: `http://127.0.0.1:${web.address().port}` }
}
const html = (body) => (q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(`<!doctype html><title>before</title><body>${body}`) }

const REAL = (p) => pathToFileURL(path.join(repo, p)).href
function runLongRun(env, extraDir) {
  // 로더 훅: long-run.mjs 가 부르는 흉내 사이트 모듈만 감싼 것으로 바꾼다
  fs.writeFileSync(path.join(extraDir, 'sim-wrap.mjs'), `import { startSim as real } from ${JSON.stringify(REAL('scripts/intranet-sim/server.mjs'))}
export async function startSim(o) { const s = await real(o); const set = s.setExpireMode; s.setExpireMode = (m) => set(m === 'frame' ? 'redirect' : m); return s }
`)
  fs.writeFileSync(path.join(extraDir, 'hook.mjs'), `export async function resolve(s, c, next) {
  if (s === './intranet-sim/server.mjs' && String(c.parentURL).endsWith('/scripts/long-run.mjs')) return { url: ${JSON.stringify(pathToFileURL(path.join(extraDir, 'sim-wrap.mjs')).href)}, shortCircuit: true }
  return next(s, c)
}`)
  fs.writeFileSync(path.join(extraDir, 'register.mjs'), `import { register } from 'node:module'\nregister(${JSON.stringify(pathToFileURL(path.join(extraDir, 'hook.mjs')).href)})\n`)
  return new Promise((resolve) => {
    const c = spawn(process.execPath, ['--import', pathToFileURL(path.join(extraDir, 'register.mjs')).href, path.join(repo, 'scripts/long-run.mjs'), '--session-sec', '3', '--minutes', '0.6'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d))
    const t = setTimeout(() => c.kill('SIGKILL'), 8 * 60_000)
    c.on('exit', (code) => { clearTimeout(t); resolve({ code, out }) })
  })
}

test('must 13: 예정한 frame 을 서버가 redirect 로 내보내면 풀림 꼴별 줄의 frame 은 0, 종료 코드 1', { timeout: 10 * 60_000 }, async () => {
  const app = await startApp('l')
  const extra = fs.mkdtempSync(path.join(os.tmpdir(), 'm77lx-'))
  const front0 = frontApp()
  try {
    const { code, out } = await runLongRun(app.env, extra)
    console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
    const m = /풀림 꼴별: redirect (\d+), frame (\d+), alert (\d+), same200 (\d+)/.exec(out)
    assert.ok(m, `긴 시험이 "풀림 꼴별" 줄을 내지 못함(장면 점검 실패): ${out.slice(-400)}`)
    const [redirect, frame, alert, same200] = m.slice(1).map(Number)
    assert.ok(redirect >= 1 && alert >= 1 && same200 >= 1, `장면 점검 실패: 나머지 세 꼴이 관측돼야 한다 (${m[0]}) — 긴 시험 출력 끝: ${out.slice(-700)}`)
    assert.equal(frame, 0, `서버는 frame 을 한 번도 내보내지 않았는데 frame ${frame}번으로 기록됨 (${m[0]}, 종료 코드 ${code})`)
    assert.equal(code, 1, `frame 이 한 번도 관측되지 않았는데 종료 코드 ${code}`)
  } finally {
    await app.stop(); fs.rmSync(extra, { recursive: true, force: true })
  }
})
