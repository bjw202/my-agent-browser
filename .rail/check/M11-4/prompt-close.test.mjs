// M11-4 확인: prompt 가 떠 있는 채 탭을 닫거나 한도가 지나면 앱이 멀쩡한가(주 프로세스 예외·멈춤 없음). 시험 모드 앱·임시 MAB_HOME.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { frontApp, repo, sleep } from '../../../tests/m10-1-gen-app-helper.mjs'

async function startApp(tag) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`))
  const sock = fs.mkdtempSync(`/tmp/${tag}-`)
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock, MAB_PROMPT_TIMEOUT_MS: '2000' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), '앱이 뜨지 않음')
  const { send } = await import('../../../src/cli/mab.mjs')
  return { send: (req) => send(req, { sock: path.join(home, 'mab.sock'), timeoutMs: 20_000 }), log: () => log, p,
    async stop() { p.kill('SIGTERM'); for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250); if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL'); fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true }) } }
}
const serve = () => new Promise((r) => { const srv = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end('<button id=b onclick="window.got = prompt(\'q\', \'d\'); document.title = \'got=\' + window.got">p</button>') }); srv.listen(0, '127.0.0.1', () => r({ srv, url: `http://127.0.0.1:${srv.address().port}/` })) })

test('prompt 가 뜬 채 탭을 닫아도 한도 뒤 앱이 예외 없이 산다', async () => {
  const before = frontApp(); const site = await serve(); const app = await startApp('m114c')
  try {
    const tab = (await app.send({ op: 'tab-create', url: site.url })).data.id
    await app.send({ op: 'run', tab, args: ['click', '#b'] })
    const t0 = Date.now()
    const closed = await app.send({ op: 'tab-close', tab })
    assert.ok(Date.now() - t0 < 15000, `탭 닫기 ${Date.now() - t0}ms`)
    await sleep(3500) // MAB_PROMPT_TIMEOUT_MS=2000 지난 뒤
    assert.equal(/Error|Uncaught|TypeError|destroyed|Object has been/i.test(app.log().replace(/준비됨/g, '')), false, '앱 기록에 예외: ' + app.log().slice(-600))
    const t2 = (await app.send({ op: 'tab-create', url: site.url })).data.id
    assert.ok(t2)
    assert.equal(app.p.exitCode, null)
  } finally { await app.stop(); site.srv.close() }
  assert.equal(frontApp(), before)
})

test('한도(2초)가 지나면 쪽은 null 을 받고 dialog_open 이 풀린다', async () => {
  const site = await serve(); const app = await startApp('m114t')
  try {
    const tab = (await app.send({ op: 'tab-create', url: site.url })).data.id
    const run = (...args) => app.send({ op: 'run', tab, args })
    await run('click', '#b'); await sleep(3000)
    assert.equal((await run('dialog', 'status')).data.hasDialog, false)
    assert.equal((await run('eval', 'window.got')).data.result, null)
  } finally { await app.stop(); site.srv.close() }
})
