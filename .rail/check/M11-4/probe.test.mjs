import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { repo, sleep } from '../../../tests/m10-1-gen-app-helper.mjs'
test('probe', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm114p-')); const sock = fs.mkdtempSync('/tmp/m114p-')
  const p = spawn(path.join(repo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120 && !log.includes('준비됨'); i++) await sleep(250)
  const { send } = await import('../../../src/cli/mab.mjs')
  const S = (r) => send(r, { sock: path.join(home, 'mab.sock'), timeoutMs: 20000 })
  const srv = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(q.url.includes('inner') ? '<button id=i onclick="document.title=\'in=\'+prompt(\'x\')">i</button>' : '<script>window.leak=Object.getOwnPropertyNames(window).filter(k=>/mab|Ask/i.test(k)).join(",")</script><iframe src="/inner"></iframe><button id=b onclick="window.long=prompt(\'q\',\'x\'.repeat(500)).length">p</button>') })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  try {
    const tab = (await S({ op: 'tab-create', url: `http://127.0.0.1:${srv.address().port}/` })).data.id
    const run = (...a) => S({ op: 'run', tab, args: a })
    console.log('leak=', JSON.stringify((await run('eval', 'window.leak')).data?.result))
    await run('click', '#b'); const st = await run('dialog', 'status'); console.log('defLen', st.data?.defaultPrompt?.length)
    await run('dialog', 'accept'); console.log('lenGot(500 기대)', (await run('eval', 'window.long')).data?.result)
  } finally { p.kill('SIGTERM'); await sleep(1500); if (p.exitCode === null) p.kill('SIGKILL'); srv.close(); fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true }) }
})
