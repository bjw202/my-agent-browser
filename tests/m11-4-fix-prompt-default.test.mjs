// M11-4-fix(nice): 쪽이 준 prompt 기본값(500자·2000자)은 `dialog accept`(글 없음)에서 안 잘린 원본이 쪽에 돌아가고, 보이는 글(dialog status)만 300자로 자른다.
// 기대는 손계산: 500자 → 500자, 2500자 → 탭 미리 읽기 한도 2000자. 실제 앱(시험 모드·임시 자리), 내 pid 로만 끈다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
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


const PAGE = `<!doctype html><meta charset="utf-8"><title>p</title>
<button id=b onclick="window.got = prompt('q', 'a'.repeat(500)); document.title = 'got'">p500</button>
<button id=c onclick="window.got = prompt('q', 'b'.repeat(2500)); document.title = 'got'">p2500</button>`

test('실제 앱: prompt 기본값 500자는 그대로 500자, 2500자는 2000자로 쪽에 가고 보이는 글만 300자', async () => {
  const before = frontApp()
  const srv = http.createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(PAGE) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const app = await startApp('m114f')
  try {
    const tab = (await app.send({ op: 'tab-create', url: `http://127.0.0.1:${srv.address().port}/` })).data.id
    const run = (...args) => app.send({ op: 'run', tab, args })
    for (const [btn, ch, n] of [['#b', 'a', 500], ['#c', 'b', 2000]]) {
      assert.equal((await run('click', btn)).data?.receipt?.dialog?.type, 'prompt')
      const st = (await run('dialog', 'status')).data
      assert.ok(st.defaultPrompt.length <= 300, `보이는 글 ${st.defaultPrompt.length}자`)
      assert.equal((await run('dialog', 'accept')).ok, true)
      const got = (await run('eval', 'window.got')).data.result
      assert.equal(got.length, n, `쪽이 받은 길이 ${got.length}`)
      assert.equal(got, ch.repeat(n))
    }
  } finally {
    await app.stop()
    srv.close()
  }
  assert.equal(frontApp(), before, '앞 앱 이름이 그대로')
})
