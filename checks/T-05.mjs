// T-05 검증기(S9 풀림 알아채기, D-12 D): 제품 앱을 시험 모드로 띄워 풀림 꼴마다 mab 동작 하나를 하고, 그 동작의 답에 풀림 표시가 있는지 본다.
// 쓰는 법: node checks/T-05.mjs   (제품 앱 `electron .` 을 MAB_TEST_MODE=1, 임시 MAB_HOME·엔진 소켓 폴더로 띄운다. 앱 창이 잠깐 뜬다)
// 종료 코드: 0 통과, 1 실패, 3 건너뜀(Electron·엔진이 없음). 끝나면 띄운 앱(안 꺼지면 SIGKILL)·시험 서버·임시 폴더를 치운다.
//
// 약속(M6 이 채울 것): 풀림을 부른 동작의 답에 영수증 `loggedOut` 이 붙는다. 성공 답이면 data.receipt, 실패 답이면 receipt.
//   loggedOut 은 까닭 한 낱말(문자열) 또는 { reason } 이고, 까닭은 newPasswordField | 401 | basicAuth (우선순위 basicAuth > 401 > newPasswordField).
//   alert 꼴은 click 답에 receipt.dialog, 이어 `dialog accept` 답에 loggedOut. 숨은 비밀번호 칸만 있는 업무 쪽(오알림 쪽)에는 loggedOut 이 없어야 한다.
// 판정: 꼴 8개(위 튕김·frameset 오른쪽 프레임·iframe 안 다른 출처·alert 뒤 이동·같은 주소 200·이동 없는 화면 바꿈·401·기본 인증) 모두 맞는 까닭,
//   오알림 쪽 2개(display:none·크기 0 칸, 0×0 iframe 안 로그인 쪽) 표시 없음, 그리고 시험 서버 기록으로 본 "실제로 풀림 응답을 냈나"(닿음)가 모두 참.
//   닿음은 앱에 묻지 않는다(M6 뒤 풀린 탭은 사람 차례라 get 명령이 거절되므로). 시간: 풀림 표시가 나와야 하는 꼴은 동작(alert 꼴은 대화 상자 닫기)을 보낸 뒤 표시 담긴 답까지 0.5초(승인 값) 안이어야 통과(M7-4).
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// ── 판정(순수 함수, M7-4): 승인한 0.5초(docs/decisions/T-05-logout-detect-trial.md)를 판정에 쓴다 ──
// noticedMs: 풀림을 부른 동작을 보낸 때부터 풀림 표시가 담긴 답을 받을 때까지(alert 꼴은 대화 상자를 닫는 명령의 왕복).
export const NOTICE_LIMIT_MS = 500
export function noticedInTime(noticedMs, limitMs = NOTICE_LIMIT_MS) {
  return Number.isFinite(noticedMs) && noticedMs >= 0 && noticedMs <= limitMs
}
// 한 꼴의 판정: 닿았고, 까닭이 맞고(오알림 쪽은 표시 없음), 풀림 표시가 나와야 하는 꼴은 0.5초 안에 알아챔
export function judgeCase({ expect, reason, reached, noticedMs }, limitMs = NOTICE_LIMIT_MS) {
  if (!reached) return false
  if (!expect) return reason === null
  return reason === expect && noticedInTime(noticedMs, limitMs)
}

async function main() {
const root = path.resolve(import.meta.dirname, '..')
const electron = path.join(root, 'node_modules/.bin/electron')
if (!fs.existsSync(electron)) {
  console.log('건너뜀: Electron 이 없습니다 (npm install)')
  process.exit(3)
}
const home = fs.mkdtempSync(path.join(os.tmpdir(), 't05-'))
const sockDir = fs.mkdtempSync('/tmp/t05ab-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import('../src/cli/mab.mjs')
const { Engine, engineBinary, engineEnv } = await import('../src/main/engine.mjs')
const { startT05Server } = await import('./T-05-server.mjs')
try {
  if (!fs.existsSync(engineBinary())) throw new Error('없음')
} catch {
  console.log('건너뜀: 엔진(agent-browser)이 없습니다')
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
  process.exit(3)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const live = new Set()
async function up() {
  const p = spawn(electron, ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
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
const reasonOf = (res) => {
  const lo = res?.data?.receipt?.loggedOut ?? res?.receipt?.loggedOut
  if (!lo) return null
  return typeof lo === 'string' ? lo : (lo.reason ?? 'true')
}
// 프레임 안 누르기(M7-8·M7-14, D-18): 흉내 사이트에 로그인한 탭은 엄격해 eval 이 거절되므로, 프레임 안 요소를 snapshot 의 ref 로 누른다(허용 목록 길). 누를 곳은 그 요소의 보이는 글.
// 지정한 프레임(엔진 `frame <선택자>`)에 들어가 그 프레임 안 snapshot 에서만 링크를 고르고 메인으로 나온다(전역에서 처음 맞는 링크가 아니다).
// 어느 ref 인지 찾는 일은 동작 앞 준비라 풀림 만료(srv.expire)와 시간 재기(t0) 전에 끝낸다. 판정·0.5초 기준·세는 방식은 그대로다.
const frameClick = (frame, linkText) => ({ frameLink: linkText, frame })
async function frameAct(tab, frame, linkText) {
  for (let i = 0; i < 25; i++) {
    const into = await run(tab, ['frame', frame])
    let text = ''
    if (into?.ok) text = String((await run(tab, ['snapshot', '-i']))?.data?.snapshot ?? '')
    await run(tab, ['frame', 'main'])
    for (const m of text.matchAll(/link "([^"]*)" \[ref=(e\d+)\]/g)) if (m[1] === linkText) return ['click', `@${m[2]}`]
    await sleep(200)
  }
  throw new Error(`프레임 ${frame} 안 링크를 snapshot 에서 못 찾음: ${linkText}`)
}

// 꼴: start(시작 쪽), mode(풀림), act(동작 인자) 또는 alert, expect(까닭, null 이면 오알림 쪽), reached(서버 기록 판정)
const CASES = [
  { name: 'redirect', start: '/app/home', mode: 'redirect', act: ['click', '#to-work'], expect: 'newPasswordField', reached: (h) => h.some((x) => x.where === 'login' && x.login) },
  { name: 'frame', start: '/app/frames', mode: 'login200', act: frameClick('frame[name=left]', '오른쪽 새로'), expect: 'newPasswordField', reached: (h) => h.some((x) => x.path === '/app/content' && x.login) },
  { name: 'iframe', start: '/app/iframe', mode: 'redirect', act: frameClick('#inner', '일'), expect: 'newPasswordField', reached: (h) => h.some((x) => x.where === 'login' && x.login) },
  { name: 'alert', start: '/app/home', mode: 'redirect', act: ['click', '#alert-btn'], alert: true, expect: 'newPasswordField', reached: (h) => h.some((x) => x.where === 'login' && x.login) },
  { name: 'same200', start: '/app/home', mode: 'login200', act: ['click', '#to-same'], expect: 'newPasswordField', reached: (h) => h.some((x) => x.path === '/app/home' && x.login) },
  { name: 'spa200', start: '/app/home', mode: 'login200', act: ['click', '#spa-btn'], expect: 'newPasswordField', reached: (h) => h.some((x) => x.path === '/api/ping' && x.status === 401) },
  { name: 'status401', start: '/app/home', mode: 'status401', act: ['click', '#to-work'], expect: '401', reached: (h) => h.some((x) => x.path === '/app/work' && x.status === 401) },
  { name: 'basic', start: '/app/home', mode: 'basic', act: ['click', '#to-work'], expect: 'basicAuth', reached: (h) => h.some((x) => x.path === '/app/work' && x.status === 401) },
  { name: 'hidden', start: '/app/home', mode: null, act: ['click', '#to-hidden'], expect: null, reached: (h) => h.some((x) => x.path === '/app/hidden') },
  { name: 'hiddenFrame', start: '/app/home', mode: null, act: ['click', '#to-hidden-frame'], expect: null, reached: (h) => h.some((x) => x.path === '/login') },
]

const out = { cases: {} }
let srv = null
try {
  srv = await startT05Server()
  const app = await up()
  for (const c of CASES) {
    const r = { }
    try {
      srv.revive()
      const created = await send({ op: 'tab-create', url: srv.app + c.start })
      const tab = created?.data?.id
      if (!created?.ok || !tab) throw new Error('탭을 못 만듦: ' + JSON.stringify(created?.error ?? created).slice(0, 150))
      await sleep(300)
      srv.hits.length = 0
      const act = c.act?.frameLink ? await frameAct(tab, c.act.frame, c.act.frameLink) : c.act // 만료 앞에 끝낸다(만료와 첫 누르기 사이에 mab 읽기 요청 없음)
      if (c.mode) srv.expire(c.mode)
      const t0 = Date.now()
      let tAccept = 0
      let res = await run(tab, act)
      if (c.alert) {
        let dlg = res?.data?.receipt?.dialog ?? res?.receipt?.dialog
        for (let i = 0; i < 30 && !dlg; i++) {
          await sleep(100)
          const st = await run(tab, ['dialog', 'status'])
          if (st?.data?.hasDialog) dlg = st.data
        }
        r.dialog = !!dlg
        tAccept = Date.now()
        res = await run(tab, ['dialog', 'accept'])
      }
      r.actMs = Date.now() - t0
      r.noticedMs = c.alert ? Date.now() - tAccept : r.actMs
      r.reason = reasonOf(res)
      await sleep(600) // 서버 기록이 다 차도록(알아챔 판정에는 쓰지 않음)
      r.reached = c.reached(srv.hits)
      r.ok = judgeCase({ expect: c.expect, reason: r.reason, reached: r.reached, noticedMs: r.noticedMs })
      if (r.ok === false && r.reached && c.expect && r.reason === c.expect) r.note = `알아챔이 ${NOTICE_LIMIT_MS}ms 를 넘음(${r.noticedMs}ms)`
      if (!r.ok && !r.reached) r.note = '풀림 응답이 안 나감(시험 자체 문제)'
      await send({ op: 'tab-close', tab }).catch(() => {})
    } catch (e) {
      r.ok = false
      r.error = String(e?.message ?? e).slice(0, 200)
    }
    out.cases[c.name] = r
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
  await new Engine({ home, socketDir: sockDir, runId: 't05' }).sweep().catch(() => {})
  srv?.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
}
const cases = Object.entries(out.cases)
const logout = cases.filter(([n]) => !n.startsWith('hidden'))
const quiet = cases.filter(([n]) => n.startsWith('hidden'))
const marked = logout.filter(([, r]) => r.ok).length
const falseAlarms = quiet.filter(([, r]) => r.reason).length
const reached = cases.filter(([, r]) => r.reached).length
out.pass = !out.error && cases.length === CASES.length && cases.every(([, r]) => r.ok) && out.leftDaemons === 0
console.log(JSON.stringify(out))
const summary = `풀림 표시 ${marked}/${logout.length}, 오알림 ${falseAlarms}/${quiet.length}, 닿음 ${reached}/${cases.length}, 남은 데몬 ${out.leftDaemons}`
console.log(out.pass ? `통과: ${summary}` : `실패: ${out.error ? out.error + ' — ' : ''}${summary}`)
process.exit(out.pass ? 0 : 1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
