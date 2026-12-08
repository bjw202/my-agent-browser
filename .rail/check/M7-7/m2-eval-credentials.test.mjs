// M7-7 must 2: 일반 모드 eval·mab js 의 페이지 반환값에 로그인 값이 그대로 나온다. 세 갈래를 따로 시험한다.
//  (가) 저장소 값이 eval·mab js 반환에 나옴            → 실제 앱(시험 모드·임시 자리). 앱이 저장소 값을 알고 가리는 길이 없다.
//  (나) 짧거나 흔한 로그인 쿠키 값이 목록에서 탈락      → 가짜 탭(쿠키 메타 {value, sensitive:true})·가짜 엔진
//  (다) 주소에서 본 로그인 표 값이 주소 밖 문맥 응답에   → 가짜 탭(urlOf 가 처음엔 표 든 주소, 나중엔 깨끗한 주소)·가짜 엔진
// (레일 verify 기록 갈래는 시험하지 않는다 — 보고에만 적음.) 값 글자는 모두 합성 글자.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const repo = path.resolve(import.meta.dirname, '../../..')
const count = (x, s) => JSON.stringify(x).split(s).length - 1
const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`

// ── (나)(다): 앱 없이 ──
function fake({ cookies = [], urls = ['http://127.0.0.1:9/x'], answer }) {
  let u = 0
  const tabs = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => null, list: () => [], takeReceipt: () => ({ popups: [] }),
    urlOf: () => urls[Math.min(u++, urls.length - 1)], cookieValuesOf: async () => cookies, allCookieValues: async () => cookies,
  }
  return createHandler({ tabs, engine: { run: async (id, ep, args) => ({ success: true, data: typeof answer === 'function' ? answer(args) : answer }) }, settleMs: 0 })
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })

for (const [name, value] of [
  ['3글자 로그인 쿠키 값', 'q7z'],
  ['흔한 낱말 로그인 쿠키 값(true)', 'true'],
  ['숫자 4자리 로그인 쿠키 값', '4821'],
]) {
  test(`must 2(나): ${name} 가 eval 반환의 쿠키 꼴 글에 그대로 나오지 않는다`, async () => {
    const h = fake({ cookies: [{ value, sensitive: true }], answer: { result: `sid=${value}; theme=dark` } })
    const r = await run(h, ['eval', 'document.cookie'])
    assert.equal(count(r, `sid=${value}`), 0, `로그인 쿠키 값이 'sid=${value}' 꼴로 그대로 나옴: ${JSON.stringify(r.data)}`)
  })
}

test('must 2(다): 주소에서 본 로그인 표 값이, 표 이름이 없는 다른 응답 글에 그대로 나오지 않는다', async () => {
  const T = 'SYNTHETIC-ticket-5d2f81ac'
  const h = fake({ urls: [`http://127.0.0.1:9/cb?ticket=${T}`, 'http://127.0.0.1:9/home'], answer: (a) => (a[0] === 'get' && a[1] === 'url' ? { url: `http://127.0.0.1:9/cb?ticket=${T}` } : { text: `환영합니다 ${T} 님` }) })
  await run(h, ['get', 'url']) // 표가 든 주소를 앱이 본다
  const r = await run(h, ['get', 'text', 'body']) // 그 뒤 주소 밖 문맥(표 이름 없음)
  assert.equal(count(r, T), 0, `표 값이 주소 밖 문맥에서 ${count(r, T)}회 나옴: ${JSON.stringify(r.data)}`)
})

// ── (가): 실제 앱 ──
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }

test('must 2(가): 실제 앱 — localStorage·sessionStorage 값이 eval 과 mab js 반환에 0회', async () => {
  const LS = 'SYNTHETIC-local-9a41c7e2'
  const SS = 'SYNTHETIC-session-3b58d0f6'
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm77a-'))
  const sock = fs.mkdtempSync('/tmp/m77a-')
  const env = { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }
  // 띄우기 전 환경 단언: 임시 자리·조용한 모드·홈 그대로
  assert.equal(env.MAB_TEST_MODE, '1'); assert.equal(env.MAB_QUIET, '1')
  assert.ok(env.MAB_HOME.startsWith(os.tmpdir()) && env.MAB_HOME !== path.join(os.homedir(), 'Library', 'Application Support', 'my-agent-browser'))
  assert.ok(env.MAB_ENGINE_SOCKET_DIR.startsWith('/tmp/m77a-') && env.MAB_ENGINE_SOCKET_DIR.length < 40)
  assert.equal(env.HOME, process.env.HOME)
  const web = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<!doctype html><title>p</title><body>hi<script>localStorage.setItem('prefs','${LS}');sessionStorage.setItem('tmp','${SS}')</script>`) })
  await new Promise((r) => web.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${web.address().port}/`
  const { send } = await import('../../../src/cli/mab.mjs')
  const sockPath = path.join(home, 'mab.sock')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  const front0 = frontApp()
  try {
    for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
    assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
    const made = await send({ op: 'tab-create', url }, { sock: sockPath })
    assert.ok(made.ok, JSON.stringify(made))
    const tab = made.data.id
    await sleep(500)
    const e1 = await send({ op: 'run', tab, args: ['eval', "localStorage.getItem('prefs')"], cwd: repo }, { sock: sockPath })
    const e2 = await send({ op: 'run', tab, args: ['eval', "sessionStorage.getItem('tmp')"], cwd: repo }, { sock: sockPath })
    // mab js: 별도 프로세스(에이전트 방식)
    const js = (code) => { try { return execFileSync(process.execPath, [path.join(repo, 'bin/mab.mjs'), 'js', '-e', code], { env, encoding: 'utf8', timeout: 60_000 }) } catch (e) { return String(e.stdout ?? '') + String(e.stderr ?? '') } }
    const j1 = js(`console.log(JSON.stringify(await tab(${JSON.stringify(tab)}).eval(() => localStorage.getItem('prefs') + '|' + sessionStorage.getItem('tmp'))))`)
    assert.ok(e1.ok && e2.ok, `eval 이 실행돼야 시험이 뜻이 있다: ${JSON.stringify([e1, e2]).slice(0, 200)}`)
    assert.equal(count(e1, LS) + count(e2, SS), 0, `eval 반환에 저장소 값이 나옴: local ${count(e1, LS)}회, session ${count(e2, SS)}회`)
    assert.equal(count(j1, LS) + count(j1, SS), 0, `mab js 반환에 저장소 값이 나옴: local ${count(j1, LS)}회, session ${count(j1, SS)}회`)
    console.log(`  (앞 앱 이름: 시작 전 ${front0}, 끝난 뒤 ${frontApp()})`)
  } finally {
    p.kill('SIGTERM'); await sleep(1500)
    if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
    web.close(); fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
  }
})
