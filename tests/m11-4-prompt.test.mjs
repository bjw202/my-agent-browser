// M11-4(G5): 쪽의 prompt() 를 에이전트가 `dialog accept <글>` 로 글을 넣어 수락하고 `dialog dismiss` 는 null.
// 기대는 기획서·표에서: 받은 값 "안녕", dismiss null, 글 없는 수락은 기본값, 뜬 채 다른 명령은 곧바로 dialog_open(60초 멈춤 없음),
// 로그인한 탭의 글 넣기는 엔진·디버거 전 strict_tab(수락·거절·글 없는 수락은 됨), 넣은 글은 답·영수증·오류·앱 기록 어디에도 없음.
// 실제 앱: 시험 모드·임시 MAB_HOME·짧은 /tmp 소켓 폴더만, 앞 앱 이름 앞뒤 같음, 내 pid 로만 끈다. 글자는 뜻 없는 합성 값.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { spawn } from 'node:child_process'
import os from 'node:os'
import { frontApp, repo, sleep } from './m10-1-gen-app-helper.mjs'

// 시험 모드 앱(임시 MAB_HOME·짧은 /tmp 소켓 폴더, HOME 은 그대로). 앱 글 출력을 log() 로 돌려 넣은 글이 기록에 없음을 본다. 내 pid 로만 끈다.
async function startApp(tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`))
  const sock = fs.mkdtempSync(`/tmp/${tag}-`)
  assert.ok(home.startsWith(os.tmpdir()) && sock.length < 40)
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../src/cli/mab.mjs')
  return {
    send: (req) => send(req, { sock: path.join(home, 'mab.sock'), timeoutMs: 60_000 }),
    log: () => log,
    async stop() {
      p.kill('SIGTERM')
      for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250)
      if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL')
      fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true })
    },
  }
}

const SECRET_TEXT = '합성글QZX7731'
const PAGE = (pw) => `<!doctype html><meta charset="utf-8"><title>p</title>${pw ? '<input id=pw type=password><script>setTimeout(() => document.getElementById("pw").remove(), 1500)</script>' : ''}
<button id=b onclick="window.got = prompt('이름?', '기본값'); document.title = 'got=' + String(window.got)">p</button>
<button id=a onclick="alert('hi'); document.title = 'after-alert'">a</button>`

function serve() {
  const srv = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end(PAGE(req.url.includes('pw')))
  })
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, url: `http://127.0.0.1:${srv.address().port}/` })))
}

test('실제 앱: prompt 가 dialog_open 으로 뜨고, accept <글>·accept·dismiss 가 쪽에 값을 돌려준다', async () => {
  const before = frontApp()
  const site = await serve()
  const app = await startApp('m114')
  let tab
  try {
    tab = (await app.send({ op: 'tab-create', url: site.url })).data.id
    const run = (...args) => app.send({ op: 'run', tab, args })
    const opened = await run('click', '#b')
    assert.equal(opened.data?.receipt?.dialog?.type, 'prompt', JSON.stringify(opened))
    const st = (await run('dialog', 'status')).data
    assert.deepEqual([st.hasDialog, st.type, st.message, st.defaultPrompt], [true, 'prompt', '이름?', '기본값'])
    // 뜬 채 다른 명령: 곧바로 dialog_open
    const t0 = Date.now()
    const blocked = await run('get', 'title')
    assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0}ms 걸림`)
    assert.equal(blocked.code, 'dialog_open')
    assert.match(blocked.error, /prompt/)
    // 글 넣어 수락
    const acc = await run('dialog', 'accept', SECRET_TEXT)
    assert.equal(acc.ok, true)
    assert.equal(JSON.stringify(acc).includes(SECRET_TEXT), false, '답에 넣은 글이 되돌아옴')
    assert.equal((await run('eval', 'window.got')).data.result, SECRET_TEXT)
    assert.equal((await run('dialog', 'status')).data.hasDialog, false)
    // 글 없는 수락은 기본값, dismiss 는 null
    await run('click', '#b'); await run('dialog', 'accept')
    assert.equal((await run('eval', 'window.got')).data.result, '기본값')
    await run('click', '#b'); await run('dialog', 'dismiss')
    assert.equal((await run('eval', 'window.got')).data.result, null)
    // 알림창(alert)은 그대로 된다
    const al = await run('click', '#a')
    assert.equal(al.data?.receipt?.dialog?.type, 'alert', JSON.stringify(al))
    await run('dialog', 'accept')
    assert.equal((await run('get', 'title')).data.title, 'after-alert')
  } finally {
    if (tab) await app.send({ op: 'tab-close', tab }).catch(() => {})
    var appLog = app.log()
    await app.stop()
    site.srv.close()
  }
  assert.equal(appLog.includes(SECRET_TEXT), false, '앱 기록에 넣은 글이 남음')
  assert.equal(frontApp(), before, '앞 앱이 바뀜')
})

test('실제 앱: 로그인한 탭(비밀번호 칸이 있는 쪽)에서는 글 넣기가 strict_tab 으로 거절되고, 글 없는 수락·거절은 된다', async () => {
  const before = frontApp()
  const site = await serve()
  const app = await startApp('m114s')
  let tab
  try {
    tab = (await app.send({ op: 'tab-create', url: site.url + '?pw' })).data.id
    const run = (...args) => app.send({ op: 'run', tab, args })
    let strict = false
    for (let i = 0; i < 20 && !strict; i++) { await run('get', 'title'); strict = (await app.send({ op: 'tab-list' })).data?.tabs?.find?.((t) => t.id === tab)?.strict; if (!strict) await sleep(300) }
    assert.ok(strict, '탭이 엄격이 아님(시험 준비 실패)')
    await sleep(1800) // 비밀번호 칸이 쪽에서 사라진 뒤
    await app.send({ op: 'human-done', tab, helper: true }) // 사람이 "다 했음"을 누른 것으로(시험 도우미). 탭은 계속 엄격이다
    const clicked = await run('click', '#b')
    assert.equal((await run('dialog', 'status')).data.type, 'prompt', JSON.stringify(clicked))
    const no = await run('dialog', 'accept', SECRET_TEXT)
    assert.equal(no.ok, false)
    assert.equal(no.code, 'strict_tab')
    assert.equal(JSON.stringify(no).includes(SECRET_TEXT), false)
    assert.equal((await run('dialog', 'status')).data.hasDialog, true, '거절했는데 상자가 풀림')
    assert.equal((await run('dialog', 'accept')).ok, true) // 글 없는 수락은 됨(기본값)
    assert.equal((await run('click', '#b')).data?.receipt?.dialog?.type, 'prompt')
    assert.equal((await run('dialog', 'dismiss')).ok, true)
  } finally {
    if (tab) await app.send({ op: 'tab-close', tab }).catch(() => {})
    var appLog = app.log()
    await app.stop()
    site.srv.close()
  }
  assert.equal(appLog.includes(SECRET_TEXT), false)
  assert.equal(frontApp(), before)
})

test('명령 길(가짜 탭): 로그인한 탭의 dialog accept <글> 은 handleDialog 전에 거절, 글 없는 수락·dismiss 는 통과', async () => {
  const calls = []
  const tabs = {
    get: () => ({}), endpointOf: () => 'ws://127.0.0.1:1/' + 'd'.repeat(64), list: () => [], urlOf: () => 'https://a/', isLoading: () => false, takeReceipt: () => ({}),
    dialogOf: () => ({ type: 'prompt', message: 'q', defaultPrompt: 'd' }), strictOf: () => true, humanTurnOf: () => null,
    handleDialog: async (id, accept, text) => (calls.push([accept, text]), true),
  }
  const handle = createHandler({ tabs, engine: { run: async () => ({ success: true, data: {} }) }, settleMs: 0 })
  const no = await handle({ op: 'run', tab: 't1', args: ['dialog', 'accept', SECRET_TEXT] })
  assert.deepEqual([no.ok, no.code], [false, 'strict_tab'])
  assert.equal(JSON.stringify(no).includes(SECRET_TEXT), false)
  assert.deepEqual(calls, [])
  assert.equal((await handle({ op: 'run', tab: 't1', args: ['dialog', 'accept'] })).ok, true)
  assert.equal((await handle({ op: 'run', tab: 't1', args: ['dialog', 'dismiss'] })).ok, true)
  assert.deepEqual(calls, [[true, undefined], [false, undefined]])
})
