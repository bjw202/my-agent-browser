// M5-1 로그인 유지: 가짜 쿠키 저장소·가짜 암호화로 모듈을 직접 부른다(Electron·키체인 없이).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createLoginKeep } from '../src/main/login-keep.mjs'
import { loginKeepFile } from '../src/main/paths.mjs'

const SECRET = 'SECRET-VALUE-abc123'
const sess = { name: 'intranet_sid', value: SECRET, domain: '127.0.0.1', path: '/', secure: false, httpOnly: true, sameSite: 'lax', session: true }
const dom = { name: 'dom', value: 'v2', domain: '.example.test', path: '/app', secure: true, httpOnly: false, sameSite: 'no_restriction', session: true }
const persistent = { name: 'pers', value: 'v3', domain: '127.0.0.1', path: '/', secure: false, httpOnly: false, sameSite: 'unspecified', session: false, expirationDate: 9999999999 }

const fakeStore = (list = []) => ({
  list,
  setCalls: [],
  async get() { return this.list },
  async set(d) { this.setCalls.push(d) },
})
// 글자를 뒤집고 앞에 표식을 붙인 가짜 암호화(값이 그대로 안 보이면 됨).
const fakeCrypto = (available = true) => ({
  available: () => available,
  encrypt: (s) => Buffer.from('ENC:' + [...s].reverse().join('')),
  decrypt: (b) => {
    const t = b.toString()
    if (!t.startsWith('ENC:')) throw new Error('bad')
    return [...t.slice(4)].reverse().join('')
  },
})
const setup = (opts = {}) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lk-'))
  const file = loginKeepFile({ MAB_HOME: home })
  const lines = []
  const store = opts.store ?? fakeStore([sess, dom, persistent])
  const keep = createLoginKeep({ cookies: store, crypto: opts.crypto ?? fakeCrypto(), file, log: (m) => lines.push(m), debounceMs: opts.debounceMs ?? 20 })
  return { home, file, lines, store, keep, done: () => fs.rmSync(home, { recursive: true, force: true }) }
}

test('남긴 파일: 0700 폴더의 0600 파일, 값 글자가 그대로 없고 만료 있는 쿠키는 빠진다', async (t) => {
  const s = setup()
  t.after(s.done)
  await s.keep.flush()
  assert.equal(fs.statSync(path.dirname(s.file)).mode & 0o777, 0o700)
  assert.equal(fs.statSync(s.file).mode & 0o777, 0o600)
  const raw = fs.readFileSync(s.file, 'latin1')
  assert.ok(!raw.includes(SECRET) && !raw.includes('intranet_sid'))
  assert.deepEqual(fs.readdirSync(path.dirname(s.file)), ['session-cookies.bin'], '임시 파일이 남지 않음')
  const store2 = fakeStore()
  const n = await createLoginKeep({ cookies: store2, crypto: fakeCrypto(), file: s.file, log() {} }).restore()
  assert.equal(n, 2)
  assert.ok(!store2.setCalls.some((c) => c.name === 'pers'))
})

test('되살리면 이름·값·경로·secure·httpOnly·sameSite 가 같고 도메인 쿠키와 호스트 전용을 구분하며 만료는 없다', async (t) => {
  const s = setup()
  t.after(s.done)
  await s.keep.flush()
  const store2 = fakeStore()
  await createLoginKeep({ cookies: store2, crypto: fakeCrypto(), file: s.file, log() {} }).restore()
  const a = store2.setCalls.find((c) => c.name === 'intranet_sid')
  assert.equal(a.value, SECRET)
  assert.equal(a.path, '/')
  assert.equal(a.secure, false)
  assert.equal(a.httpOnly, true)
  assert.equal(a.sameSite, 'lax')
  assert.equal(a.domain, undefined, '호스트 전용은 도메인을 넣지 않음')
  assert.equal(a.url, 'http://127.0.0.1/')
  const b = store2.setCalls.find((c) => c.name === 'dom')
  assert.equal(b.domain, '.example.test')
  assert.equal(b.path, '/app')
  assert.equal(b.secure, true)
  assert.equal(b.sameSite, 'no_restriction')
  assert.ok(b.url.startsWith('https://example.test/app'))
  for (const c of store2.setCalls) assert.equal(c.expirationDate, undefined)
})

test('남길 세션 쿠키가 0개면 옛 파일을 지운다', async (t) => {
  const s = setup()
  t.after(s.done)
  await s.keep.flush()
  assert.ok(fs.existsSync(s.file))
  s.store.list = [persistent]
  await s.keep.flush()
  assert.ok(!fs.existsSync(s.file))
})

test('암호화를 못 쓰면 파일을 만들지 않고 옛 파일은 지우며 한 줄만 남긴다', async (t) => {
  const s = setup({ crypto: fakeCrypto(false) })
  t.after(s.done)
  fs.mkdirSync(path.dirname(s.file), { recursive: true })
  fs.writeFileSync(s.file, 'old')
  await s.keep.flush()
  await s.keep.flush()
  assert.ok(!fs.existsSync(s.file))
  assert.deepEqual(s.lines, ['로그인을 남기지 않습니다: 이 컴퓨터에서 암호화를 쓸 수 없음'])
  fs.writeFileSync(s.file, 'old')
  assert.equal(await s.keep.restore(), 0)
  assert.ok(!fs.existsSync(s.file))
})

test('깨진 파일·복호화 실패는 파일을 지우고 한 줄로 넘어간다', async (t) => {
  const s = setup()
  t.after(s.done)
  fs.mkdirSync(path.dirname(s.file), { recursive: true })
  fs.writeFileSync(s.file, 'garbage')
  assert.equal(await s.keep.restore(), 0)
  assert.ok(!fs.existsSync(s.file))
  assert.equal(s.lines.length, 1)
  fs.writeFileSync(s.file, fakeCrypto().encrypt('not json'))
  assert.equal(await s.keep.restore(), 0)
  assert.ok(!fs.existsSync(s.file))
})

test('앱 기록에는 개수만 있고 이름·값·도메인이 없다', async (t) => {
  const s = setup()
  t.after(s.done)
  await s.keep.flush()
  await s.keep.restore()
  assert.ok(s.lines.length >= 2)
  for (const l of s.lines) {
    assert.ok(!l.includes(SECRET) && !l.includes('intranet_sid') && !l.includes('127.0.0.1') && !l.includes('example.test'), l)
  }
  assert.ok(s.lines.some((l) => l.includes('2개')))
})

test('쿠키가 바뀐 뒤 잠깐 모아 한 번 남긴다', async (t) => {
  const s = setup({ debounceMs: 30 })
  t.after(s.done)
  s.keep.schedule()
  s.keep.schedule()
  s.keep.schedule()
  assert.ok(!fs.existsSync(s.file))
  await new Promise((r) => setTimeout(r, 150))
  assert.ok(fs.existsSync(s.file))
  assert.equal(s.lines.filter((l) => l.startsWith('로그인을 남겼')).length, 1)
})

test('forget: 지운 뒤 이번 실행 동안 다시 남기지 않는다', async (t) => {
  const s = setup()
  t.after(s.done)
  await s.keep.flush()
  assert.equal(await s.keep.forget(), true)
  assert.ok(!fs.existsSync(s.file))
  await s.keep.flush()
  assert.ok(!fs.existsSync(s.file))
  assert.equal(await s.keep.forget(), false)
})

test('레포 안에 쿠키 파일이 생기지 않는다', async (t) => {
  const s = setup()
  t.after(s.done)
  await s.keep.flush()
  const repo = path.resolve(import.meta.dirname, '..')
  assert.ok(path.relative(repo, s.file).startsWith('..'), '시험 파일은 레포 밖 임시 폴더')
  assert.ok(!fs.existsSync(path.join(repo, 'login')))
})

test('쉬고 있다가 처음 온 변화는 모으기 시간을 기다리지 않고 바로 남긴다', async (t) => {
  const s = setup({ debounceMs: 5000 })
  t.after(s.done)
  s.keep.schedule()
  await new Promise((r) => setTimeout(r, 100))
  assert.ok(fs.existsSync(s.file))
})

test('뒤이은 변화는 모았다가 한 번 더 남긴다', async (t) => {
  const s = setup({ debounceMs: 40 })
  t.after(s.done)
  s.keep.schedule()
  await new Promise((r) => setTimeout(r, 15))
  s.store.list = [sess]
  s.keep.schedule()
  s.keep.schedule()
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(s.lines.filter((l) => l.startsWith('로그인을 남겼')).length, 2)
  assert.ok(s.lines.some((l) => l.includes('1개')))
})

test('켤 때 쓰다 죽어 남은 임시 파일을 지우되 다른 파일은 두고 본 파일은 되살린다', async (t) => {
  const s = setup()
  t.after(s.done)
  await s.keep.flush()
  const dir = path.dirname(s.file)
  const tmp = `${s.file}.4242.tmp`
  const other = path.join(dir, 'other.txt')
  fs.writeFileSync(tmp, 'x')
  fs.writeFileSync(other, 'y')
  assert.equal(await s.keep.restore(), 2)
  assert.ok(!fs.existsSync(tmp))
  assert.ok(fs.existsSync(other))
})
