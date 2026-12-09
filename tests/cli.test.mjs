// mab 명령줄과 엔진 부르기 약속: 다리 주소는 인자가 아니라 환경 변수로만, 앱이 꺼져 있으면 한 줄 안내,
// 요청 꼴이 앱 쪽에 그대로 닿음, 소켓 폴더는 나만(0700). Electron 없이 돈다.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildInvocation, engineEnv } from '../src/main/engine.mjs'
import { startServer } from '../src/main/server.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const MAB = path.join(ROOT, 'bin', 'mab.mjs')
const ENDPOINT = `ws://127.0.0.1:50123/${'ab'.repeat(32)}`

function mab(args, env, cwd = ROOT) {
  return new Promise((resolve) => {
    execFile(process.execPath, [MAB, ...args], { env: { ...process.env, ...env }, cwd }, (err, stdout, stderr) =>
      resolve({ code: err?.code ?? 0, stdout, stderr })
    )
  })
}
const tmpHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mabt-'))

test('엔진 인자에는 다리 주소가 없고 환경 변수에만 있다', () => {
  const env = engineEnv({ base: { PATH: '/bin', AGENT_BROWSER_HEADED: '1', AGENT_BROWSER_EXTENSIONS: 'x' }, socketDir: '/tmp/s', configPath: '/tmp/c.json' })
  const inv = buildInvocation({ session: 'mab-x-t1', endpoint: ENDPOINT, args: ['get', 'title'], env })
  assert.ok(!inv.args.join(' ').includes('127.0.0.1'), '인자에 주소가 보이면 안 된다')
  assert.ok(!inv.args.join(' ').includes('ab'.repeat(32)), '인자에 토큰이 보이면 안 된다')
  assert.deepEqual(inv.args, ['--session', 'mab-x-t1', 'get', 'title', '--json'])
  assert.equal(inv.env.AGENT_BROWSER_CDP, ENDPOINT)
  // 사용자의 agent-browser 설정은 빠지고 이 앱 몫만 들어간다
  assert.equal(inv.env.AGENT_BROWSER_HEADED, undefined)
  assert.equal(inv.env.AGENT_BROWSER_EXTENSIONS, undefined)
  assert.equal(inv.env.AGENT_BROWSER_SOCKET_DIR, '/tmp/s')
  assert.equal(inv.env.AGENT_BROWSER_CONFIG, '/tmp/c.json')
  assert.equal(inv.env.AGENT_BROWSER_NO_VERSION_CHECK, '1')
})

test('앱이 꺼져 있으면 종료 코드 3 과 띄우는 법 한 줄', async () => {
  const r = await mab(['tab', 'list'], { MAB_HOME: tmpHome() })
  assert.equal(r.code, 3)
  assert.match(r.stderr, /앱이 꺼져 있습니다.*npm start/)
  assert.equal(r.stderr.trim().split('\n').length, 1)
})

test('mab 요청이 앱 쪽에 그대로 닿고 답을 JSON 한 줄로 찍는다', async (t) => {
  const home = tmpHome()
  const seen = []
  const srv = await startServer(async (req) => {
    seen.push(req)
    if (req.op === 'tab-create') return { ok: true, data: { id: 't7', title: 'Q', url: req.url } }
    if (req.op === 'run' && req.args[0] === 'boom') return { ok: false, error: 'Element not found: #x\n둘째 줄', tab: req.tab }
    return { ok: true, data: { got: req.args ?? null, tab: req.tab ?? null } }
  }, { socketPath: path.join(home, 'mab.sock') })
  t.after(() => srv.close())
  const env = { MAB_HOME: home, MAB_SESSION: '' }

  const c = await mab(['tab', 'create', '--url', 'https://quotes.toscrape.com/', '--session', 'A'], env)
  assert.equal(c.code, 0)
  assert.deepEqual(JSON.parse(c.stdout), { id: 't7', title: 'Q', url: 'https://quotes.toscrape.com/' })
  assert.deepEqual(seen.at(-1), { op: 'tab-create', url: 'https://quotes.toscrape.com/', session: 'A' })

  const g = await mab(['--tab', 't7', 'get', 'title'], env)
  assert.equal(g.code, 0)
  assert.deepEqual(seen.at(-1).args, ['get', 'title'])
  assert.equal(seen.at(-1).tab, 't7')

  // 사진 경로는 mab 를 부른 폴더 기준 절대 경로로 바뀐다
  const cwd = tmpHome()
  await mab(['screenshot', 'a.png', '--tab', 't7'], env, cwd)
  assert.equal(seen.at(-1).args[1], path.join(fs.realpathSync(cwd), 'a.png'))

  const f = await mab(['--tab', 't7', 'boom'], env)
  assert.equal(f.code, 1)
  assert.equal(f.stderr, 'mab: [t7] Element not found: #x [engine_error]\n')

  const u = await mab(['tab', 'close'], env)
  assert.equal(u.code, 2)
  assert.match(u.stderr, /mab tab list/)
})

test('소켓 폴더는 0700, 소켓은 0600', async (t) => {
  const home = path.join(tmpHome(), 'sub')
  const sock = path.join(home, 'mab.sock')
  const srv = await startServer(async () => ({ ok: true }), { socketPath: sock })
  t.after(() => srv.close())
  assert.equal(fs.statSync(home).mode & 0o777, 0o700)
  assert.equal(fs.statSync(sock).mode & 0o777, 0o600)
})
