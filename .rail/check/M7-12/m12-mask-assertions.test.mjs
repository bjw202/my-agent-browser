// M7-12 must 12: tests/m7-1-mask.test.mjs 의 단언이 약해졌다.
//  (가) 저장소 읽기 시험의 키 단언: 목록(키 없이 부른) 갈래에서 응답이 아니라 입력 fixture 의 data.key·data.entries 를 보므로, 반환에서 키가 사라져도 통과한다.
//  (나) 실앱 시험: 로그인한 탭에서 비밀 값을 쪽 본문에 올리는 단계(eval insertAdjacentHTML)가 이제 strict_tab 으로 거절돼, 본문 읽기(get text #ck)에는 비밀이 아예 없다
//      → 본문 읽기의 가림을 빼도 값이 0회라 통과한다(가림이 실제로 일했는지 확인하지 못한다).
// 방법(돌연변이 시험, must 13 과 같은 장치): 제품·시험 파일을 임시 복사본에 옮겨 일부러 망가뜨리고, 그 복사본에서 기존 시험의 해당 갈래만 돌린다.
// 약속: 망가뜨린 복사본에서는 그 갈래가 실패해야 한다(종료 코드 ≠ 0). 지금은 통과하므로 (가)(나) 시험이 실패한다.
// 장면 점검: 안 망가뜨린 복사본은 통과, 지금 시험이 잡는 돌연변이(응답 통째 비움·표 가림 제거)는 실제로 실패 → 복사·실행 장치가 돈다.
// 실앱 갈래(나)는 시험 모드·조용한 모드·임시 MAB_HOME·짧은 /tmp 엔진 소켓 폴더로만 앱을 띄운다(복사본의 시험 파일이 직접 띄움). HOME 은 바꾸지 않는다. 앱은 그 시험이 자기 pid 로 끈다.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const repo = path.resolve(import.meta.dirname, '../../..')
const TEST_FILE = 'tests/m7-1-mask.test.mjs'
const frontApp = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(읽지 못함)' } }

async function runCopy(label, { pattern, app = false }, mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `m712-12-${label}-`))
  try {
    fs.mkdirSync(path.join(dir, 'tests'))
    for (const d of ['src', 'scripts']) fs.cpSync(path.join(repo, d), path.join(dir, d), { recursive: true })
    fs.copyFileSync(path.join(repo, 'package.json'), path.join(dir, 'package.json'))
    fs.copyFileSync(path.join(repo, TEST_FILE), path.join(dir, TEST_FILE))
    fs.symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'))
    const edit = (rel, from, to) => {
      const f = path.join(dir, rel)
      const t = fs.readFileSync(f, 'utf8')
      assert.ok(t.includes(from), `장면 점검: 복사본 ${rel} 에 바꿀 자리가 없다: ${from.slice(0, 60)}`)
      fs.writeFileSync(f, t.replace(from, to))
    }
    if (!app) edit(TEST_FILE, 'before(async () => {', 'before(async () => {\n  if (process.env.M712_NO_APP) return') // 가짜 갈래만 돌릴 때는 앱을 띄우지 않는다
    mutate?.({ edit })
    const env = { ...process.env }
    delete env.NODE_TEST_CONTEXT
    if (app) {
      // 띠우기 전 환경을 글로 단언: 복사본 시험은 MAB_TEST_MODE=1·MAB_QUIET=1 을 직접 넣고 임시 MAB_HOME·짧은 /tmp 소켓 폴더를 직접 만든다. HOME 은 그대로.
      const src = fs.readFileSync(path.join(dir, TEST_FILE), 'utf8')
      assert.match(src, /MAB_TEST_MODE: '1', MAB_QUIET: '1'/, '앱은 시험 모드·조용한 모드로만 띄운다')
      assert.match(src, /mkdtempSync\(path\.join\(os\.tmpdir\(\), 'm71-'\)\)/, '임시 MAB_HOME')
      assert.match(src, /mkdtempSync\('\/tmp\/m71ab-'\)/, '짧은 /tmp 엔진 소켓 폴더')
      assert.equal(env.HOME, process.env.HOME)
    } else env.M712_NO_APP = '1'
    const out = await new Promise((resolve) => {
      const p = spawn(process.execPath, ['--test', '--test-reporter=tap', `--test-name-pattern=${pattern}`, TEST_FILE], { cwd: dir, env })
      let text = ''
      const kill = setTimeout(() => p.kill('SIGTERM'), 150_000)
      p.stdout.on('data', (d) => (text += d))
      p.stderr.on('data', (d) => (text += d))
      p.on('close', (code) => (clearTimeout(kill), resolve({ code, text })))
    })
    assert.match(out.text, /# tests 1\b/, `장면 점검: 고른 갈래 시험이 1개 돌아야 한다: ${out.text.slice(-300)}`)
    return out
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// ── (가) 저장소 읽기 갈래 ──
const STORAGE = { pattern: '가짜 엔진: storage 읽기' }
test('장면 점검 ①: 안 망가뜨린 복사본에서 저장소 갈래는 통과한다', async () => {
  const o = await runCopy('s-ok', STORAGE)
  assert.equal(o.code, 0, o.text.slice(-400))
})
test('장면 점검 ②: 저장소 응답을 통째로 비우면 지금 시험도 실패한다(장치가 돈다)', async () => {
  const o = await runCopy('s-empty', STORAGE, ({ edit }) => edit('src/main/commands.mjs', 'r.data = maskStorageAnswer(r.data, { list: !keyed })', 'r.data = { data: {} }'))
  assert.notEqual(o.code, 0)
})
test('must 12 (가): 목록 응답에서 key 이름 항목이 사라져도(실제 반환에서 키 제거) 저장소 시험이 실패해야 한다', async () => {
  const strip = "function strip(v) { if (Array.isArray(v)) return v.map(strip); if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (k !== 'key') o[k] = strip(x); return o } return v }"
  const o = await runCopy('s-key', STORAGE, ({ edit }) => edit('src/main/commands.mjs', 'r.data = maskStorageAnswer(r.data, { list: !keyed })', `r.data = maskStorageAnswer(r.data, { list: !keyed }); if (!keyed) { ${strip}; r.data = strip(r.data) }`))
  assert.notEqual(o.code, 0, '목록 응답에서 key 항목을 지웠는데 저장소 시험이 통과함(입력 fixture 의 data.key·data.entries 를 보기 때문)')
})

// ── (나) 실앱 갈래: 본문 읽기 가림 ──
const REAL = { pattern: '진짜 앱: 로그인한 탭의 cookies', app: true }
test('장면 점검 ③(실앱): 안 망가뜨린 복사본에서 실앱 갈래는 통과한다', async () => {
  const f0 = frontApp()
  const o = await runCopy('r-ok', REAL)
  console.log(`  (앞 앱 이름: 시작 전 ${f0}, 끝난 뒤 ${frontApp()})`)
  assert.equal(o.code, 0, o.text.slice(-600))
})
test('장면 점검 ④(실앱): 표 가림을 빼면 지금 실앱 시험도 실패한다(장치가 돈다)', async () => {
  const o = await runCopy('r-ticket', REAL, ({ edit }) => {
    edit('src/main/commands.mjs', 'v = maskSecrets(v, [...tickets], TICKET_MASK)\n    return maskTickets(v)', 'return v')
  })
  assert.notEqual(o.code, 0, '표 가림을 빼도 실앱 시험이 통과함')
})
test('must 12 (나): 본문·읽기 답에서 쿠키·저장소 가림을 빼도 실앱 시험이 실패해야 한다(비밀이 실제로 본문 읽기에 공급돼야 한다)', async () => {
  const o = await runCopy('r-mask', REAL, ({ edit }) => {
    edit('src/main/commands.mjs', '    v = maskSecrets(v, cookies, COOKIE_MASK)\n    v = maskCookieContext(v, context)\n    v = maskSecrets(v, storage, STORAGE_MASK)\n', '')
  })
  assert.notEqual(o.code, 0, '쿠키·저장소 가림을 통째로 뺐는데 실앱 시험이 통과함(본문 읽기에 비밀이 한 번도 안 실림)')
})
