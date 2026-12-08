// M7-7 must 8: 시험 도우미 입력은 "주소를 읽고 → 프레임에서 초점 주고 → 탭 전체의 현재 초점에 글자 넣기" 사이를 잇지 않는다. 그 사이 문서·초점이 바뀌어도 입력 직전 프레임을 다시 확인하지 않아,
// 127.0.0.1 쪽 칸을 채운다며 보낸 도우미 글자가 확인하지 않은 다른 프레임(여기서는 about:srcdoc 프레임, 127.0.0.1 이 아님)의 칸에 들어간다.
// 경주는 시간이 아니라 쪽 코드의 차례로 만든다: 도우미가 칸 #a 에 보내는 input 신호(도우미 검사 직후)에서 쪽이 초점을 srcdoc 프레임 안 칸 #b 로 옮긴다. 실제 앱(시험 모드·임시 자리).
// 약속(M7-3·M7-4): 도우미 글자는 원래 확인한 127.0.0.1 프레임 밖의 어떤 칸에도 들어가지 않는다 → 프레임 #b 의 글자 수 0.
// (뒷 절반 — 기본 인증 도우미가 공용 탭 줄 칸·표시 중이 아닌 탭·바뀐 인증 요청을 확인하지 않음 — 은 앱 창 둘과 인증 요청이 필요해 이 파일에서 시험하지 않았다. 보고 참고.)
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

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

const BODY = `<input id=a><iframe id=f srcdoc="<input id=b>"></iframe>
<script>document.getElementById('a').addEventListener('input', () => { document.getElementById('f').contentDocument.getElementById('b').focus() })</script>`

test('must 8: 도우미 검사 직후 초점이 다른 프레임으로 옮겨져도 그 프레임 칸에는 도우미 글자가 0자', async () => {
  const TEXT = 'SYNTHETIC-helper-text-61d0'
  const { web, base } = await serve(html(BODY))
  const app = await startApp('h')
  const front0 = frontApp()
  try {
    const made = await app.send({ op: 'tab-create', url: base + '/' })
    assert.ok(made.ok, JSON.stringify(made))
    const tab = made.data.id
    await sleep(500)
    const fill = await app.send({ op: 'run', tab, args: ['fill', '#a', TEXT], helper: true })
    const read = await app.send({ op: 'run', tab, args: ['eval', "JSON.stringify([document.getElementById('a').value, document.getElementById('f').contentDocument.getElementById('b').value])"] })
    assert.ok(read.ok, `읽기 eval 이 돼야 시험이 뜻이 있다: ${JSON.stringify(read).slice(0, 150)}`)
    const [a, b] = JSON.parse(read.data.result)
    console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
    assert.equal(b.length, 0, `확인하지 않은 프레임(about:srcdoc)의 칸에 도우미 글자 ${b.length}자가 들어감 (#a 에는 ${a.length}자, 도우미 답 ok=${fill.ok})`)
  } finally {
    await app.stop(); web.close()
  }
})
