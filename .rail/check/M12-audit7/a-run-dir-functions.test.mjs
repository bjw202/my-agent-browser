// M12 감사7 must 1·2·3 재현(주인 결정 2026-12-10 항목 102): 엔진 폴더 설계 — 바탕 폴더 아래 앱이 시작할 때마다 새 실행 폴더(r-…)를 만들어 그 폴더만 쓰고 지운다.
// 함수 시험(앱 안 띄움). 지금은 새 함수가 없어 ③④⑤ 전부 실패, ①의 57바이트·②의 정규화 거절도 실패해야 한다(건너뜀 아님: `import * as paths`).
// 대조(지금도 통과): ① 56바이트 통과, ② `<임시>/x` 통과.
// 임시 /tmp/a7-… 와 임시 MAB_HOME 만 쓰고 끝에 지운다. 주인 폴더 /tmp/mab-ab-<uid> 는 읽기만(stat 앞뒤 같음).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import * as paths from '../../../src/main/paths.mjs'

const uid = process.getuid?.() ?? 'u'
const ownerDir = `/tmp/mab-ab-${uid}`
const made = []
const mk = () => { const d = fs.mkdtempSync('/tmp/a7-'); made.push(d); return d }
const mkHome = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'a7-h-')); made.push(d); return d }
const ownerStat = () => { try { const s = fs.statSync(ownerDir); return { mode: s.mode, mtimeMs: s.mtimeMs, ino: s.ino } } catch { return null } }
const ownerBefore = ownerStat()
test.after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true })
  assert.deepEqual(ownerStat(), ownerBefore, '주인 폴더가 시험 앞뒤로 달라졌다')
})
const need = (name) => { assert.equal(typeof paths[name], 'function', `paths.${name} 가 없다`); return paths[name] }
const checked = (explicit) => paths.engineSocketDirChecked({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: explicit })
const unsafe = (fn) => assert.throws(fn, (e) => { assert.equal(e.code, 'engine_dir_unsafe'); return true })
const unknown = (fn) => assert.throws(fn, (e) => { assert.equal(e?.code, 'engine_run_dir_unknown', `엔진 폴더 모름 오류가 아님: ${e?.message}`); return true })
const mode = (p) => fs.lstatSync(p).mode & 0o777

test('① 바탕 상한: 56바이트 통과(대조)', () => {
  const base = mk()
  const p = path.join(base, 'x'.repeat(56 - Buffer.byteLength(base) - 1))
  assert.equal(Buffer.byteLength(p), 56)
  assert.equal(checked(p), p)
})
test('① 바탕 상한: 57바이트 거절', () => {
  const base = mk()
  const p = path.join(base, 'x'.repeat(57 - Buffer.byteLength(base) - 1))
  assert.equal(Buffer.byteLength(p), 57)
  unsafe(() => checked(p))
})
test('② 정규화와 다른 명시값 거절, 정규 값 통과(대조)', () => {
  const b = mk()
  assert.equal(checked(`${b}/x`), `${b}/x`)
  for (const bad of [`${b}/x/`, `${b}/x/.`, `${b}/y/../x`, `${b}//x`]) unsafe(() => checked(bad))
})

// 실행 폴더 기록을 만들어 두는 도우미: 바탕·집·env·기록
function setup() {
  const base = mk()
  const env = { MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: base }
  const rec = need('createEngineRunDir')(base)
  need('writeEngineRunDir')(env, rec)
  return { base, env, rec }
}

test('③ createEngineRunDir: 바탕 바로 아래 r-…, 0700, 내 소유, 매번 새 폴더, dev·ino 는 lstat 과 같다', () => {
  const base = mk()
  const a = need('createEngineRunDir')(base)
  const b = paths.createEngineRunDir(base)
  for (const r of [a, b]) {
    assert.equal(path.dirname(r.dir), base)
    assert.ok(path.basename(r.dir).startsWith('r-'), r.dir)
    const st = fs.lstatSync(r.dir)
    assert.ok(st.isDirectory() && !st.isSymbolicLink())
    assert.equal(st.mode & 0o777, 0o700)
    assert.equal(st.uid, uid)
    assert.equal(r.dev, st.dev)
    assert.equal(r.ino, st.ino)
  }
  assert.notEqual(a.dir, b.dir)
})
test('④ 기록 파일: 이름·권한 0600·한 줄 JSON, 읽으면 같은 폴더', () => {
  const { env, rec } = setup()
  assert.equal(need('engineRunDirFile')(env), path.join(paths.mabHome(env), 'engine-run-dir'))
  const f = paths.engineRunDirFile(env)
  assert.equal(mode(f), 0o600)
  const text = fs.readFileSync(f, 'utf8')
  assert.equal(text.trim().split('\n').length, 1)
  assert.equal(JSON.parse(text).dir, rec.dir)
  assert.equal(fs.realpathSync(need('readEngineRunDir')(env)), fs.realpathSync(rec.dir))
})

test('⑤ 거절: 기록 파일 없음', () => {
  const base = mk()
  unknown(() => need('readEngineRunDir')({ MAB_HOME: mkHome(), MAB_ENGINE_SOCKET_DIR: base }))
})
test('⑤ 거절: JSON 틀림', () => {
  const { env } = setup()
  fs.writeFileSync(paths.engineRunDirFile(env), '{not json', { mode: 0o600 })
  unknown(() => paths.readEngineRunDir(env))
})
test('⑤ 거절: 지우고 같은 이름으로 다시 만듦(ino 다름)', () => {
  const { env, rec } = setup()
  assert.equal(fs.realpathSync(need('readEngineRunDir')(env)), fs.realpathSync(rec.dir)) // 만들기 전엔 맞다
  fs.renameSync(rec.dir, rec.dir + '.old')
  fs.mkdirSync(rec.dir, { mode: 0o700 })
  assert.notEqual(fs.lstatSync(rec.dir).ino, rec.ino)
  unknown(() => paths.readEngineRunDir(env))
})
test('⑤ 거절: 링크로 바꿔치기', () => {
  const { env, rec } = setup()
  assert.ok(need('readEngineRunDir')(env))
  fs.renameSync(rec.dir, rec.dir + '.old')
  fs.symlinkSync(rec.dir + '.old', rec.dir)
  unknown(() => paths.readEngineRunDir(env))
})
test('⑤ 거절: 0755 로 바뀜', () => {
  const { env, rec } = setup()
  assert.ok(need('readEngineRunDir')(env))
  fs.chmodSync(rec.dir, 0o755)
  unknown(() => paths.readEngineRunDir(env))
})
test('⑤ 거절: 바탕 밖 폴더를 적음', () => {
  const { env } = setup()
  const other = need('createEngineRunDir')(mk())
  fs.writeFileSync(paths.engineRunDirFile(env), JSON.stringify(other) + '\n', { mode: 0o600 })
  unknown(() => paths.readEngineRunDir(env))
})
test('⑤ 거절: 바탕 바로 아래가 아닌 더 깊은 폴더', () => {
  const { env, rec } = setup()
  const deep = path.join(rec.dir, 'sub')
  fs.mkdirSync(deep, { mode: 0o700 })
  const st = fs.lstatSync(deep)
  fs.writeFileSync(paths.engineRunDirFile(env), JSON.stringify({ dir: deep, dev: st.dev, ino: st.ino }) + '\n', { mode: 0o600 })
  unknown(() => paths.readEngineRunDir(env))
})
