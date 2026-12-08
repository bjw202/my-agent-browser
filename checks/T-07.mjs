// T-07 검증기(S11 칸 안 읽기·누르기, D-15 A): 제품 앱을 시험 모드로 띄워, 로컬 frameset(127.0.0.1)에 같은 출처 칸(SAME)과 다른 출처 칸(localhost, CROSS)이 있는 쪽을 연 탭에서
// `mab --tab <id> snapshot` 한 번에 두 칸의 글과 다른 출처 칸의 단추 ref 가 나오고, 그 ref 로 `click @eN` 을 눌러 칸 안 글이 CLICKED 로 바뀌면(다시 snapshot 으로 읽음) 한 회 통과.
// 한 회의 판정: (1) snapshot 한 번에 "CELL SAME"·"CELL CROSS" 가 모두 나온다 (2) 다른 출처 칸의 누르기 단추 ref 가 있다 (3) 그 ref 로 click 이 성공한다 (4) 다시 snapshot 에 "CLICKED CROSS" 가 나온다. 3회 3/3, 끝에 남은 엔진 데몬 0.
// 쓰는 법: node checks/T-07.mjs [--probe]   (제품 앱 `electron .` 을 MAB_TEST_MODE=1·MAB_QUIET=1, 임시 MAB_HOME, /tmp 아래 MAB_ENGINE_SOCKET_DIR 로 띄운다. 창은 보이지 않는다)
//   --probe: 한 번 더, 다른 출처 iframe 이 있는 쪽 탭이 strict 인지·frame·snapshot·click·snapshot --frame 이 어떻게 답하는지 원문을 찍는다(판정에는 안 쓴다).
// 종료 코드: 0 통과, 1 실패, 3 건너뜀(Electron·엔진이 없음). 끝나면 띄운 앱(안 꺼지면 SIGKILL)·시험 서버·임시 폴더를 치운다.
// M9 전에는 제품에 칸 잇기가 없어(다른 출처 칸은 snapshot 에 빈 Iframe 으로만 나옴) 실패가 맞다(T-05·T-06 선례).
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WS_RE = /wss?:\/\/[^\s"']+/g
const text = (res) => String(res?.data?.snapshot ?? res?.data?.text ?? '') // snapshot 답의 글(없으면 빈 글)
// 누르기 단추 ref 찾기: data.refs 에서 이름이 name 인 button
export function findButton(res, name) {
  const refs = res?.data?.refs ?? {}
  const hit = Object.entries(refs).find(([, v]) => v?.role === 'button' && v?.name === name)
  return hit ? hit[0] : null
}
// 한 회의 판정(순수 함수). r: { snap1, ref, clickOk, snap2 }
export function judgeRun(r) {
  const why = []
  if (!r.snap1Ok) why.push('snapshot 이 실패함')
  if (!r.snap1Text?.includes('CELL SAME')) why.push('snapshot 에 같은 출처 칸 글(CELL SAME)이 없음')
  if (!r.snap1Text?.includes('CELL CROSS')) why.push('snapshot 에 다른 출처 칸 글(CELL CROSS)이 없음')
  if (!r.ref) why.push('다른 출처 칸의 누르기 단추 ref 가 snapshot 에 없음')
  else if (!r.clickOk) why.push(`그 ref 로 click 이 실패함(${r.clickErr ?? ''})`)
  else if (!r.snap2Text?.includes('CLICKED CROSS')) why.push('누른 뒤 snapshot 에 칸 안 글 CLICKED CROSS 가 없음')
  return why
}

async function main() {
  const root = path.resolve(import.meta.dirname, '..')
  const electron = path.join(root, 'node_modules/.bin/electron')
  if (!fs.existsSync(electron)) {
    console.log('건너뜀: Electron 이 없습니다 (npm install)')
    process.exit(3)
  }
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 't07-'))
  const sockDir = fs.mkdtempSync('/tmp/t07ab-')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  const { send } = await import('../src/cli/mab.mjs')
  const { Engine, engineBinary, engineEnv } = await import('../src/main/engine.mjs')
  const { startT07Server } = await import('./T-07-server.mjs')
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
  const probe = process.argv.includes('--probe')
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const live = new Set()
  let appLog = '' // 앱 출력(엄격이 된 까닭 낱말 줄을 읽는 데만 씀)
  async function up() {
    const p = spawn(electron, ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
    live.add(p)
    p.once('exit', () => live.delete(p))
    let log = ''
    p.stdout.on('data', (d) => ((log += d), (appLog += d)))
    p.stderr.on('data', (d) => ((log += d), (appLog += d)))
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
  const out = { runs: [] }
  const probeOut = {}
  let srv = null
  try {
    srv = await startT07Server()
    const app = await up()
    for (let i = 0; i < 3; i++) {
      const r = {}
      let tab = null
      try {
        const created = await send({ op: 'tab-create', url: `${srv.outer}/xo` })
        tab = created?.data?.id
        if (!created?.ok || !tab) throw new Error('탭을 못 만듦: ' + JSON.stringify(created?.error ?? created).slice(0, 150))
        await sleep(300)
        const s1 = await run(tab, ['snapshot'])
        r.snap1Ok = !!s1?.ok
        r.snap1Text = text(s1)
        r.ref = findButton(s1, '누르기 CROSS')
        if (r.ref) {
          const c = await run(tab, ['click', '@' + r.ref])
          r.clickOk = !!c?.ok
          if (!c?.ok) r.clickErr = String(c?.error ?? c?.code ?? '').replace(WS_RE, 'ws://…').slice(0, 120)
          const s2 = await run(tab, ['snapshot'])
          r.snap2Text = text(s2)
        }
        r.why = judgeRun(r)
        r.ok = r.why.length === 0
      } catch (e) {
        r.ok = false
        r.why = [String(e?.message ?? e).replace(WS_RE, 'ws://…').slice(0, 200)]
      }
      if (tab) await send({ op: 'tab-close', tab }).catch(() => {})
      delete r.snap1Text
      delete r.snap2Text
      out.runs.push(r)
    }
    if (probe) {
      // 제품 앱에서 한 번: 다른 출처 iframe 쪽 탭의 엄격 여부와 frame·snapshot·click·옵션 거절 원문(주소·다리 글은 가린다)
      const shown = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (typeof v === 'string' ? v.replace(WS_RE, 'ws://…').slice(0, 400) : v)))
      const created = await send({ op: 'tab-create', url: `${srv.outer}/xi` })
      const tab = created?.data?.id
      await sleep(300)
      const list = await send({ op: 'tab-list' })
      const me = (list?.data?.tabs ?? list?.data ?? []).find?.((t) => t.id === tab)
      probeOut.tabList = shown(me)
      const steps = [['snapshot'], ['frame', '#xf'], ['snapshot'], ['frame', 'main'], ['snapshot'], ['frame', '@e3'], ['snapshot'], ['click', '@e3'], ['frame', 'main'], ['snapshot', '--frame', '#xf'], ['snapshot', '-i'], ['frame', 'main'], ['click', '@e2']]
      probeOut.steps = []
      for (const a of steps) {
        const t0 = Date.now()
        const res = await run(tab, a)
        probeOut.steps.push({ cmd: a.join(' '), ms: Date.now() - t0, ok: !!res?.ok, code: res?.code, error: shown(res?.error), snapshot: typeof res?.data?.snapshot === 'string' ? res.data.snapshot.slice(0, 300) : undefined })
      }
      // 로그인한 탭 쪽: 같은 쪽을 연 다른 탭에 비밀번호 칸이 생기면 strict 가 되고 그때 frame·snapshot·click 이 되는지는 M9 몫(분류표 읽기만): strict.mjs 에서 frame 은 allow, snapshot 옵션 --frame 은 표에 없는 옵션.
      // 쪽마다 엄격 여부(snapshot 한 번 뒤): 같은 출처 칸만 / 다른 출처 칸 / iframe 없음
      probeOut.strictByPage = {}
      for (const pg of ['/same', '/xo', '/xi', '/many?n=4&x=0', '/many?n=4&x=1', '/cell?name=Z']) {
        const c2 = await send({ op: 'tab-create', url: srv.outer + pg })
        const t2 = c2?.data?.id
        await sleep(300)
        await run(t2, ['snapshot'])
        const l2 = await send({ op: 'tab-list' })
        const m2 = (l2?.data?.tabs ?? l2?.data ?? []).find?.((t) => t.id === t2)
        probeOut.strictByPage[pg] = !!m2?.strict
        await send({ op: 'tab-close', tab: t2 }).catch(() => {})
      }
      // 엄격 탭 /xo 에서 되는 길: 같은 출처 칸 SAME 을 frame → snapshot → click @eN → snapshot, 바깥(메인)은 @eN 으로
      {
        const c3 = await send({ op: 'tab-create', url: `${srv.outer}/xo` })
        const t3 = c3?.data?.id
        await sleep(300)
        const rec = []
        const go = async (a) => { const res = await run(t3, a); rec.push({ cmd: a.join(' '), ok: !!res?.ok, code: res?.code, error: shown(res?.error), snapshot: typeof res?.data?.snapshot === 'string' ? res.data.snapshot.slice(0, 260) : undefined }); return res }
        const m0 = await go(['snapshot'])
        probeOut.findButtonSAME_inMainSnapshot = findButton(m0, '누르기 SAME') // 검증기의 ref 찾기가 진짜 답 모양에서 되는지(SAME 은 메인 스냅숏에 이미 나옴)
        await go(['frame', 'frame[name=same]'])
        const sn = await go(['snapshot'])
        const rf = findButton(sn, '누르기 SAME')
        if (rf) await go(['click', '@' + rf])
        await go(['snapshot'])
        await go(['frame', 'main'])
        await go(['frame', 'frame[name=cross]'])
        await go(['frame', 'main'])
        const mm = await go(['snapshot'])
        const ob = Object.entries(mm?.data?.refs ?? {}).find(([, v]) => v?.role === 'button')
        probeOut.strictXo = rec
        probeOut.strictXoFirstButtonInMain = ob ? ob[1].name : null
        const l3 = await send({ op: 'tab-list' })
        probeOut.strictXoStrict = !!(l3?.data?.tabs ?? l3?.data ?? []).find?.((t) => t.id === t3)?.strict
        await send({ op: 'tab-close', tab: t3 }).catch(() => {})
      }
      probeOut.strictReasonLines = appLog.split('\n').filter((l) => /로그인한 탭/.test(l)).map((l) => l.replace(/https?:\/\/\S+/g, '주소').slice(0, 120))
      probeOut.strictTableFrame = 'frame: allow(strict.mjs COMMANDS.frame), snapshot 옵션 표에 --frame 없음'
      await send({ op: 'tab-close', tab }).catch(() => {})
    }
    await down(app)
  } catch (e) {
    out.error = String(e?.message ?? e).replace(WS_RE, 'ws://…').slice(0, 300)
  } finally {
    for (const p of live) await down(p, 3000)
    try {
      const list = execFileSync(engineBinary(), ['session', 'list', '--json'], { env: Object.fromEntries(Object.entries(engineEnv({ socketDir: sockDir })).filter(([, v]) => v !== undefined)), encoding: 'utf8', timeout: 10_000 })
      out.leftDaemons = (JSON.parse(list).data?.sessions ?? []).length
    } catch {
      out.leftDaemons = -1
    }
    await new Engine({ home, socketDir: sockDir, runId: 't07' }).sweep().catch(() => {})
    srv?.close()
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
  }
  out.ok = out.runs.filter((x) => x.ok).length
  out.pass = !out.error && out.runs.length === 3 && out.ok === 3 && out.leftDaemons === 0
  console.log(JSON.stringify(out))
  if (probe) console.log('PROBE ' + JSON.stringify(probeOut))
  const why = [...new Set(out.runs.flatMap((r) => r.why ?? []))].join(' / ')
  console.log(out.pass ? `통과: ${out.ok}/3, 남은 데몬 ${out.leftDaemons}` : `실패: ${out.error ? out.error + ' — ' : ''}${out.ok}/3, 남은 데몬 ${out.leftDaemons}${why ? ' — ' + why : ''}`)
  process.exit(out.pass ? 0 : 1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
