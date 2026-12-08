// M4-3: 모든 탭의 로그인을 지우는 명령 거절(G38), 없는 파일 upload 거절(G8), mab js 전체 시간 한도(G40).
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createHandler } from '../src/main/commands.mjs'
import { runScript } from '../src/cli/script.mjs'
import { parseArgs } from '../src/cli/mab.mjs'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')
const ENDPOINT = `ws://127.0.0.1:49221/${'b'.repeat(64)}`

function fake() {
  const calls = []
  const tabs = { get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [] }
  const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
  return { handle: createHandler({ tabs, engine }), calls }
}
const CLEARS = [['cookies', 'clear'], ['storage', 'local', 'clear'], ['storage', 'session', 'clear']]

test('전체 지우기 명령은 엔진에 닿지 않고 한 줄 거절(usage), 대신 할 길을 적는다', async () => {
  for (const args of CLEARS) {
    const { handle, calls } = fake()
    const r = await handle({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'usage')
    assert.ok(!r.error.includes('\n'))
    assert.match(r.error, /하나만/)
    assert.equal(calls.length, 0)
  }
})

test('이름 하나만 지우는 길과 읽기는 지나간다', async () => {
  for (const args of [['cookies', 'set', 'sid', '', '--expires', '1'], ['cookies', 'get'], ['storage', 'local', 'get', 'k'], ['eval', "localStorage.removeItem('k')"]]) {
    const { handle, calls } = fake()
    const r = await handle({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, true, args.join(' '))
    assert.equal(calls.length, 1)
  }
})

test('mab js 걸음도 같은 막음을 받는다', async () => {
  const { handle, calls } = fake()
  const send = async (req) => handle(req)
  await assert.rejects(runScript("await tab('t1').run('cookies', 'clear')", { send }), (e) => e.code === 'usage')
  await assert.rejects(runScript("await tab('t1').run('storage', 'local', 'clear')", { send }), (e) => e.code === 'usage')
  assert.equal(calls.length, 0)
})

test('없는 파일 upload 는 엔진 전에 어느 파일인지 적어 거절, 있는 파일은 지나간다(상대 경로는 cwd 기준)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-up-'))
  fs.writeFileSync(path.join(dir, 'a.txt'), 'x')
  const { handle, calls } = fake()
  const bad = await handle({ op: 'run', tab: 't1', args: ['upload', '#f', 'a.txt', 'nope.txt'], cwd: dir })
  assert.equal(bad.ok, false)
  assert.equal(bad.code, 'usage')
  assert.ok(bad.error.includes('nope.txt'))
  assert.equal(calls.length, 0)
  const good = await handle({ op: 'run', tab: 't1', args: ['upload', '#f', 'a.txt'], cwd: dir })
  assert.equal(good.ok, true)
  // mab js 의 upload 도 같은 길
  await assert.rejects(runScript(`await tab('t1').upload('#f', ${JSON.stringify(path.join(dir, 'zz.txt'))})`, { send: async (r) => handle({ ...r, cwd: dir }) }), (e) => e.code === 'usage' && /zz\.txt/.test(e.message))
  fs.rmSync(dir, { recursive: true, force: true })
})

test('--timeout-ms 값 검사: 숫자가 아니거나 0 이하면 쓰는 법, 맞으면 스크립트에 넘김', () => {
  for (const v of ['abc', '0', '-5', '']) assert.ok(parseArgs(['js', '--timeout-ms', v, '-e', '1']).error, v)
  assert.ok(parseArgs(['js', '--timeout-ms']).error)
  const ok = parseArgs(['js', '--timeout-ms', '1000', '-e', '1'])
  assert.equal(ok.timeoutMs, 1000)
  assert.deepEqual(ok.script, ['-e', '1'])
  assert.equal(parseArgs(['js', '-e', '1']).timeoutMs, undefined)
})

const run = (args, env) => new Promise((res) => {
  const t = Date.now()
  execFile(process.execPath, [BIN, ...args], { env: { ...process.env, MAB_HOME: '/nonexistent-mab', ...env } }, (e, stdout, stderr) => res({ code: e?.code ?? 0, stderr, ms: Date.now() - t }))
})

test('1초 한도에 3초 스크립트 → 2초 안에 종료 코드 1, 한도 한 줄', async () => {
  const r = await run(['js', '--timeout-ms', '1000', '-e', 'await sleep(3000)'])
  assert.equal(r.code, 1)
  assert.ok(r.ms < 2000, `${r.ms}ms`)
  assert.match(r.stderr, /1000ms.*멈췄습니다/)
  assert.equal(r.stderr.trim().split('\n').length, 1)
})

test('--timeout-ms 0 은 종료 코드 2', async () => {
  const r = await run(['js', '--timeout-ms', '0', '-e', '1'])
  assert.equal(r.code, 2)
})
