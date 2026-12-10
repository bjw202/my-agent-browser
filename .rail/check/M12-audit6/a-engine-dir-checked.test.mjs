// M12 감사6 must 1·3 재현: 엔진 소켓 폴더는 `engineSocketDirChecked(env)` 한 곳이 판정한다(없으면 `engine_dir_unsafe`, 링크 대상에 쓰기 없음).
// 지금 실패해야 하는 것(함수가 아직 없음): A①~A⑦·C①~C③ 전부(가져오기는 `import * as paths` 로 받고, 함수가 없으면 시험이 실패한다 — 건너뜀 아님).
//   A⑦ 은 Engine 이 링크 대상을 chmod 해 버리는 지금 코드 때문에도 실패한다. A⑧(정적)은 main·scripts 가 아직 engineSocketDir( 를 직접 부르므로 실패.
// 대조(지금도 통과해야 하는 것): 이 파일의 "대조" 시험(명시값이 짧은 절대 경로면 engineSocketDir 가 그대로 돌려줌).
// 주인 폴더 /tmp/mab-ab-<uid> 는 읽기만 한다(stat). 임시 폴더는 /tmp/a6-… 와 임시 MAB_HOME 만 쓰고 끝에 지운다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import * as paths from '../../../src/main/paths.mjs'

const root = path.resolve(import.meta.dirname, '../../..')
const uid = process.getuid?.() ?? 'u'
const ownerDir = `/tmp/mab-ab-${uid}`
const made = []
const mk = (prefix = 'a6-') => { const d = fs.mkdtempSync(path.join('/tmp', prefix)); made.push(d); return d }
const mkHome = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'a6-h-')); made.push(d); return d }
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })

function checked(env) {
  assert.equal(typeof paths.engineSocketDirChecked, 'function', 'paths.engineSocketDirChecked 가 없다')
  return paths.engineSocketDirChecked(env)
}
function assertUnsafe(fn) {
  assert.throws(fn, (e) => { assert.equal(e.code, 'engine_dir_unsafe'); return true })
}
const modeOf = (p) => fs.statSync(p).mode & 0o777

test('A① 기본 폴더를 명시값으로 주면(앱 자리는 임시) engine_dir_unsafe, 주인 폴더는 그대로', () => {
  const stat = () => { try { const s = fs.statSync(ownerDir); return { mode: s.mode, mtimeMs: s.mtimeMs, ino: s.ino } } catch { return null } }
  const before = stat()
  assertUnsafe(() => checked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: ownerDir }))
  assert.deepEqual(stat(), before, '주인 폴더가 시험 앞뒤로 달라졌다')
})

test('A② 명시값이 링크면 거절하고 대상 권한은 그대로', () => {
  const base = mk(); const target = path.join(base, 't'); fs.mkdirSync(target); fs.chmodSync(target, 0o755)
  const link = path.join(base, 'l'); fs.symlinkSync(target, link)
  assertUnsafe(() => checked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: link }))
  assert.equal(modeOf(target), 0o755)
})

test('A③ 해시 폴더 자리에 링크가 있으면 거절하고 대상 권한은 그대로', () => {
  const env = { MAB_HOME: mkHome() }
  const hashDir = paths.engineSocketDir(env)
  assert.notEqual(hashDir, ownerDir)
  assert.ok(!fs.existsSync(hashDir) && !fs.lstatSync(hashDir, { throwIfNoEntry: false }), '해시 폴더 자리가 이미 있다')
  const target = path.join(mk(), 't'); fs.mkdirSync(target); fs.chmodSync(target, 0o755)
  fs.symlinkSync(target, hashDir)
  try {
    assertUnsafe(() => checked(env))
    assert.equal(modeOf(target), 0o755)
  } finally { fs.unlinkSync(hashDir) }
})

test('A④ 이미 있는 내 폴더가 0755 면 거절', () => {
  const d = path.join(mk(), 's'); fs.mkdirSync(d); fs.chmodSync(d, 0o755)
  assertUnsafe(() => checked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: d }))
  assert.equal(modeOf(d), 0o755, '거절하면서 권한을 바꿨다')
})

test('A⑤ 없는 짧은 경로는 0700 으로 만들어지고 절대 경로를 돌려준다', () => {
  const d = path.join(mk(), 's')
  const got = checked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: d })
  assert.ok(path.isAbsolute(got)); assert.equal(got, d)
  assert.ok(fs.lstatSync(d).isDirectory()); assert.equal(modeOf(d), 0o700)
})

test('A⑥ 같은 env 로 두 번 부르면 같은 값(해시 폴더도 0700)', () => {
  const env = { MAB_HOME: mkHome() }
  const a = checked(env); const b = checked(env)
  try { assert.equal(a, b); assert.equal(modeOf(a), 0o700) } finally { fs.rmSync(a, { recursive: true, force: true }) }
})

test('A⑦ new Engine 은 링크 socketDir 에서 던지고 대상 권한은 그대로', async () => {
  const { Engine } = await import('../../../src/main/engine.mjs')
  const base = mk(); const target = path.join(base, 't'); fs.mkdirSync(target); fs.chmodSync(target, 0o755)
  const link = path.join(base, 'l'); fs.symlinkSync(target, link)
  try { assertUnsafe(() => new Engine({ home: path.join(mk(), 'eh'), socketDir: link, runId: 'a6' })) }
  finally { assert.equal(modeOf(target), 0o755, 'Engine 이 링크 대상을 chmod 했다') }
})

test('A⑧ main·scripts 는 engineSocketDirChecked 를 쓰고 engineSocketDir( 를 직접 부르지 않는다(정적)', () => {
  for (const f of ['src/main/main.mjs', 'scripts/run-tasks.mjs', 'scripts/mix-test.mjs', 'scripts/long-run.mjs']) {
    const text = fs.readFileSync(path.join(root, f), 'utf8')
    assert.match(text, /engineSocketDirChecked/, `${f} 가 engineSocketDirChecked 를 안 쓴다`)
    assert.doesNotMatch(text, /engineSocketDir\(/, `${f} 가 engineSocketDir( 를 직접 부른다`)
  }
})

test('C① 상대 경로 명시값은 거절', () => {
  assertUnsafe(() => checked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: 'rel-sock' }))
  assert.ok(!fs.existsSync(path.join(process.cwd(), 'rel-sock')), '상대 경로 폴더가 만들어졌다')
})

test('C② 65바이트 명시값은 거절(64바이트 한도)', () => {
  const p = '/tmp/' + 'a'.repeat(60)
  assert.equal(Buffer.byteLength(p), 65)
  assertUnsafe(() => checked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: p }))
  assert.ok(!fs.existsSync(p), '긴 경로 폴더가 만들어졌다')
})

test('C③ 짧은 절대 명시값은 통과하고 0700 으로 만들어진다', () => {
  const d = path.join(mk(), 'ok')
  assert.ok(Buffer.byteLength(d) <= 64)
  assert.equal(checked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: d }), d)
  assert.equal(modeOf(d), 0o700)
})

test('대조: 짧은 절대 명시값이면 engineSocketDir 는 그대로 돌려준다(지금도 통과)', () => {
  assert.equal(paths.engineSocketDir({ MAB_HOME: '/tmp/x', MAB_ENGINE_SOCKET_DIR: '/tmp/a6-zz' }), '/tmp/a6-zz')
})
