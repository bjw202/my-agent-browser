// M5-4 리뷰 고침: forget 실패 보고, forget 뒤 임시 파일 0, 쿠키가 계속 바뀌어도 최대 기다림 안에 남김.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createLoginKeep } from '../src/main/login-keep.mjs'
import { createHandler } from '../src/main/commands.mjs'

const fakeCrypto = { available: () => true, encrypt: (s) => Buffer.from('E:' + s), decrypt: (b) => b.toString().slice(2) }
const cookie = (value) => ({ name: 'sid', value, domain: '127.0.0.1', path: '/', secure: false, httpOnly: true, sameSite: 'lax', session: true })
const setup = (value = 'v0') => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm54-'))
  const file = path.join(dir, 'login', 'session-cookies.bin')
  const store = { list: [cookie(value)], async get() { return this.list }, async set() {} }
  return { dir, file, store, done: () => { try { fs.chmodSync(path.dirname(file), 0o700) } catch {} fs.rmSync(dir, { recursive: true, force: true }) } }
}
const handlerOf = (keep) => createHandler({ tabs: { list: () => [], get: () => null }, engine: {}, loginKeep: keep })

test('로그인 폴더를 쓰기 금지로 바꾸면 forget 은 지웠다고 하지 않는다', async (t) => {
  const s = setup()
  t.after(s.done)
  const keep = createLoginKeep({ cookies: s.store, crypto: fakeCrypto, file: s.file, debounceMs: 10 })
  await keep.flush()
  assert.ok(fs.existsSync(s.file))
  fs.chmodSync(path.dirname(s.file), 0o500)
  const r = await handlerOf(keep)({ op: 'login-forget' })
  assert.equal(r.ok, false)
  assert.match(r.error, /지우지 못했습니다/)
  assert.doesNotMatch(r.error, /지웠습니다/)
  assert.ok(!JSON.stringify(r).includes('v0'))
})

test('forget 뒤 쓰다 죽어 남은 임시 파일이 0', async (t) => {
  const s = setup()
  t.after(s.done)
  const keep = createLoginKeep({ cookies: s.store, crypto: fakeCrypto, file: s.file, debounceMs: 10 })
  await keep.flush()
  const tmp = `${s.file}.99999.tmp`
  fs.writeFileSync(tmp, 'x')
  await keep.forget()
  assert.ok(!fs.existsSync(tmp))
  assert.deepEqual(fs.readdirSync(path.dirname(s.file)), [])
})

test('쿠키가 모으기 시간보다 잦게 바뀌어도 최대 기다림 안에 파일이 새 값을 가진다', async (t) => {
  const s = setup('v0')
  t.after(s.done)
  const keep = createLoginKeep({ cookies: s.store, crypto: fakeCrypto, file: s.file, debounceMs: 200, maxWaitMs: 600 })
  keep.schedule()
  await new Promise((r) => setTimeout(r, 50))
  const read = () => fs.readFileSync(s.file).toString()
  assert.ok(read().includes('v0'))
  let last
  for (let i = 1; i <= 12; i++) {
    last = 'new' + i
    s.store.list = [cookie(last)]
    keep.schedule()
    await new Promise((r) => setTimeout(r, 100))
    if (read().includes('new')) break
  }
  assert.ok(read().includes('new'), '계속 바뀌는 동안에도 새 값이 파일에 남아야 함')
  await keep.flush()
})
