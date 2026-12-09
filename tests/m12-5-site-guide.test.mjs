// M12-5(G36, D-17 A): 사이트 안내 `mab skill <이름>`. 임시 MAB_HOME/sites 에 흉내 사이트용 예시를 시험이 만든다(회사 정보 없음).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'c125-'))
const sites = path.join(home, 'sites')
process.env.MAB_HOME = home
const { createHandler } = await import(path.join(root, 'src/main/commands.mjs'))
const { startServer } = await import(path.join(root, 'src/main/server.mjs'))
const { socketPath } = await import(path.join(root, 'src/main/paths.mjs'))
const { SKILL } = await import(path.join(root, 'src/cli/skill.mjs'))

const tabs = { list: () => [], get: () => null }
const handler = createHandler({ tabs, engine: { run: async () => ({}) }, settleMs: 0, testMode: true })
let server
const mab = (args, env = {}) => new Promise((resolve) => {
  const c = spawn(process.execPath, [path.join(root, 'bin/mab.mjs'), ...args], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = '', err = ''
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (err += d))
  c.on('close', (code) => resolve({ code, out, err }))
})
const put = (name, text, mode = 0o600) => { fs.writeFileSync(path.join(sites, `${name}.md`), text, { mode }); fs.chmodSync(path.join(sites, `${name}.md`), mode) }

test.before(async () => {
  fs.mkdirSync(sites, { mode: 0o700 }); fs.chmodSync(sites, 0o700)
  server = await startServer(handler, { socketPath: socketPath() })
})
test.after(async () => { await server.close(); fs.rmSync(home, { recursive: true, force: true }) })

test('mab skill sim: 안내 글을 찍고 관문 표본은 가려지며 권한이 바르면 경고 없음', async () => {
  put('sim', '# 흉내 사이트 안내\n주소 꼴: http://127.0.0.1:PORT/app\n열기: https://127.0.0.1/x?ticket=ZZtopsecret12345 끝\n')
  const r = await mab(['skill', 'sim'])
  assert.equal(r.code, 0, r.err)
  assert.ok(r.out.includes('흉내 사이트 안내') && r.out.includes('127.0.0.1:PORT/app'), r.out)
  assert.ok(!r.out.includes('ZZtopsecret12345'), r.out)
  assert.ok(!r.out.includes('주의:'), r.out)
  assert.equal(r.err, '')
})

test('권한이 느슨하면 글은 찍고 고치라는 한 줄을 붙인다', async () => {
  put('loose', '느슨한 안내', 0o644)
  fs.chmodSync(sites, 0o755)
  const r = await mab(['skill', 'loose'])
  fs.chmodSync(sites, 0o700)
  assert.equal(r.code, 0, r.err)
  assert.ok(r.out.includes('느슨한 안내'))
  const warn = r.out.split('\n').filter((l) => l.startsWith('주의:'))
  assert.equal(warn.length, 1, r.out)
  assert.ok(warn[0].includes('chmod 700') && warn[0].includes('chmod 600') && warn[0].includes('loose.md'), warn[0])
})

test('없는 이름은 종료 코드 1 과 한 줄(있는 이름 목록 붙음)', async () => {
  const r = await mab(['skill', 'nope'])
  assert.equal(r.code, 1)
  assert.equal(r.err.trim().split('\n').length, 1, r.err)
  assert.ok(r.err.includes('[site_not_found]') && r.err.includes('sim'), r.err)
  assert.equal(r.out, '')
})

test('나쁜 이름(../x, .x, 슬래시, 긴 이름, 인자 더)은 종료 코드 2 와 한 줄, 앱에 닿기 전에 거절', async () => {
  for (const bad of ['../x', '.x', 'a/b', 'a'.repeat(33), '-x', 'a b']) {
    const r = await mab(['skill', bad], { MAB_HOME: '/nonexistent-mab' }) // 앱이 없어도(종료 코드 3 이 아니라) 2
    assert.equal(r.code, 2, `${bad}: ${r.err}`)
    assert.equal(r.err.trim().split('\n').length, 1, r.err)
  }
  const r = await mab(['skill', 'sim', 'more'], { MAB_HOME: '/nonexistent-mab' })
  assert.equal(r.code, 2)
})

test('링크(파일·폴더)는 따라가지 않고 거절한다', async () => {
  const secret = path.join(home, 'outside.md')
  fs.writeFileSync(secret, '밖의 글 OUTSIDE-CONTENT')
  fs.symlinkSync(secret, path.join(sites, 'lnk.md'))
  const r = await mab(['skill', 'lnk'])
  assert.equal(r.code, 1)
  assert.ok(r.err.includes('[site_bad]') && !r.err.includes('OUTSIDE-CONTENT') && !r.out.includes('OUTSIDE-CONTENT'), r.err)
  const l = await mab(['skill'])
  assert.ok(!/ lnk\b/.test(l.out), '링크는 목록에 없다')
  // 폴더 자체가 링크
  const real = path.join(home, 'real-sites')
  fs.mkdirSync(real); fs.writeFileSync(path.join(real, 'x.md'), 'X-CONTENT')
  fs.renameSync(sites, path.join(home, 'sites-bak'))
  fs.symlinkSync(real, sites)
  const d = await mab(['skill', 'x'])
  fs.unlinkSync(sites); fs.renameSync(path.join(home, 'sites-bak'), sites)
  assert.equal(d.code, 1)
  assert.ok(!d.out.includes('X-CONTENT') && !d.err.includes('X-CONTENT'))
})

test('한도: 길면 앞부분과 "더 있음" 한 줄, 자르기는 관문 뒤(표본이 경계에 걸려도 새지 않음)', async () => {
  const pad = 'ㄱ'.repeat(9990)
  put('big', pad + ' https://127.0.0.1/x?ticket=BOUNDARYsecret99 ' + 'ㄴ'.repeat(5000))
  const r = await mab(['skill', 'big'])
  assert.equal(r.code, 0, r.err)
  assert.ok(r.out.includes('더 있음'), r.out.slice(-120))
  assert.ok(!r.out.includes('BOUNDARY') && !r.out.includes('ecret99'), '경계에 걸린 표본 조각이 남음')
  assert.ok(Buffer.byteLength(r.out) <= 32 * 1024, `${Buffer.byteLength(r.out)}바이트`)
})

test('mab skill 끝에 안내 이름 목록 한 줄, 기본 글은 그대로이고 8192바이트 이하', async () => {
  const r = await mab(['skill'])
  assert.equal(r.code, 0)
  assert.ok(r.out.startsWith(SKILL))
  const tail = r.out.slice(SKILL.length)
  assert.match(tail, /^사이트 안내: mab skill big · loose · sim( …)?\n$/)
  assert.ok(Buffer.byteLength(r.out) <= 8192, `${Buffer.byteLength(r.out)}`)
  assert.ok(!r.out.includes('흉내 사이트 안내'), '안내 글 자체는 기본 글에 없다')
})

test('앱이 꺼져 있어도 기본 mab skill 은 찍히고, 안내 읽기는 종료 코드 3 (앱이 꺼지면 이름 목록 줄 없음)', async () => {
  const off = fs.mkdtempSync(path.join(os.tmpdir(), 'c125off-'))
  fs.mkdirSync(path.join(off, 'sites'), { mode: 0o700 }); fs.writeFileSync(path.join(off, 'sites', 'sim.md'), 'x')
  const a = await mab(['skill'], { MAB_HOME: off })
  assert.equal(a.code, 0)
  assert.ok(a.out.startsWith(SKILL) && !a.out.includes('사이트 안내: mab skill sim'))
  assert.ok(!/\bsim\b/.test(a.out.slice(SKILL.length)), '디스크의 이름 sim 이 목록 줄로 새지 않는다')
  const b = await mab(['skill', 'sim'], { MAB_HOME: off })
  assert.equal(b.code, 3)
  assert.ok(b.err.includes('[app_down]'))
  fs.rmSync(off, { recursive: true, force: true })
})

test('이름이 아주 많아도 목록 줄이 8192바이트를 넘기지 않는다', async () => {
  const { siteListLine } = await import(path.join(root, 'src/cli/skill.mjs'))
  const names = Array.from({ length: 200 }, (_, i) => `site-number-${i}`)
  const line = siteListLine(names)
  assert.ok(Buffer.byteLength(SKILL) + Buffer.byteLength(line) <= 8192)
  assert.ok(line.includes('…'))
  assert.equal(siteListLine([]), '')
})

test('레포에는 sites/ 폴더·안내 파일이 없다', () => {
  const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n')
  assert.deepEqual(files.filter((f) => /(^|\/)sites\//.test(f) || /(^|\/)sites$/.test(f)), [])
})
