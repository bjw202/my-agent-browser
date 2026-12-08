// 2판(M2) 약속: 몰아 하기는 mab js 로만(엔진 batch 막음), 대화 상자가 뜬 탭은 곧바로 거절, 영수증은 일이 있을 때만,
// 내려받기는 그 탭 것만 그 탭 영수증에, mab js 걸음도 탭 거절·토큰 가림을 그대로 받는다.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { blockedReason, createHandler, NEED_TAB } from '../src/main/commands.mjs'
import { chooseSavePath, finishDownload } from '../src/main/downloads.mjs'
import { commandTimeout } from '../src/main/engine.mjs'
import { startServer } from '../src/main/server.mjs'

const TOKEN = 'b'.repeat(64)
const ENDPOINT = `ws://127.0.0.1:49222/${TOKEN}`
const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')

function fake({ dialog = null, receipt = {}, engineResult = { success: true, data: { ok: 1 } }, url = 'https://a/' } = {}) {
  const calls = []
  const state = { dialog, receipt, url }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null),
    endpointOf: () => ENDPOINT,
    list: () => [],
    dialogOf: () => state.dialog,
    urlOf: () => state.url,
    takeReceipt: () => {
      const r = state.receipt
      state.receipt = {}
      return r
    },
  }
  const engine = { run: async (id, ep, args) => (calls.push(args), typeof engineResult === 'function' ? engineResult(args, state) : engineResult) }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), calls, state }
}

test('엔진 batch 와 wait --download 는 엔진에 닿지 않는다', async () => {
  for (const args of [['batch', 'connect 9222'], ['batch', 'get cdp-url'], ['wait', '--download', 'x.pdf']]) {
    const { handle, calls } = fake()
    const r = await handle({ op: 'run', tab: 't1', args })
    assert.deepEqual([r.ok, r.code], [false, 'usage'], args.join(' '))
    assert.equal(calls.length, 0)
  }
  assert.match(blockedReason(['batch']), /mab js/)
})

test('대화 상자가 뜬 탭: dialog 말고는 엔진을 부르지 않고 곧바로 안내 한 줄', async () => {
  const { handle, calls } = fake({ dialog: { type: 'confirm', message: 'Sure?' } })
  const t0 = Date.now()
  const r = await handle({ op: 'run', tab: 't1', args: ['get', 'title'] })
  assert.equal(r.code, 'dialog_open')
  assert.match(r.error, /대화 상자가 떠 있습니다 \(confirm "Sure\?"\)\. 먼저 mab --tab t1 dialog accept 또는 dialog dismiss/)
  assert.ok(Date.now() - t0 < 1000)
  assert.equal(calls.length, 0)
  const ok = await handle({ op: 'run', tab: 't1', args: ['dialog', 'dismiss'] })
  assert.equal(ok.ok, true)
  assert.deepEqual(calls, [['dialog', 'dismiss']])
})

test('영수증은 일이 있을 때만: 새 탭·대화 상자·바뀐 주소·내려받기', async () => {
  const quiet = fake()
  const r0 = await quiet.handle({ op: 'run', tab: 't1', args: ['click', 'a'] })
  assert.equal(r0.data.receipt, undefined)
  const busy = fake({
    receipt: { popups: ['t9'], downloads: [{ file: 'a.txt', path: '/x/a.txt', size: 3, state: 'completed' }] },
    engineResult: (args, s) => ((s.url = 'https://b/'), (s.dialog = { type: 'alert', message: 'hi' }), { success: true, data: { clicked: 'a' } }),
  })
  const r1 = await busy.handle({ op: 'run', tab: 't1', args: ['click', 'a'] })
  assert.deepEqual(r1.data.receipt, { popups: ['t9'], dialog: { type: 'alert', message: 'hi' }, url: 'https://b/', downloads: [{ file: 'a.txt', path: '/x/a.txt', size: 3, state: 'completed' }] })
  // 읽기 명령에는 영수증을 붙이지 않는다
  const read = fake({ receipt: { popups: ['t9'] } })
  const r2 = await read.handle({ op: 'run', tab: 't1', args: ['get', 'title'] })
  assert.equal(r2.data.receipt, undefined)
})

test('영수증·오류에 섞인 토큰도 가린다', async () => {
  const { handle } = fake({ engineResult: (a, s) => ((s.url = ENDPOINT), { success: false, error: `boom ${ENDPOINT}` }) })
  const r = await handle({ op: 'run', tab: 't1', args: ['click', 'a'] })
  assert.ok(!JSON.stringify(r).includes(TOKEN))
})

test('엔진 시간 초과는 지금 주소와 다음에 할 일을 알려 준다', async () => {
  const { handle } = fake({ engineResult: { success: false, error: 'x', timedOut: 30_000 } })
  const r = await handle({ op: 'run', tab: 't1', args: ['get', 'title'] })
  assert.match(r.error, /30초 안에 끝나지 않았습니다.*https:\/\/a\/.*snapshot -i/)
  assert.equal(commandTimeout(['get', 'title']), 30_000)
  assert.equal(commandTimeout(['wait', 'x', '--timeout', '60000']), 65_000)
})

test('내려받기: 걸어 둔 경로는 그 탭에만, 안 건 것은 그 탭 영수증으로', () => {
  const resolved = []
  const a = { pendingDownload: { path: '/want/a.pdf', resolve: (r) => resolved.push(r) }, downloads: [] }
  const b = { pendingDownload: null, downloads: [] }
  assert.equal(chooseSavePath(a, 'x.pdf', '/dl'), '/want/a.pdf')
  assert.equal(chooseSavePath(b, '../../evil.pdf', '/dl', () => false), '/dl/evil.pdf')
  assert.equal(chooseSavePath(b, 'r.pdf', '/dl', (p) => p === '/dl/r.pdf'), '/dl/r (1).pdf')
  finishDownload(a, { file: 'x.pdf' })
  finishDownload(b, { file: 'r.pdf' })
  assert.deepEqual(resolved, [{ file: 'x.pdf' }])
  assert.deepEqual([a.downloads, b.downloads], [[], [{ file: 'r.pdf' }]])
})

function mab(argv, env, input) {
  return new Promise((res) => {
    const c = execFile(process.execPath, [BIN, ...argv], { env: { ...process.env, ...env } }, (e, stdout, stderr) => res({ code: e?.code ?? 0, stdout, stderr }))
    if (input !== undefined) c.stdin.end(input)
  })
}

test('mab js: 걸음마다 같은 소켓 요청, 탭 없는 걸음은 종료 코드 2, 토큰은 앱이 가린 그대로', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-js-'))
  const seen = []
  const real = fake({ engineResult: { success: true, data: { title: `T ${ENDPOINT}` } } })
  const srv = await startServer(async (req) => (seen.push(req), real.handle(req)), { socketPath: path.join(home, 'mab.sock') })
  t.after(() => srv.close())
  const env = { MAB_HOME: home, MAB_SESSION: '' }
  const ok = await mab(['js'], env, 'const p = tab("t1"); console.log(await p.title()); return { n: 2 }')
  assert.equal(ok.code, 0, ok.stderr)
  assert.equal(ok.stdout, 'T ws://127.0.0.1:49222/<가림>\n{"n":2}\n')
  assert.deepEqual(seen.map((r) => [r.op, r.tab, r.args]), [['run', 't1', ['get', 'title']]])
  const noTab = await mab(['js', '-e', 'await tab("").title()'], env)
  assert.equal(noTab.code, 2)
  assert.match(noTab.stderr, /^mab js: 어느 탭인지 적으세요/)
  const raw = await mab(['js', '-e', 'await tab("t1").run("get","--cdp","9222")'], env)
  assert.equal(raw.code, 2)
  assert.match(raw.stderr, /쓰지 않는 엔진 옵션/)
  const other = await mab(['js', '-e', 'await tab("t5").title()'], env)
  assert.equal(other.code, 1)
  assert.match(other.stderr, /탭 t5 가 없습니다/)
})

test('need_tab 문구는 그대로(1판 약속)', () => {
  assert.match(NEED_TAB, /--tab <id>/)
})

test('주소 기다리기 무늬: ** 는 아무 글자, * 는 / 를 뺀 글자, 무늬 없으면 전체가 같아야', async () => {
  const { urlMatcher } = await import('../src/main/commands.mjs')
  assert.equal(urlMatcher('**/page/2/')('https://quotes.toscrape.com/page/2/'), true)
  assert.equal(urlMatcher('**/page/2/')('https://quotes.toscrape.com/page/3/'), false)
  assert.equal(urlMatcher('https://a/*')('https://a/b/c'), false)
  assert.equal(urlMatcher('https://a/b')('https://a/b'), true)
  assert.equal(urlMatcher('https://a/b')('https://a/bc'), false)
})
