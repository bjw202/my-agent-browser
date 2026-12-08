// M7-7 must 10: 긴 시험의 "도우미 우회" 셈은 실제 실행 경로에서 늘 0 이다(makeBypassCounter().note 는 독립 시험에서만 불리고, 도우미 통신에서 관측한 동작과 이어져 있지 않다).
// 장면: 실제 앱(시험 모드·임시 자리) + 진짜 흉내 사이트 + `node scripts/long-run.mjs --session-sec 3 --minutes 0.6` 을 자식 프로세스로 돌린다. 로더 훅으로 scripts/helper.mjs 만 감싸,
// 첫 login() 호출 때 허용 단계 밖의 합성 사건 하나를 도우미 통신으로 한 번 보낸다: "칸 채우기 없이 human-done"(long-run.mjs 주석의 우회 정의 중 하나, 앱 상태는 안 바뀜 — 로그인 칸이 아직 남아 풀리지 않는다).
// 합성 사건은 도우미가 받은 보내기 함수(sendFn, 없으면 기본 send)로 보낸다 → 긴 시험이 도우미 통신을 어디서 계측하든(보내기 함수 주입 등) 그 길을 지난다.
// 가정(보고에 적음): 계측 자리가 도우미 함수 안쪽(login 이 부르는 보내기)이라고 본다. 소켓·앱 쪽에서 세는 설계라면 이 끼움 자리를 맞춰야 한다.
// 약속(M7-4 완료 기준): 마지막 줄 "도우미 우회" 는 1 이고 종료 코드는 1 이다.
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
  fs.writeFileSync(path.join(extraDir, 'helper-wrap.mjs'), `import * as real from ${JSON.stringify(REAL('scripts/helper.mjs'))}
import { send } from ${JSON.stringify(REAL('src/cli/mab.mjs'))}
export const { HelperRefused, helperFill, passOn, basicAuth, done } = real
let injected = false
export async function login(tab, creds, opts = {}) {
  if (!injected) { injected = true; await (opts.sendFn ?? send)({ op: 'human-done', tab, helper: true }) } // 합성 사건: 칸 채우기 없이 human-done 한 번
  return real.login(tab, creds, opts)
}
`)
  fs.writeFileSync(path.join(extraDir, 'hook.mjs'), `export async function resolve(s, c, next) {
  if (s === './helper.mjs' && String(c.parentURL).endsWith('/scripts/long-run.mjs')) return { url: ${JSON.stringify(pathToFileURL(path.join(extraDir, 'helper-wrap.mjs')).href)}, shortCircuit: true }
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

test('must 10: 도우미 통신에서 허용 단계 밖 사건이 한 번 있으면 마지막 줄 도우미 우회 1, 종료 코드 1', { timeout: 10 * 60_000 }, async () => {
  const app = await startApp('b')
  const extra = fs.mkdtempSync(path.join(os.tmpdir(), 'm77bx-'))
  const front0 = frontApp()
  try {
    const { code, out } = await runLongRun(app.env, extra)
    console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
    const last = out.trim().split('\n').at(-1)
    assert.match(out, /풀림 꼴별: redirect [1-9]\d*, frame [1-9]\d*, alert [1-9]\d*, same200 [1-9]\d*/, `장면 점검: 풀림 꼴 넷이 모두 나온 정상 실행이어야 한다: ${out.slice(-500)}`)
    assert.match(last, /도우미 우회 1$/, `마지막 줄이 도우미 우회 1 이 아님: ${last}`)
    assert.equal(code, 1, `도우미 우회가 있었는데 종료 코드 ${code}`)
  } finally {
    await app.stop(); fs.rmSync(extra, { recursive: true, force: true })
  }
})
