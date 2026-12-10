// M11-8 재현 시험 공용(시험 파일 아님): 시험 모드 앱 띄우기·끄기. 임시 MAB_HOME·짧은 /tmp 소켓 폴더·MAB_TEST_MODE=1·MAB_QUIET=1, HOME 은 그대로, 내 pid 로만 끈다.
// mab 명령줄(main) 출력도 보려고 그 동안만 process.env.MAB_HOME 을 임시 앱 자리로 가리킨다(끝나면 되돌림).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { engineRun } from './helpers/engine-run.mjs'

export const repo = path.resolve(import.meta.dirname, '..')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const frontApp = () => {
  try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8', timeout: 5000 }).trim() } catch { return '(읽지 못함)' }
}
export async function startApp(tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`))
  const sock = fs.mkdtempSync(`/tmp/${tag}-`)
  assert.ok(home.startsWith(os.tmpdir()) && sock.startsWith(`/tmp/${tag}`) && sock.length < 40 && !sock.startsWith('/tmp/mab-ab-'))
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  if (!log.includes('준비됨')) { p.kill('SIGTERM'); throw new Error('앱이 뜨지 않음: ' + log.slice(-200)) }
  const { send, main } = await import(path.join(repo, 'src/cli/mab.mjs'))
  const sockPath = path.join(home, 'mab.sock')
  const er = engineRun({ home, sockDir: sock })
  er.capture() // 앱이 떠 있는 지금 실행 폴더를 잡아 둔다
  return {
    pid: p.pid,
    send: (req) => send(req, { sock: sockPath, timeoutMs: 60_000 }),
    run: (tab, args) => send({ op: 'run', tab, args }, { sock: sockPath, timeoutMs: 60_000 }),
    // mab 명령줄 그대로(출력 글 모음). 앱 자리는 임시 MAB_HOME 으로 가리킨다.
    async cli(argv) {
      const old = process.env.MAB_HOME
      process.env.MAB_HOME = home
      let out = '', err = ''
      try { const code = await main(argv, { out: { write: (s) => (out += s) }, err: { write: (s) => (err += s) } }); return { code, out, err } } finally { if (old === undefined) delete process.env.MAB_HOME; else process.env.MAB_HOME = old }
    },
    async open(url) { const c = await send({ op: 'tab-create', url }, { sock: sockPath, timeoutMs: 60_000 }); await sleep(500); return c.data.id },
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      const left = er.pidFiles() // 옛: 바탕 폴더 바로 아래 .pid 수 → 새: 실행 폴더 아래 .pid 수(없어졌으면 0). 기대는 그대로
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
      return { daemonPidFiles: left, exited: p.exitCode !== null || p.signalCode !== null }
    },
  }
}
// 127.0.0.1 흉내 서버(공개 사이트 쓰지 않음). handler(req,res,url) 가 true 를 주면 처리한 것.
export async function serve(handler) {
  const hits = []
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    hits.push(u.pathname + u.search)
    if (handler(req, res, u, hits) === true) return
    res.writeHead(200, { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' }); res.end('<!doctype html><title>x</title>')
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  return { srv, hits, port: srv.address().port, base: (host = '127.0.0.1') => `http://${host}:${srv.address().port}` }
}
// 연결 거부 주소: 잠깐 열었다 닫은 127.0.0.1 포트
export async function deadPort() {
  const s = http.createServer(); await new Promise((r) => s.listen(0, '127.0.0.1', r))
  const port = s.address().port; await new Promise((r) => s.close(r)); return port
}
