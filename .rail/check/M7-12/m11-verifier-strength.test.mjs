// M7-12 must 11: 검증기 기대값이 약해졌다. 판정 함수·500ms 기준은 그대로지만
//  (가) 긴 시험(scripts/long-run.mjs)은 "본문 프레임 내용"을 지정된 본문 프레임이 아니라 snapshot 응답 어디에 있든 인정한다.
//  (나) T-05(checks/T-05.mjs)는 프레임·iframe 안 링크를 지정된 프레임이 아니라 snapshot 전역에서 처음 맞는 것으로 고른다.
//  (다) T-05 는 풀림 만료(srv.expire) 뒤에 ref 찾기(snapshot 반복)를 하고, 그것을 시간 재기(t0) 밖에서 한다.
// 두 검증기의 판정 함수는 main() 안에 있어 직접 부를 수 없으므로(내보낸 것은 순수 셈 함수뿐) 돌연변이 장치로 겉에서 본다:
// 임시 복사본에서 흉내 서버의 쪽만 바꾸고(대상 프레임에서 기대 글·링크를 빼고 다른 프레임·바깥 문서에 같은 글을 둠) 검증기를 실제 앱으로 돌려,
// 약속: 그 복사본에서 두 검증기는 실패해야 한다. 지금은 통과하므로 (가)(나)(다) 시험이 실패한다. 제품 코드·원본 검증기는 건드리지 않는다(복사본에서만 바꿈).
// 장면 점검: 안 바꾼 복사본에서는 둘 다 통과한다(장치가 돈다).
// 앱은 시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더로만 띄운다(HOME 불변). 띄운 pid 로만 끈다. 앞 앱 이름을 시작 전·후에 적는다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const repo = path.resolve(import.meta.dirname, '../../..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }

function makeCopy(label, mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `m712-11-${label}-`))
  for (const d of ['src', 'scripts', 'checks', 'bin']) fs.cpSync(path.join(repo, d), path.join(dir, d), { recursive: true })
  fs.copyFileSync(path.join(repo, 'package.json'), path.join(dir, 'package.json'))
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'))
  const edit = (rel, from, to) => {
    const f = path.join(dir, rel)
    const t = fs.readFileSync(f, 'utf8')
    assert.ok(t.includes(from), `장면 점검: 복사본 ${rel} 에 바꿀 자리가 없다: ${from.slice(0, 70)}`)
    fs.writeFileSync(f, t.replace(from, to))
  }
  mutate?.({ edit, dir })
  return { dir, edit }
}

// 앱을 띄우기 전 환경을 글로 단언하고 띄운다(시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더, HOME 불변)
async function startApp(dir, tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `m712-11h-${tag}-`))
  const sock = fs.mkdtempSync(`/tmp/m712-11-${tag}-`)
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  delete env.NODE_TEST_CONTEXT
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(home.startsWith(os.tmpdir()) && home !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'), 'MAB_HOME 은 임시 자리')
  assert.ok(sock.startsWith('/tmp/m712-11-') && sock.length < 40, '엔진 소켓 폴더는 짧은 /tmp 아래')
  assert.equal(env.HOME, process.env.HOME, 'HOME 은 그대로')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음: ' + log.slice(-200))
  return {
    env, pid: p.pid,
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      const { Engine } = await import(repo + '/src/main/engine.mjs')
      await new Engine({ home, socketDir: sock, runId: 'm71211' }).sweep().catch(() => {})
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
    },
  }
}
const runNode = (dir, args, env, ms = 240_000) =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let text = ''
    const kill = setTimeout(() => p.kill('SIGTERM'), ms)
    p.stdout.on('data', (d) => (text += d)); p.stderr.on('data', (d) => (text += d))
    p.on('close', (code) => (clearTimeout(kill), resolve({ code, text })))
  })

// ── (가) 긴 시험: 본문 프레임 읽기 판정 ──
async function longRun(label, mutate) {
  const { dir } = makeCopy(label, mutate)
  const app = await startApp(dir, label)
  try {
    const o = await runNode(dir, ['scripts/long-run.mjs', '--session-sec', '600', '--minutes', '0.01'], app.env)
    const m = /끝 (\d)\/1/.exec(o.text)
    assert.ok(m, `장면 점검: 마지막 줄을 못 읽음: ${o.text.slice(-400)}`)
    return { finished: m[1] === '1', text: o.text }
  } finally {
    await app.stop()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
const FRAME_FIX = ({ edit }) => {
  // 본문 프레임(body)에서 기대 글을 빼고, 위 프레임(top, 다른 프레임)에 같은 글을 둔다
  edit('scripts/intranet-sim/server.mjs', `page('본문', '<h1>프레임 본문</h1><p>본문 프레임 내용</p>')`, `page('본문', '<h1>프레임 본문</h1><p>다른 글</p>')`)
  edit('scripts/intranet-sim/server.mjs', `<p id="top">위 프레임</p>`, `<p id="top">본문 프레임 내용</p>`)
}
test('장면 점검(가-대조): 안 바꾼 복사본에서 긴 시험은 프레임 읽기를 통과한다(끝 1/1)', async () => {
  const f0 = frontApp()
  const r = await longRun('l-ok')
  console.log(`  (앞 앱 이름: 시작 전 ${f0}, 끝난 뒤 ${frontApp()})`)
  assert.equal(r.finished, true, r.text.slice(-500))
})
test('must 11 (가): 본문 프레임에 기대 글이 없고 다른 프레임에만 있으면 긴 시험의 프레임 읽기 판정은 실패해야 한다(끝 0/1)', async () => {
  const r = await longRun('l-bad', FRAME_FIX)
  assert.equal(r.finished, false, `기대 글이 본문 프레임에 없는데 긴 시험이 "끝 1/1" 로 통과함(snapshot 응답 어디에나 있으면 인정): ${r.text.slice(-300)}`)
})

// ── (나)(다) T-05 ──
async function t05(label, mutate, logFile) {
  const { dir } = makeCopy(label, (c) => {
    mutate?.(c)
    // 순서 기록: 흉내 서버의 만료와 mab 소켓 요청을 한 파일에 차례로 적는다(복사본에만 끼움)
    c.edit('checks/T-05-server.mjs', '    expire(m) {\n', `    expire(m) {\n      (globalThis.process.env.M712_LOG) && (globalThis.process.getBuiltinModule?.('node:fs') ?? {}).appendFileSync?.(globalThis.process.env.M712_LOG, 'EXPIRE\\n')\n`)
    c.edit('src/cli/mab.mjs', 'export function send(req, { sock = socketPath(), timeoutMs = 120_000 } = {}) {', `export function send(req, o = {}) {\n  if (process.env.M712_LOG) (process.getBuiltinModule('node:fs')).appendFileSync(process.env.M712_LOG, \`OP \${req.op} \${req.op === 'run' ? req.args?.[0] : ''}\\n\`)\n  return realSend(req, o)\n}\nfunction realSend(req, { sock = socketPath(), timeoutMs = 120_000 } = {}) {`)
  })
  try {
    const env = { ...process.env, M712_LOG: logFile }
    delete env.NODE_TEST_CONTEXT
    assert.equal(env.HOME, process.env.HOME)
    const o = await runNode(dir, ['checks/T-05.mjs'], env) // T-05 가 시험 모드·임시 MAB_HOME·/tmp/t05ab- 소켓 폴더로 앱을 직접 띄우고 직접 끈다
    const line = o.text.split('\n').find((l) => l.startsWith('{"cases"'))
    assert.ok(line, `장면 점검: T-05 결과 줄을 못 읽음: ${o.text.slice(-400)}`)
    return { out: JSON.parse(line), code: o.code, text: o.text }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
const T05_FIX = ({ edit }) => {
  // frame 꼴: 링크가 있어야 할 메뉴 프레임에서 "오른쪽 새로" 를 빼고, 다른 프레임(내용 프레임)에 같은 글의 링크를 둔다(누르면 같은 효과)
  edit('checks/T-05-server.mjs', `<a id="reload-right" href="/app/content" target="right">오른쪽 새로</a>`, `<p>메뉴</p>`)
  edit('checks/T-05-server.mjs', `<p>업무 내용</p><a id="in-frame-work" href="/app/work?inframe=1">일</a>`, `<p>업무 내용</p><a id="decoy-right" href="/app/content">오른쪽 새로</a>`)
  // iframe 꼴: iframe 안 링크 "일" 을 빼고, 바깥 문서에 같은 글의 링크를 둔다
  edit('checks/T-05-server.mjs', `<h1>업무 iframe</h1><iframe`, `<h1>업무 iframe</h1><a id="decoy-outer" href="/app/work">일</a><iframe`)
}
let control
test('장면 점검(나-대조): 안 바꾼 복사본에서 T-05 는 통과하고, 프레임 꼴에서 만료 뒤 ref 찾기가 기록된다', async () => {
  const f0 = frontApp()
  const log = path.join(os.tmpdir(), `m712-11-log-${process.pid}-a.txt`)
  fs.writeFileSync(log, '')
  control = await t05('t-ok', null, log)
  control.log = fs.readFileSync(log, 'utf8'); fs.rmSync(log, { force: true })
  console.log(`  (앞 앱 이름: 시작 전 ${f0}, 끝난 뒤 ${frontApp()})`)
  assert.equal(control.code, 0, control.text.slice(-500))
  assert.ok(control.log.includes('EXPIRE') && control.log.includes('OP run click'), '장면 점검: 순서 기록이 남아야 한다')
})
test('must 11 (나): 대상 프레임에 링크가 없고 다른 프레임·바깥 문서에만 같은 글의 링크가 있으면 T-05 의 frame·iframe 꼴은 실패해야 한다', async () => {
  const log = path.join(os.tmpdir(), `m712-11-log-${process.pid}-b.txt`)
  fs.writeFileSync(log, '')
  const r = await t05('t-bad', T05_FIX, log)
  fs.rmSync(log, { force: true })
  assert.ok(r.out.cases.frame && r.out.cases.iframe, '장면 점검: 두 꼴이 돌아야 한다')
  const passed = ['frame', 'iframe'].filter((k) => r.out.cases[k].ok !== false)
  assert.deepEqual(passed, [], `대상 프레임에 링크가 없는데 통과한 꼴: ${passed.map((k) => `${k} ${JSON.stringify(r.out.cases[k])}`).join(' / ')}`)
})
test('must 11 (다): T-05 의 frame·iframe 꼴에서 ref 찾기(snapshot)는 만료(srv.expire) 앞에 끝나야 한다 — 만료와 첫 누르기 사이에 mab 읽기 요청이 없다', async () => {
  assert.ok(control?.log, '앞 장면 점검의 순서 기록이 필요하다')
  // 기록을 꼴(탭 만들기)별로 나눈다: 앱 쪽 요청 `OP tab-create` 가 꼴의 시작
  const cases = control.log.split('OP tab-create').slice(1).map((s) => s.split('\n').filter(Boolean))
  assert.equal(cases.length, 10, `장면 점검: 꼴이 10개여야 한다(${cases.length})`)
  const frames = [cases[1], cases[2]] // CASES 순서: redirect, frame, iframe, …
  for (const [i, lines] of frames.entries()) {
    const e = lines.indexOf('EXPIRE')
    const click = lines.findIndex((l, k) => k > e && l === 'OP run click')
    assert.ok(e >= 0 && click > e, `장면 점검: ${i ? 'iframe' : 'frame'} 꼴에 만료와 누르기가 차례로 있어야 한다: ${JSON.stringify(lines)}`)
    const between = lines.slice(e + 1, click).filter((l) => l.startsWith('OP run'))
    assert.deepEqual(between, [], `${i ? 'iframe' : 'frame'} 꼴: 만료 뒤·누르기 앞에 ref 찾기 요청이 ${between.length}번 있음`)
  }
})
