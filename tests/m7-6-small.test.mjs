// M7-6 작은 보강: 되살리기 실패 개수 기록, 엔진 화면 송출 표지·.target 잔재, 사람 차례 탭의 없는 명령, 알림 문구.
// 앱 없이 돈다(가짜 쿠키 저장소·가짜 탭, 엔진은 가짜 CDP 서버에 붙임). 운영체제 창·주인 포커스를 건드리지 않는다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { WebSocketServer } from 'ws'
import { HumanTurns, createHandler } from '../src/main/commands.mjs'
import { Engine } from '../src/main/engine.mjs'
import { createLoginKeep } from '../src/main/login-keep.mjs'

const SECRET = 'SECRET-VALUE-m76'

test('되살리기에서 쿠키 하나가 안 들어가면 앱 기록에 개수만 한 줄(이름·값·도메인 없음)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm76a-'))
  const file = path.join(dir, 'login')
  const crypto = { available: () => true, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() }
  const mk = (list, setFn) => ({ get: async () => list, set: setFn })
  const mine = [
    { name: 'okname', value: SECRET, domain: 'good.test', path: '/', session: true },
    { name: 'badname', value: SECRET, domain: 'bad.test', path: '/', session: true },
  ]
  try {
    const writer = createLoginKeep({ cookies: mk(mine, async () => {}), crypto, file, log: () => {}, debounceMs: 5 })
    await writer.flush()
    assert.ok(fs.existsSync(file))
    const lines = []
    const reader = createLoginKeep({
      cookies: mk([], async (d) => { if (d.name === 'badname') throw new Error('거절') }),
      crypto, file, log: (m) => lines.push(m),
    })
    assert.equal(await reader.restore(), 1)
    const failedLines = lines.filter((l) => l.includes('되살리지 못한 쿠키'))
    assert.deepEqual(failedLines, ['되살리지 못한 쿠키 1개'])
    for (const l of lines) for (const w of [SECRET, 'okname', 'badname', 'bad.test', 'good.test']) assert.ok(!l.includes(w), l)
    // 다 들어가면 그 줄이 없다
    const lines2 = []
    const ok = createLoginKeep({ cookies: mk([], async () => {}), crypto, file, log: (m) => lines2.push(m) })
    await ok.restore()
    assert.ok(!lines2.some((l) => l.includes('되살리지 못한')))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// 엔진 화면 송출은 처음부터 막을 길이 없다(엔진 0.43.0: "Streaming is always enabled"). 그래서 명령이 끝나면 바로 끄는 길을 시험한다.
test('엔진 데몬을 띄운 명령이 끝난 직후 소켓 폴더에 .stream 표지가 없고, 앱 끄기 뒤 .target 도 0 (다른 폴더는 그대로)', async () => {
  const base = fs.mkdtempSync('/tmp/m76e-')
  const other = path.join(base, 'other')
  fs.mkdirSync(other)
  const sockDir = path.join(base, 's')
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise((r) => wss.on('listening', r))
  wss.on('connection', (ws) =>
    ws.on('message', (m) => {
      const j = JSON.parse(m)
      let result = {}
      if (j.method === 'Target.getTargets') result = { targetInfos: [{ targetId: 'T1', type: 'page', title: 'x', url: 'about:blank', attached: false }] }
      if (j.method === 'Target.attachToTarget') result = { sessionId: 'S1' }
      if (j.method === 'Browser.getVersion') result = { product: 'Chrome/120', protocolVersion: '1.3', userAgent: 'x', jsVersion: '1', revision: '1' }
      if (j.method === 'Runtime.evaluate') result = { result: { type: 'string', value: 't' } }
      ws.send(JSON.stringify({ id: j.id, result, ...(j.sessionId ? { sessionId: j.sessionId } : {}) }))
    }),
  )
  const eng = new Engine({ home: path.join(base, 'h'), socketDir: sockDir, runId: 'm76' })
  try {
    const r = await eng.run('t1', `ws://127.0.0.1:${wss.address().port}/${'a'.repeat(64)}`, ['get', 'title'])
    assert.ok(r.success, r.error)
    assert.ok(fs.readdirSync(sockDir).some((n) => n.endsWith('.sock')), '데몬이 떠 있어야 시험이 뜻이 있다')
    assert.deepEqual(fs.readdirSync(sockDir).filter((n) => n.endsWith('.stream')), [])
    // 잔재: 이 앱 소켓 폴더의 .target 은 치우고, 다른 폴더·다른 이름은 건드리지 않는다
    fs.writeFileSync(path.join(sockDir, 'mab-old-t9.target'), 'x')
    fs.writeFileSync(path.join(other, 'mab-x.target'), 'x')
    fs.writeFileSync(path.join(sockDir, 'keep.txt'), 'x')
    await eng.sweep()
    assert.deepEqual(fs.readdirSync(sockDir).filter((n) => n.endsWith('.target')), [])
    assert.ok(fs.existsSync(path.join(other, 'mab-x.target')))
    assert.ok(fs.existsSync(path.join(sockDir, 'keep.txt')))
  } finally {
    await eng.sweep().catch(() => {})
    wss.close()
    fs.rmSync(base, { recursive: true, force: true })
  }
})

function fakeHuman() {
  const human = new HumanTurns({ count: async () => 0, urlOf: () => 'http://x/' })
  human.open('t1', 'newPasswordField', 'http://x/')
  const calls = []
  const tabs = {
    get: () => ({}), endpointOf: () => 'ws://127.0.0.1:49250/' + 'd'.repeat(64), list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', takeReceipt: () => ({}),
    passwordInfo: async () => ({ count: 0, values: [], focused: false }),
    humanTurnOf: (id) => human.turnOf(id),
  }
  const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), calls }
}

test('사람 차례 탭에 없는 명령은 usage, 있는 명령은 지금 규칙 그대로', async () => {
  const f = fakeHuman()
  const bad = await f.handle({ op: 'run', tab: 't1', args: ['clikc', '#a'] })
  assert.equal(bad.ok, false)
  assert.equal(bad.code, 'usage')
  assert.ok(!bad.error.includes('사람 차례'))
  const real = await f.handle({ op: 'run', tab: 't1', args: ['click', '#a'] })
  assert.equal(real.code, 'human_turn')
  const read = await f.handle({ op: 'run', tab: 't1', args: ['get', 'title'] })
  assert.equal(read.ok, true)
  assert.deepEqual(f.calls.map((a) => a[0]), ['get'])
})

test('사람 차례 알림 문구: handoff 는 넘김 문구, 로그인 꼴은 로그인 문구, 메모는 문구에 없음', async () => {
  const { humanTurnText } = await import('../src/main/commands.mjs')
  const NOTE = '메모-MEMO-zq9'
  const h = humanTurnText('t3', { reason: 'handoff', note: NOTE, before: 'http://x/', since: 1 })
  assert.match(h, /에이전트가 넘김/)
  assert.ok(!h.includes('로그인한 뒤'))
  for (const reason of ['basicAuth', '401', 'newPasswordField']) {
    const t = humanTurnText('t3', { reason, note: NOTE })
    assert.match(t, /로그인한 뒤/)
    assert.ok(!t.includes('넘김'))
    assert.equal(humanTurnText('t3', reason), t) // 글로 와도 같다
  }
  assert.equal(humanTurnText('t3', 'handoff'), h)
  assert.ok(!h.includes(NOTE) && !humanTurnText('t3', { reason: 'basicAuth', note: NOTE }).includes(NOTE))
})
