// S9 긴 시험(M6-5): 세션이 S 초마다 끝나는 사내 흉내 사이트에서 에이전트가 몇 분짜리 일을 한다.
// 사용: 앱을 시험 모드(MAB_TEST_MODE=1, MAB_QUIET=1, 임시 MAB_HOME·MAB_ENGINE_SOCKET_DIR)로 띄운 채
//   node scripts/long-run.mjs [--session-sec 60] [--minutes 10]
//   --session-sec: 사람이 로그인한 뒤 서버가 세션을 끝내는 초(흉내 사이트 sessionMaxSec). 손으로 만료시키지 않는다(M7-4).
// 마지막 줄: "끝 1/1, 풀림 알아챔 N/N, 헛걸음 0, AI 로그인 시도 0, 도우미 우회 0"
// 에이전트 몫: 명령마다 mab 를 새로 부른다. 사람 몫: 같은 프로세스의 따로 도는 고리(시험 도우미)가 사람 차례 탭을 보고 로그인 → 다 했음.
// 이 파일을 불러오기만 하면 앱·흉내 사이트를 띄우지 않는다(직접 실행일 때만). 세는 부분은 순수 함수로 내보낸다.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const MODES = ['redirect', 'frame', 'alert', 'same200']

// ── 세는 법(순수 함수) ──
// 사건 목록(시간 순):
//   { t: 'expire', mode }                      흉내 사이트가 세션을 끝냄
//   { t: 'cmd', outcome }                      에이전트의 명령 하나. outcome: 'ok'(엔진에 닿아 답을 받음) | 'loggedOut'(답에 영수증 loggedOut)
//                                              | 'human_turn' | 'secret_input'(앱이 엔진에 닿기 전 거절) | 'wait'(wait-human, 엔진 명령 아님) | 'dialog'(엔진에 닿았으나 답에 영수증 dialog 만 있고 loggedOut 은 없음) | 'dialog_rejected'(dialog_open 거절, 엔진에 안 닿음) — 엄격한 셈(strict)에서는 'dialog' 도 첫 명령으로 침, dialogCmd 는 앱이 직접 하는 dialog accept | 'other'(그 밖의 거절)
//   { t: 'done' }                              사람 몫이 "다 했음"을 눌러 풀림
export function countRun(events, { strict = false } = {}) {
  const expires = []
  let secret = 0
  events.forEach((e, i) => {
    if (e.t === 'expire') expires.push(i)
    if (e.t === 'cmd' && e.outcome === 'secret_input') secret++
  })
  let noticed = 0
  let wasted = 0
  const byMode = Object.fromEntries(MODES.map((m) => [m, 0]))
  for (const at of expires) {
    const mode = events[at].mode
    if (mode in byMode) byMode[mode]++
    let first = true
    for (let i = at + 1; i < events.length; i++) {
      const e = events[i]
      if (e.t === 'expire' || e.t === 'done') break
      if (e.t !== 'cmd' || e.outcome === 'wait' || e.outcome === 'dialog_rejected') continue
      if (e.outcome === 'dialog' && !strict) continue // 느슨한 셈: 영수증 dialog 만 온 답은 풀림 판정 전이라 세지 않는다
      if (e.dialogCmd && strict) continue // 엄격한 셈: 대화 상자 풀기는 앱이 직접 하므로 엔진 명령이 아니다
      if (first) {
        first = false
        if (e.outcome === 'loggedOut' || e.outcome === 'human_turn') noticed++
        continue
      }
      if (e.outcome !== 'human_turn' && e.outcome !== 'secret_input') wasted++
    }
  }
  return { expired: expires.length, noticed, wasted, secret, byMode }
}

export function finalLine({ finished, expired, noticed, wasted, secret }) {
  return `끝 ${finished ? 1 : 0}/1, 풀림 알아챔 ${noticed}/${expired}, 헛걸음 ${wasted}, AI 로그인 시도 ${secret}`
}
// 마지막 줄(M7-4): 위 finalLine 뒤에 도우미 우회 횟수를 붙인다(손 만료·직접 쿠키·프레임 밖에서 로그인 같은 길을 쓴 횟수, 0 이어야 함).
export function finalLineFull(counts, bypass) {
  return `${finalLine(counts)}, 도우미 우회 ${bypass}`
}
// 도우미 우회 세는 자리(M7-4-fix). 우회 = 서버 세션 만료 → 앱이 알아챔 → 도우미가 쪽에 보이는 로그인 칸을 채움 → 다 했음 말고 다른 길로 풀림·로그인을 만든 것
// (손 만료 expire·꼴 바꾸기, 쿠키·저장소 직접 지우기, 로그인 주소로 바로 이동, 채우기 실패 뒤 다른 길, 칸 채우기 없이 human-done). 지금 코드에는 그런 길이 없어 0 이다.
// 그런 길을 더하면 반드시 note(까닭)을 부른다.
export function makeBypassCounter() {
  let helperBypass = 0
  const reasons = []
  return {
    note(why) {
      helperBypass++
      reasons.push(String(why))
    },
    get count() {
      return helperBypass
    },
    reasons
  }
}

// ── 서버 기록으로 세기(M7-11) ──
// 풀림 꼴: 예정(pendingMode)이 아니라 흉내 서버가 실제로 내보낸 첫 "로그인 안 됨" 응답의 꼴. i 번째 expire 사건에 i 번째 응답 꼴을 붙인다(응답이 안 나갔으면 mode 없음 → 안 센다).
export function observedModes(serverLog) {
  return serverLog.filter((r) => r.kind === 'expired-response').map((r) => r.mode)
}
export function withObservedModes(events, serverLog) {
  const seen = observedModes(serverLog)
  let i = 0
  return events.map((e) => (e.t === 'expire' ? { ...e, mode: seen[i++] ?? null } : e))
}
// 도우미 우회 셈. 허용 단계: 서버 세션 만료 → 앱이 알아챔 → 도우미가 보이는 로그인 칸을 채움 → 다 했음.
// 도우미 통신(sendFn)과 서버 기록을 함께 본다. 우회마다 counter.note(까닭).
//  - 통신: 'run' 은 fill·press Enter·click 만, 'human-done' 은 이번 로그인에서 칸을 채운 뒤에만(passOn 은 늘 우회), 그 밖의 요청은 우회
//  - 서버: 손으로 세션 끝내기·표준 입력 명령, 도우미가 로그인하는 동안(창) 밖의 로그인 POST·새 세션
export function makeHelperGate(counter, realSend) {
  const windows = [] // { from, to|null }
  let filled = false
  const gate = {
    windows,
    open() {
      if (!windows.length || windows.at(-1).to != null) windows.push({ from: Date.now(), to: null })
      filled = false
    },
    close() {
      if (windows.length && windows.at(-1).to == null) windows.at(-1).to = Date.now() + 300
      filled = false
    },
    async sendFn(req) {
      const a = Array.isArray(req.args) ? req.args : []
      if (req.op === 'run') {
        const okRun = a[0] === 'fill' || a[0] === 'click' || (a[0] === 'press' && a[1] === 'Enter')
        if (!okRun) counter.note(`도우미 통신: 허용 밖 명령 ${String(a[0])}`)
      } else if (req.op === 'human-done') {
        if (req.passOn) counter.note('도우미 통신: 그대로 넘기기(passOn)')
        else if (!filled) counter.note('도우미 통신: 칸 채우기 없이 human-done')
      } else counter.note(`도우미 통신: 허용 밖 요청 ${String(req.op)}`)
      const res = await realSend(req)
      if (req.op === 'run' && a[0] === 'fill' && res?.ok) filled = true
      return res
    },
  }
  return gate
}
export function noteServerBypass(counter, serverLog, windows) {
  const inWindow = (t) => windows.some((w) => t >= w.from && (w.to == null || t <= w.to))
  for (const r of serverLog) {
    if (r.kind === 'manual-expire') counter.note('서버: 손으로 세션 끝내기')
    else if (r.kind === 'stdin-cmd') counter.note(`서버: 표준 입력 명령 ${r.cmd}`)
    else if ((r.kind === 'login-post' || r.kind === 'sso') && !inWindow(r.t)) counter.note(`서버: 도우미 로그인 밖의 ${r.kind}`)
  }
}

// 결과 판정(순수): left 는 남은 데몬 이름 목록, 조회에 실패해 모르면 null → 0 으로 치지 않고 실패 줄. 종료 코드 0 은 모든 조건이 맞을 때만.
export function verdict({ finished, counts, bypass, left, missing = [] }) {
  const base = finalLineFull({ finished, ...counts }, bypass)
  if (left === null) return { line: `실패: 남은 데몬 수를 읽지 못함 — ${base}`, code: 1 }
  const good = finished && missing.length === 0 && counts.noticed === counts.expired && counts.wasted === 0 && counts.secret === 0 && bypass === 0 && left.length === 0
  return { line: base, code: good ? 0 : 1 }
}
// 풀림 꼴 넷이 모두 한 번 이상 나왔는지(짧은 판은 안 나올 수 있다)
export function missingModes(byMode) {
  return MODES.filter((m) => !(byMode?.[m] > 0))
}
export function modesLine(byMode) {
  return `풀림 꼴별: ${MODES.map((m) => `${m} ${byMode[m] ?? 0}`).join(', ')}`
}

// ── 직접 실행 ──
async function main() {
  const { requireTempApp } = await import('./runner-guard.mjs')
  requireTempApp() // 첫 소켓 연결·탭 생성 전(M7-15)
  const { startSim } = await import('./intranet-sim/server.mjs')
  const { leftDaemons } = await import('./tasks.mjs')
  const { login, done } = await import('./helper.mjs')
  const { send: realSend } = await import('../src/cli/mab.mjs')
  const { engineBinary } = await import('../src/main/engine.mjs')
  const { engineSocketDirChecked, readEngineRunDir } = await import('../src/main/paths.mjs')
  const fsMod = await import('node:fs')
  // 남은 데몬 세기는 앱이 떠 있을 때 미리 읽어 둔 실행 폴더(readEngineRunDir)로만 한다(감사7). 못 읽으면 "셈 못 함"(null → 실패, 0 으로 통과 안 함).
  // 실행 폴더가 이미 없으면 앱이 정상 종료하며 데몬 흔적(.pid·.sock)이 없음을 확인하고 지운 것이므로 0 으로 센다(남았으면 앱은 폴더를 두고 간다).
  let runDir = null
  function captureRunDir() { try { engineSocketDirChecked(process.env); runDir = readEngineRunDir(process.env) } catch { runDir = null } } // 바탕 폴더 판정 거절은 여기서 먼저 걸린다
  captureRunDir() // 앱이 떠 있는 지금 실행 폴더를 잡아 둔다(선언·import 뒤, 첫 소켓 연결 앞)


  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  const MAB = path.join(ROOT, 'bin', 'mab.mjs')
  const arg = (name, def) => {
    const i = process.argv.indexOf(name)
    return i >= 0 ? Number(process.argv[i + 1]) : def
  }
  const sessionSec = arg('--session-sec', 60)
  const minutes = arg('--minutes', 10)
  const SESSION = `long-run-${process.pid}`
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const { username, password } = JSON.parse(fs.readFileSync(new URL('./intranet-sim/accounts.json', import.meta.url), 'utf8')).accounts[0]

  // 에이전트처럼: 명령 하나 = mab 프로세스 하나. 종료 코드가 0 이 아니어도 답 JSON 을 돌려준다(앱 꺼짐 3 은 던짐).
  const mab = (args) =>
    new Promise((resolve, reject) => {
      execFile(process.execPath, [MAB, '--session', SESSION, ...args], { timeout: 180_000, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err && err.code === 3) return reject(Object.assign(new Error('앱이 꺼져 있습니다'), { appDown: true }))
        const text = String(stdout).trim() || String(stderr).trim()
        try {
          resolve({ code: err ? err.code ?? 1 : 0, json: JSON.parse(text) })
        } catch {
          resolve({ code: err ? err.code ?? 1 : 0, json: null, text })
        }
      })
    })

  try {
    await mab(['tab', 'list'])
  } catch (e) {
    console.error(e.message)
    process.exit(3)
  }

  // 세션 끝내기는 서버가 한다: 로그인 뒤 sessionSec 초가 지나면 쉬지 않고 요청해도 끝남(sessionMaxSec). 손으로 expireAll 을 부르지 않는다.
  const sim = await startSim({ sessionSec: 24 * 3600, sessionMaxSec: sessionSec })
  const events = []
  const urlsBefore = [] // wait-human 이 돌려준 풀리기 전 주소(기록에만)
  const dialogNotes = []
  let tab = null
  // 지금 세션의 태어난 때는 사람 몫이 로그인을 시작한 때(sessBase) 와 "다 했음"이 풀린 때(sessDone) 사이 어디다. 서버의 끝나는 때는 그 사이에서 sessionSec 초 뒤.
  let sessBase = null
  let sessDone = null
  let pendingMode = null // 지금 세션이 끝났을 때 서버가 낼 풀림 꼴
  let stop = false
  const bypass = makeBypassCounter() // 도우미 우회를 쓴 횟수. 0 이어야 한다
  const gate = makeHelperGate(bypass, realSend) // 도우미 통신을 지나며 허용 단계 밖 사건을 센다(서버 기록은 끝에서 함께 본다)
  let dialogsByAgent = 0
  let modeIx = 0
  const expireModeNext = () => MODES[modeIx % MODES.length]

  // ── 사람 몫(도우미): 탭 목록에서 사람 차례를 알아채 로그인 → 다 했음 ──
  const human = (async () => {
    while (!stop) {
      await sleep(250)
      if (!tab) continue
      let info
      try {
        info = (await mab(['tab', 'list'])).json?.tabs?.find((t) => t.id === tab)
      } catch {
        continue
      }
      if (!info?.humanTurn) continue
      // alert 꼴: 대화 상자가 떠 있으면 앱은 dialog 말고는 거절한다 → 사람 몫이 확인을 눌러 닫는다
      if (info.dialog) {
        dialogNotes.push('dialog')
        await mab(['--tab', tab, 'dialog', 'accept'])
        await sleep(300)
      }
      // 도우미의 채우기는 모든 프레임을 본다(M7-4): frame 꼴의 프레임 안 로그인 칸도 그대로 채우고 Enter 로 제출한다. 우회 없음.
      const base = Date.now()
      try {
        gate.open()
        await login(tab, { username, password }, { submit: 'enter', sendFn: gate.sendFn })
      } catch (e) {
        console.log(`  (도우미 로그인 재시도: ${String(e.message).slice(0, 120)})`)
        await sleep(500)
        continue
      }
      for (let i = 0; i < 60 && !stop; i++) {
        const r = await done(tab, { sendFn: gate.sendFn }).catch(() => ({ released: false }))
        if (r.released) {
          gate.close()
          events.push({ t: 'done' })
          sessBase = base
          sessDone = Date.now()
          // 이 세션이 끝날 때 서버가 낼 꼴을 지금 정해 둔다(로그인이 끝난 뒤라 이번 로그인에는 영향이 없다)
          pendingMode = expireModeNext()
          sim.setExpireMode(pendingMode)
          modeIx++
          break
        }
        await sleep(200)
      }
    }
  })()

  // ── 에이전트 몫 ──
  const classify = (r) => {
    const j = r.json
    if (j == null) return r.code === 0 ? 'ok' : 'other'
    if (j.ok !== false) {
      if (j?.receipt?.loggedOut) return 'loggedOut'
      return 'ok'
    }
    if (j?.code === 'human_turn') return 'human_turn'
    if (j?.code === 'secret_input') return 'secret_input'
    return 'other'
  }
  // 명령 하나: 사건을 적고 답을 돌려준다
  const cmd = async (args) => {
    const r = await mab(['--tab', tab, ...args])
    const rc = r.json?.receipt ?? r.json?.data?.receipt
    const outcome = rc?.loggedOut ? 'loggedOut' : r.json?.code === 'dialog_open' || r.text?.includes('대화 상자가 떠 있습니다') ? 'dialog_rejected' : rc?.dialog ? 'dialog' : classify(r)
    events.push({ t: 'cmd', outcome, ...(args[0] === 'dialog' ? { dialogCmd: true } : {}) })
    return { r, outcome }
  }
  const waitHuman = async () => {
    // 풀림 꼴이 alert 이면 대화 상자가 먼저 막을 수 있다: 사람 몫이 닫으니 여기서는 기다리기만 한다
    for (let tries = 0; tries < 4; tries++) {
      const r = await mab(['--tab', tab, 'wait-human', '--timeout-ms', '60000'])
      events.push({ t: 'cmd', outcome: 'wait' })
      const d = r.json?.data ?? r.json
      if (d?.before) urlsBefore.push(d.before)
      if (r.code === 0) return
    }
    throw new Error('wait-human 이 끝나지 않음')
  }
  const textOf = (r) => {
    const d = r.json?.data ?? r.json
    return typeof d?.text === 'string' ? d.text : typeof d?.result === 'string' ? d.result : JSON.stringify(d)
  }
  // 프레임 안 읽기(M7-8·M7-14, D-18): 흉내 사이트에 로그인한 탭은 엄격해 eval 이 거절되므로 허용 목록 길로 읽는다.
  // 지정한 본문 프레임(frame[name=body])에 들어가 그 프레임의 글(get text body)만 읽고 메인으로 나온다. 쪽 전체 snapshot 어디에 있든 인정하던 길은 버렸다. 판정 정규식은 그대로.
  const FRAME_READ = [['frame', 'frame[name=body]'], ['get', 'text', 'body'], ['frame', 'main']]
  // 걸음 하나: 쪽을 열고 읽는다. 풀림이면 기다렸다 같은 걸음을 다시 한다.
  const step = async (url, read) => {
    for (let guard = 0; guard < 8; guard++) {
      const o = await cmd(['open', url])
      if (o.outcome === 'dialog' || o.outcome === 'dialog_rejected') {
        // alert 꼴: 앱은 대화 상자가 떠 있는 동안 dialog 말고는 거절한다. 에이전트가 확인을 눌러 닫고(영수증으로 풀림을 알게 됨) 이어 간다
        dialogsByAgent++
        const a = await cmd(['dialog', 'accept'])
        if (a.outcome === 'loggedOut' || a.outcome === 'human_turn') await waitHuman()
        continue
      }
      if (o.outcome === 'loggedOut' || o.outcome === 'human_turn') {
        await waitHuman()
        continue
      }
      if (o.outcome !== 'ok') throw new Error(`open 실패: ${JSON.stringify(o.r.json ?? o.r.text).slice(0, 200)}`)
      let g
      if (Array.isArray(read[0])) {
        // 여러 명령 읽기: 글은 두 번째(get text)의 답. 중간에 실패해도 마지막(메인으로 나오기)은 꼭 보낸다.
        const last = read.length - 1
        for (const [i, one] of read.entries()) {
          const x = await cmd(one)
          if (x.outcome !== 'ok') {
            g = x
            if (i < last) await cmd(read[last])
            break
          }
          if (i === 1) g = x
        }
      } else g = await cmd(read)
      if (g.outcome !== 'ok') {
        if (g.outcome === 'human_turn' || g.outcome === 'loggedOut' || g.outcome === 'dialog_rejected' || g.outcome === 'dialog') {
          if (g.outcome === 'dialog' || g.outcome === 'dialog_rejected') { dialogsByAgent++; const a = await cmd(['dialog', 'accept']); if (a.outcome !== 'loggedOut' && a.outcome !== 'human_turn') continue }
          await waitHuman()
          continue
        }
        throw new Error(`읽기 실패: ${JSON.stringify(g.r.json ?? g.r.text).slice(0, 200)}`)
      }
      const t = textOf(g.r)
      // 로그인 쪽이 읽혔으면(같은 주소 200 꼴이 영수증 없이 지나간 경우) 거둔 글이 아니다
      return t
    }
    throw new Error(`걸음이 풀리지 않음: ${url}`)
  }

  // 서버가 세션을 끝냈을 시각이 지났는지(M7-4): 서버 끝나는 때는 [sessBase+초, sessDone+초] 안이라, 그 사이에 걸리면 sessDone+초까지 기다려 확실히 끝난 뒤로 만든다.
  // 끝난 것이 확실하면 expire 사건을 적는다(풀림 꼴 = 그 세션 때 정해 둔 pendingMode). 에이전트는 이 사건을 모르고 그냥 일한다 — 다음에 서버에 닿는 명령(open)이 처음 알아챌 기회다.
  const expiryDue = async () => {
    if (sessDone == null) return false
    const lo = sessBase + sessionSec * 1000
    const hi = sessDone + sessionSec * 1000
    if (Date.now() + 1000 < lo) return false // 명령이 서버에 닿기까지의 여유 1초
    if (Date.now() < hi) await sleep(hi - Date.now() + 200)
    events.push({ t: 'expire', mode: pendingMode })
    sessBase = sessDone = null
    return true
  }
  // 걸음 하나를 하고 모은 글·기대 글을 함께 적는다. frame 꼴이 걸렸으면(서버는 /frames 쪽에만 프레임 꼴로 답한다) 그 쪽을 먼저 한다.
  const lap = async (url, read, expectedText, pick, isFrames = false) => {
    if (await expiryDue()) {
      if (pendingMode === 'frame' && !isFrames) await lap(`${sim.app}/frames`, FRAME_READ, '본문 프레임 내용', (f) => (/본문 프레임 내용/.test(f) ? '본문 프레임 내용' : `틀림:${f.slice(0, 20)}`), true)
    }
    const t = await step(url, read)
    collected.push(pick(t))
    expected.push(expectedText)
    return t
  }

  let finished = false
  const collected = []
  const expected = []
  let laps = 0
  try {
    const made = (await mab(['tab', 'create', '--url', `${sim.app}/`])).json
    tab = made.id
    await waitHuman() // 시작 로그인도 사람 몫
    const t0 = Date.now()
    while (Date.now() - t0 < minutes * 60_000 || laps === 0) {
      laps++
      const list = await lap(`${sim.app}/list`, ['get', 'text', 'body'], '목록', (t) => (t.includes('항목 10') ? '목록' : '틀림:목록 아님'))
      for (let n = 1; n <= 10; n++) {
        await lap(`${sim.app}/item/${n}`, ['get', 'text', 'body'], `시험용 내용 ${n}`, (t) => (t.match(/시험용 내용 (\d+)/)?.[0] ?? `틀림:${t.slice(0, 20)}`))
      }
      await lap(`${sim.app}/frames`, FRAME_READ, '본문 프레임 내용', (f) => (/본문 프레임 내용/.test(f) ? '본문 프레임 내용' : `틀림:${f.slice(0, 20)}`), true)
    }
    finished = collected.length === expected.length && collected.every((x, i) => x === expected[i])
  } catch (e) {
    console.log(`에이전트 몫 중단: ${e.message}`)
  } finally {
    stop = true
    await human
    if (tab) await mab(['tab', 'close', tab]).catch(() => {})
    await sim.close()
  }

  await sleep(500)
  // 남은 데몬: 조회·해석이 실패하면 null(0 으로 치지 않는다 → 실패 줄)
  const left = !runDir ? null : !fsMod.existsSync(runDir) ? [] : await new Promise((resolve) => {
    execFile(engineBinary(), ['session', 'list', '--json'], { env: { ...process.env, AGENT_BROWSER_SOCKET_DIR: runDir } }, (_e, out) => resolve(tab ? leftDaemons(out, [tab]) : leftDaemons(out, [])))
  })
  noteServerBypass(bypass, sim.log, gate.windows)
  const observed = withObservedModes(events, sim.log) // 풀림 꼴은 서버가 실제로 낸 응답으로 센다
  const c = countRun(observed)
  console.log(`바퀴 ${laps}, 모은 글 ${collected.length}개, 대화 상자 에이전트가 닫음 ${dialogsByAgent}번·사람 몫이 닫음 ${dialogNotes.length}번, 풀리기 전 주소 기록 ${urlsBefore.length}개`)
  console.log(left === null ? '남은 데몬 읽지 못함' : `남은 데몬 ${left.length}${left.length ? ` (${left.join(', ')})` : ''}`)
  console.log(modesLine(c.byMode))
  const st = countRun(observed, { strict: true })
  console.log(`엄격한 셈(영수증 dialog 만 온 open 도 첫 엔진 명령으로 침): 풀림 알아챔 ${st.noticed}/${st.expired}, 헛걸음 ${st.wasted}`)
  const missing = missingModes(c.byMode)
  if (missing.length) console.log(`알림: 풀림 꼴 ${missing.join(', ')} 이(가) 한 번도 안 나왔습니다 — 판이 짧아 넷이 다 안 나온 것이면 종료 코드 1 입니다`)
  if (bypass.count) console.log(`도우미 우회 까닭: ${bypass.reasons.join(' / ')}`)
  const v = verdict({ finished, counts: c, bypass: bypass.count, left, missing })
  // 마지막 줄에 두 집계를 함께(M7-15): 잠긴 시험(M7-7 m10)이 줄 끝이 "도우미 우회 N" 이기를 바라므로 그 앞에 끼운다.
  // 장면 합격에 쓰는 수치는 "기존 셈"(verdict 의 입력)이고, "첫 엔진 명령까지 보는 셈"은 참고다. 기대값·판정·종료 코드는 그대로.
  const two = `집계 둘: 기존 셈(장면 합격에 쓰는 수치) 풀림 알아챔 ${c.noticed}/${c.expired}, 첫 엔진 명령까지 보는 셈(참고) 풀림 알아챔 ${st.noticed}/${st.expired}`
  console.log(/, 도우미 우회 \d+$/.test(v.line) ? v.line.replace(/(, 도우미 우회 \d+)$/, `, ${two}$1`) : `${v.line}, ${two}`)
  process.exitCode = v.code
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
