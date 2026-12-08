// T-06 검증기(S10 느린 쪽으로의 이동, D-14 A): 제품 앱을 시험 모드로 띄워, 앞 쪽(빠른 로컬 쪽)을 연 탭에서 3초 늦는 로컬 쪽으로
// `mab --tab <id> open <느린 주소> --timeout 1000` 을 걸고 답이 오자마자 탭이 앞 쪽(또는 새 쪽)에 살아 있는지 본다.
// 쓰는 법: node checks/T-06.mjs   (제품 앱 `electron .` 을 MAB_TEST_MODE=1·MAB_QUIET=1, 임시 MAB_HOME, /tmp 아래 MAB_ENGINE_SOCKET_DIR 로 띄운다. 창은 보이지 않는다)
// 종료 코드: 0 통과, 1 실패, 3 건너뜀(Electron·엔진이 없음). 끝나면 띄운 앱(안 꺼지면 SIGKILL)·시험 서버·임시 폴더를 치운다.
//
// 꼴 둘: head(머리 응답이 3초 늦음 → 새 문서가 안 섬 → 탭은 앞 쪽 그대로), body(머리는 곧·본문이 3초 늦음 → 새 문서가 이미 섬 → 탭은 새 쪽, committed 로 알림).
// 꼴마다 3회 3/3. 한 회의 판정(S10): (1) open 을 보낸 때부터 답까지 1.5초 안이고 답은 실패 답 (2) 탭 목록의 주소·제목이 꼴대로
// (3) 같은 탭에 `get title` 이 1초 안에 성공 (4) 이어서 click·snapshot 성공 (5) 답이 지금 주소를 담고 committed·stopped 로 어느 쪽인지 알린다(M8 이 채울 약속).
// 끝에 남은 엔진 데몬 0. M8 전에는 제품에 이 멈춤이 없으므로 실패가 맞다(T-05 선례).
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ANSWER_LIMIT_MS = 1500
export const GET_LIMIT_MS = 1000
// 답에서 committed·stopped·지금 주소를 찾는다(답의 어느 층이든: 최상위·data·receipt)
export function readAnswer(res) {
  const layers = [res, res?.data, res?.receipt, res?.data?.receipt].filter((x) => x && typeof x === 'object')
  const pick = (k) => layers.map((l) => l[k]).find((v) => v !== undefined)
  return { committed: pick('committed'), stopped: pick('stopped'), url: pick('url') ?? pick('currentUrl') ?? pick('nowUrl') }
}
// 한 회의 판정(순수 함수). expect: { url, title, committed }
export function judgeRun(r, expect) {
  const why = []
  if (!(r.answerMs <= ANSWER_LIMIT_MS)) why.push(`답이 ${ANSWER_LIMIT_MS}ms 안에 안 옴(${r.answerMs}ms)`)
  if (r.answer?.ok !== false) why.push('open 답이 실패 답이 아님')
  if (r.tabUrl !== expect.url) why.push(`탭 주소가 ${expect.url} 이 아님`)
  if (r.tabTitle !== expect.title) why.push(`탭 제목이 ${expect.title} 이 아님`)
  if (!(r.getMs <= GET_LIMIT_MS && r.getOk)) why.push(`get title 이 ${GET_LIMIT_MS}ms 안에 성공하지 못함(${r.getMs}ms)`)
  if (!r.clickOk) why.push('click 실패')
  if (!r.snapshotOk) why.push('snapshot 실패')
  const a = readAnswer(r.answer)
  if (a.committed !== expect.committed) why.push(`답의 committed 가 ${expect.committed} 이 아님(${a.committed})`)
  if (a.stopped !== true) why.push(`답의 stopped 가 true 가 아님(${a.stopped})`)
  if (a.url !== expect.url) why.push('답에 지금 주소가 없거나 다름')
  return why
}

async function main() {
  const root = path.resolve(import.meta.dirname, '..')
  const electron = path.join(root, 'node_modules/.bin/electron')
  if (!fs.existsSync(electron)) {
    console.log('건너뜀: Electron 이 없습니다 (npm install)')
    process.exit(3)
  }
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 't06-'))
  const sockDir = fs.mkdtempSync('/tmp/t06ab-')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  const { send } = await import('../src/cli/mab.mjs')
  const { Engine, engineBinary, engineEnv } = await import('../src/main/engine.mjs')
  const { startT06Server } = await import('./T-06-server.mjs')
  try {
    if (!fs.existsSync(engineBinary())) throw new Error('없음')
  } catch {
    console.log('건너뜀: 엔진(agent-browser)이 없습니다')
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
    process.exit(3)
  }
  // 띄우기 전 환경을 글로 단언한다
  const okEnv = !!process.env.MAB_HOME && sockDir.startsWith('/tmp/') && !sockDir.startsWith(`/tmp/mab-ab-${process.getuid()}`)
  console.log(`환경 단언: 시험모드=1 조용=1 임시앱자리=${!!process.env.MAB_HOME} 소켓폴더=/tmp 아래·기본 아님=${okEnv}`)
  if (!okEnv) process.exit(1)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const live = new Set()
  async function up() {
    const p = spawn(electron, ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
    live.add(p)
    p.once('exit', () => live.delete(p))
    let log = ''
    p.stdout.on('data', (d) => (log += d))
    p.stderr.on('data', (d) => (log += d))
    for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
    if (!log.includes('준비됨')) throw new Error('앱이 뜨지 않음: ' + log.slice(-300))
    return p
  }
  async function down(p, graceMs = 8000) {
    if (p.exitCode !== null || p.signalCode !== null) return 0
    const gone = new Promise((r) => p.once('exit', r))
    p.kill('SIGTERM')
    const ok = await Promise.race([gone.then(() => true), sleep(graceMs).then(() => false)])
    if (!ok) {
      p.kill('SIGKILL')
      await gone
      return -1
    }
    return 0
  }
  const run = (tab, args) => send({ op: 'run', tab, args })
  const FORMS = [
    { name: 'head', slow: (s) => s.slowHead, expect: (s) => ({ url: s.fast, title: 'FAST', committed: false }) },
    { name: 'body', slow: (s) => s.slowBody, expect: (s) => ({ url: s.slowBody, title: 'SLOWBODY', committed: true }) },
  ]
  const out = { forms: {} }
  let srv = null
  try {
    srv = await startT06Server({ delayMs: 3000 })
    const app = await up()
    for (const f of FORMS) {
      const runs = []
      for (let i = 0; i < 3; i++) {
        const r = {}
        let tab = null
        try {
          const created = await send({ op: 'tab-create', url: srv.fast })
          tab = created?.data?.id
          if (!created?.ok || !tab) throw new Error('탭을 못 만듦: ' + JSON.stringify(created?.error ?? created).slice(0, 150))
          await sleep(300)
          const t0 = Date.now()
          r.answer = await run(tab, ['open', f.slow(srv), '--timeout', '1000'])
          r.answerMs = Date.now() - t0
          const list = await send({ op: 'tab-list' })
          const me = (list?.data?.tabs ?? list?.data ?? []).find?.((t) => t.id === tab)
          r.tabUrl = me?.url
          r.tabTitle = me?.title
          const t1 = Date.now()
          const g = await run(tab, ['get', 'title'])
          r.getMs = Date.now() - t1
          r.getOk = !!g?.ok && (g.data?.title ?? g.data?.result) === f.expect(srv).title
          r.clickOk = !!(await run(tab, ['click', '#b']))?.ok
          r.snapshotOk = !!(await run(tab, ['snapshot', '-i']))?.ok
          r.why = judgeRun(r, f.expect(srv))
          r.ok = r.why.length === 0
        } catch (e) {
          r.ok = false
          r.why = [String(e?.message ?? e).slice(0, 200)]
        }
        if (tab) await send({ op: 'tab-close', tab }).catch(() => {})
        delete r.answer
        runs.push(r)
      }
      out.forms[f.name] = { ok: runs.filter((x) => x.ok).length, of: 3, runs }
    }
    await down(app)
  } catch (e) {
    out.error = String(e?.message ?? e).slice(0, 300)
  } finally {
    for (const p of live) await down(p, 3000)
    try {
      const list = execFileSync(engineBinary(), ['session', 'list', '--json'], { env: Object.fromEntries(Object.entries(engineEnv({ socketDir: sockDir })).filter(([, v]) => v !== undefined)), encoding: 'utf8', timeout: 10_000 })
      out.leftDaemons = (JSON.parse(list).data?.sessions ?? []).length
    } catch {
      out.leftDaemons = -1
    }
    await new Engine({ home, socketDir: sockDir, runId: 't06' }).sweep().catch(() => {})
    srv?.close()
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
  }
  const forms = Object.values(out.forms)
  out.pass = !out.error && forms.length === FORMS.length && forms.every((f) => f.ok === f.of) && out.leftDaemons === 0
  console.log(JSON.stringify(out))
  const summary = Object.entries(out.forms).map(([n, f]) => `${n} ${f.ok}/${f.of}`).join(', ') + `, 남은 데몬 ${out.leftDaemons}`
  console.log(out.pass ? `통과: ${summary}` : `실패: ${out.error ? out.error + ' — ' : ''}${summary}`)
  process.exit(out.pass ? 0 : 1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
