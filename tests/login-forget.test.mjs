// M5-2 mab login forget: 가짜 쿠키 저장소·가짜 암호화·가짜 소켓 서버로(Electron 없이).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createLoginKeep } from '../src/main/login-keep.mjs'
import { createHandler } from '../src/main/commands.mjs'
import { loginKeepFile } from '../src/main/paths.mjs'
import { startServer } from '../src/main/server.mjs'
import { main, parseArgs } from '../src/cli/mab.mjs'

const SECRET = 'SECRET-VALUE-xyz789'
const sess = { name: 'sid', value: SECRET, domain: '127.0.0.1', path: '/', secure: false, httpOnly: true, sameSite: 'lax', session: true }
const fakeCrypto = { available: () => true, encrypt: (s) => Buffer.from('E:' + s), decrypt: (b) => b.toString().slice(2) }
const setup = (list = [sess]) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-'))
  const file = loginKeepFile({ MAB_HOME: home })
  const store = { list, async get() { return this.list }, async set() {} }
  const mk = () => createLoginKeep({ cookies: store, crypto: fakeCrypto, file, log() {}, debounceMs: 10 })
  return { home, file, store, mk, done: () => fs.rmSync(home, { recursive: true, force: true }) }
}
const handlerOf = (keep) => createHandler({ tabs: { list: () => [], get: () => null }, engine: {}, loginKeep: keep })

test('forget: 파일이 지워지고, 같은 실행에서 끄기(flush)·쿠키 변화에도 다시 안 생기며, 열린 탭 쿠키는 그대로', async (t) => {
  const s = setup()
  t.after(s.done)
  const keep = s.mk()
  await keep.flush()
  assert.ok(fs.existsSync(s.file))
  const r = await handlerOf(keep)({ op: 'login-forget' })
  assert.equal(r.ok, true)
  assert.ok(!fs.existsSync(s.file))
  keep.schedule()
  await keep.flush()
  await new Promise((x) => setTimeout(x, 40))
  assert.ok(!fs.existsSync(s.file))
  assert.deepEqual(s.store.list, [sess], '열린 탭의 쿠키 저장소는 건드리지 않음')
})

test('다음 실행(새 loginKeep)에서 새로 로그인하면 다시 남긴다', async (t) => {
  const s = setup()
  t.after(s.done)
  const keep = s.mk()
  await keep.flush()
  await keep.forget()
  const next = s.mk()
  await next.restore()
  await next.flush()
  assert.ok(fs.existsSync(s.file))
})

test('답: 지웠을 때·없을 때 모두 ok, 안내 문구가 있고 쿠키 정보는 없다', async (t) => {
  const s = setup()
  t.after(s.done)
  const keep = s.mk()
  await keep.flush()
  const h = handlerOf(keep)
  const a = await h({ op: 'login-forget' })
  const b = await h({ op: 'login-forget' })
  assert.match(a.data.message, /지웠습니다/)
  assert.match(b.data.message, /남긴 로그인이 없습니다/)
  for (const r of [a, b]) {
    const j = JSON.stringify(r)
    assert.match(j, /열린 탭의 로그인은 그대로/)
    assert.match(j, /사이트에서 로그아웃/)
    assert.ok(!j.includes(SECRET) && !j.includes('sid') && !j.includes('127.0.0.1'))
  }
})

test('loginKeep 이 없으면 한 줄 실패', async () => {
  const r = await createHandler({ tabs: { list: () => [], get: () => null }, engine: {} })({ op: 'login-forget' })
  assert.equal(r.ok, false)
  assert.ok(r.error)
})

test('명령줄: login forget 은 --tab 없이 요청이 되고, 다른 낱말은 쓰는 법 잘못', () => {
  assert.deepEqual(parseArgs(['login', 'forget']).req, { op: 'login-forget' })
  assert.ok(parseArgs(['login']).error)
  assert.ok(parseArgs(['login', 'x']).error)
  assert.ok(parseArgs(['login', 'forget', 'now']).error)
})

test('명령줄: 가짜 소켓 서버로 종료 코드 0 과 JSON 한 줄, 잘못 쓰면 2', async (t) => {
  const s = setup()
  t.after(s.done)
  const keep = s.mk()
  await keep.flush()
  const sock = path.join(s.home, 'mab.sock')
  const prev = process.env.MAB_HOME
  const srv = await startServer(handlerOf(keep), { socketPath: sock })
  t.after(() => srv.close())
  process.env.MAB_HOME = s.home
  t.after(() => (prev === undefined ? delete process.env.MAB_HOME : (process.env.MAB_HOME = prev)))
  const cap = () => ({ buf: '', write(x) { this.buf += x } })
  const o = cap(), e = cap()
  assert.equal(await main(['login', 'forget'], { out: o, err: e }), 0)
  assert.equal(o.buf.trim().split('\n').length, 1)
  assert.match(JSON.parse(o.buf).message, /로그아웃/)
  assert.equal(await main(['login'], { out: cap(), err: cap() }), 2)
})
