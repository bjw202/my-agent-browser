// M7-7 must 11: handoff 중 같은 문서에 보이는 비밀번호 칸이 새로 생겼는데 아직 사람 차례 까닭으로 승격되기 전이면, takeover 가 차례를 지우고 새 칸 수를 기준값으로 저장해
// 사람 차례·기다림이 사라지고 그 칸은 다음 동작의 증가 검사도 비껴간다. 실제 앱(시험 모드·임시 자리).
// 장면: 쪽이 불러온 지 1.5초 뒤 스스로 보이는 비밀번호 칸을 더한다(적재·이동 신호 없음 → 감지 이벤트 없음). 에이전트는 그 전에 동작 하나(click)로 기준 0 을 잡고 handoff 한다.
// 칸이 생긴 뒤 takeover 를 요청한다. 약속(M7-5·D-13): 로그인 칸이 보이는 탭은 에이전트가 takeover 로 되찾지 못한다 → 사람 차례가 남고(탭 목록 humanTurn), 이어진 동작은 human_turn 으로 거절된다.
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

const BODY = `<button id=b>x</button><script>setTimeout(() => { const i = document.createElement('input'); i.type = 'password'; i.name = 'late'; document.body.appendChild(i) }, 1500)</script>`

test('must 11: handoff 뒤 같은 문서에 칸이 늦게 생긴 뒤 takeover — 사람 차례가 남고 다음 동작은 human_turn', async () => {
  const { web, base } = await serve(html(BODY))
  const app = await startApp('t')
  const front0 = frontApp()
  try {
    const made = await app.send({ op: 'tab-create', url: base + '/' })
    assert.ok(made.ok, JSON.stringify(made))
    const tab = made.data.id
    const c0 = await app.send({ op: 'run', tab, args: ['click', '#b'] }) // 기준 0 (칸 아직 없음)
    assert.ok(c0.ok, JSON.stringify(c0).slice(0, 150))
    const h = await app.send({ op: 'handoff', tab, note: '시험' })
    assert.ok(h.ok, JSON.stringify(h).slice(0, 150))
    await sleep(2500) // 칸이 생길 때까지(쪽 타이머 1.5초 + 여유). 동작을 하지 않아 앱이 알아챌 계기가 없다.
    const seen = await app.send({ op: 'run', tab, args: ['get', 'count', 'input[type=password]'] }) // 읽기는 사람 차례에서도 됨 — 칸이 정말 생겼는지 확인
    assert.equal(seen.data?.count, 1, `장면 점검: 보이는 비밀번호 칸이 생겨야 시험이 뜻이 있다: ${JSON.stringify(seen).slice(0, 150)}`)
    const t = await app.send({ op: 'takeover', tab })
    const list = await app.send({ op: 'tab-list' })
    const turn = list.data.tabs.find((x) => x.id === tab)?.humanTurn
    const next = await app.send({ op: 'run', tab, args: ['click', '#b'] })
    console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
    assert.ok(turn, `takeover 가 사람 차례를 지움(takeover 답 ok=${t.ok}). 탭 목록에 humanTurn 없음`)
    assert.equal(next.ok, false, '이어진 click 이 엔진까지 감(사람 차례도 로그인 칸 검사도 비껴감)')
    assert.equal(next.code, 'human_turn', `다음 동작이 human_turn 이 아님: ${next.code}`)
  } finally {
    await app.stop(); web.close()
  }
})
