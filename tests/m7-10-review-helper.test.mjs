// M7-10: M7-7 리뷰 must 8·9·11 고침 시험. 재현 시험(.rail/check/M7-7/m8·m9·m11)과 같은 것을 tests/ 에서도 본다 + 재현 시험이 없던 기본 인증 도우미 갈래.
// 앱은 시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더로만 띄우고 HOME 은 바꾸지 않는다. 앱은 자기 pid 로만 끈다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { isTestProfile, needsMockKeychain } from '../src/main/paths.mjs'

// ── 실제 앱 띄우기(이 파일 안에 둠): 시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더만 쓰고 HOME 은 바꾸지 않는다. 앱은 자기 pid 로만 끈다.
const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }
async function startApp(tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `m710${tag}-`))
  const sock = fs.mkdtempSync(`/tmp/m710${tag}-`)
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  // 띄우기 전 환경 단언
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m710') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const sockPath = path.join(home, 'mab.sock')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../src/cli/mab.mjs')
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

const BODY8 = `<input id=a><iframe id=f srcdoc="<input id=b>"></iframe>
<script>document.getElementById('a').addEventListener('input', () => { document.getElementById('f').contentDocument.getElementById('b').focus() })</script>`

test('M7-10 must 8: 도우미 검사 직후 초점이 다른 프레임으로 옮겨져도 그 프레임 칸에는 도우미 글자가 0자', async () => {
  const TEXT = 'SYNTHETIC-helper-text-61d0'
  const { web, base } = await serve(html(BODY8))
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

// must 9: 기본 앱 자리는 어떤 표지가 물려와도 흉내 키체인이 아니고 시험 모드도 아니다(판정은 paths.mjs). 앱을 띄우지 않는다.
const FAKE_HOME = path.join(os.tmpdir(), 'm710-fake-home')
for (const env of [{ MAB_TEST_MODE: '1' }, { MAB_QUIET: '1' }, { MAB_TEST_MODE: '1', MAB_QUIET: '1' }]) {
  test(`M7-10 must 9: 기본 앱 자리 + ${Object.keys(env).join('·')}`, () => {
    assert.equal(isTestProfile(env, FAKE_HOME), false)
    assert.equal(needsMockKeychain(env, 'darwin', FAKE_HOME), false)
  })
}
test('M7-10 must 9 대조: 임시 MAB_HOME 의 표지 앱은 흉내 키체인', () => {
  const env = { MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: path.join(os.tmpdir(), 'm710-some-home') }
  assert.equal(isTestProfile(env, FAKE_HOME), true)
  assert.equal(needsMockKeychain(env, 'darwin', FAKE_HOME), true)
})
const BODY11 = `<button id=b>x</button><script>setTimeout(() => { const i = document.createElement('input'); i.type = 'password'; i.name = 'late'; document.body.appendChild(i) }, 1500)</script>`

test('M7-10 must 11: handoff 뒤 같은 문서에 칸이 늦게 생긴 뒤 takeover — 사람 차례가 남고 다음 동작은 human_turn', async () => {
  const { web, base } = await serve(html(BODY11))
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

// must 8 보충: 평소 채우기는 그대로 된다(초점이 안 옮겨지면 칸에 글자가 들어감). 글자 수만 본다.
test('M7-10 must 8 대조: 초점을 옮기지 않는 쪽에서는 도우미 채우기가 그대로 됨', async () => {
  const { web, base } = await serve(html('<input id=a>'))
  const app = await startApp('c')
  try {
    const tab = (await app.send({ op: 'tab-create', url: base + '/' })).data.id
    await sleep(500)
    const fill = await app.send({ op: 'run', tab, args: ['fill', '#a', 'SYNTHETIC-ok-1'], helper: true })
    assert.ok(fill.ok, JSON.stringify(fill))
    const read = await app.send({ op: 'run', tab, args: ['eval', "document.getElementById('a').value.length"] })
    assert.equal(String(read.data?.result ?? read.data), '14')
  } finally {
    await app.stop(); web.close()
  }
})

// must 8 기본 인증 갈래: 탭 줄 칸 도우미는 그 탭이 지금 보이는 탭일 때만 받는다(공용 탭 줄 칸에 다른 탭 몫 글자가 들어가지 않게).
test('M7-10 must 8: 기본 인증 도우미는 보이는 탭일 때만', async () => {
  const { startSim } = await import('../scripts/intranet-sim/server.mjs')
  const sim = await startSim()
  const app = await startApp('b')
  try {
    const t1 = (await app.send({ op: 'tab-create', url: `${sim.app}/basic/` })).data.id
    const t2 = (await app.send({ op: 'tab-create', url: 'about:blank' })).data.id // 새 탭이 앞으로 옴
    const hidden = await app.send({ op: 'run', tab: t1, args: ['fill', '#mab-basic-user', 'SYNTHETIC-user'], helper: true })
    assert.equal(hidden.ok, false, '보이지 않는 탭의 기본 인증 도우미가 받아들여짐: ' + JSON.stringify(hidden).slice(0, 150))
    await app.send({ op: 'tab-show', tab: t1 })
    const shown = await app.send({ op: 'run', tab: t1, args: ['fill', '#mab-basic-user', 'SYNTHETIC-user'], helper: true })
    assert.equal(shown.ok, true, '보이는 탭인데 거절: ' + JSON.stringify(shown).slice(0, 150))
    const cancel = await app.send({ op: 'run', tab: t1, args: ['fill', '#mab-basic-cancel', ''], helper: true })
    assert.ok(t2 && cancel)
  } finally {
    await app.stop(); await sim.close()
  }
})
