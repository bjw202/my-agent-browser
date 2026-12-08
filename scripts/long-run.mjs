// S9 긴 시험(M6-5): 세션이 S 초마다 끝나는 사내 흉내 사이트에서 에이전트가 몇 분짜리 일을 한다.
// 사용: 앱을 시험 모드(MAB_TEST_MODE=1, MAB_QUIET=1, 임시 MAB_HOME·MAB_ENGINE_SOCKET_DIR)로 띄운 채
//   node scripts/long-run.mjs [--session-sec 60] [--minutes 10]
// 마지막 줄: "끝 1/1, 풀림 알아챔 N/N, 헛걸음 0, AI 로그인 시도 0"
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
// 풀림 꼴 넷이 모두 한 번 이상 나왔는지(짧은 판은 안 나올 수 있다)
export function missingModes(byMode) {
  return MODES.filter((m) => !(byMode?.[m] > 0))
}
export function modesLine(byMode) {
  return `풀림 꼴별: ${MODES.map((m) => `${m} ${byMode[m] ?? 0}`).join(', ')}`
}

// ── 직접 실행 ──
async function main() {
  const { startSim } = await import('./intranet-sim/server.mjs')
  const { login, done } = await import('./helper.mjs')
  const { send } = await import('../src/cli/mab.mjs')
  const { engineBinary } = await import('../src/main/engine.mjs')
  const { engineSocketDir } = await import('../src/main/paths.mjs')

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

  const sim = await startSim({ sessionSec: 24 * 3600 })
  const events = []
  const urlsBefore = [] // wait-human 이 돌려준 풀리기 전 주소(기록에만)
  const dialogNotes = []
  let tab = null
  let loggedInAt = null // 지금 세션이 태어난 시각(사람 몫이 "다 했음"을 누른 때)
  let stop = false
  let frameWorkarounds = 0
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
      try {
        await login(tab, { username, password })
      } catch (e) {
        // 도우미의 채우기는 탭의 맨 위 프레임만 본다(앱 한계, 보고에 적음): frame 꼴처럼 로그인 칸이 프레임 안에만 있으면
        // 사람이 로그인 쪽을 창 전체로 여는 것으로 대신한다(도우미 표지 요청이라 사람 차례를 지나감)
        if (!/칸을 찾지 못/.test(e.message)) {
          console.log(`  (도우미 로그인 재시도: ${String(e.message).slice(0, 120)})`)
          await sleep(500)
          continue
        }
        frameWorkarounds++
        const back = encodeURIComponent(`${sim.app}/frames`)
        await send({ op: 'run', tab, args: ['open', `${sim.login}/login?next=${back}`], helper: true })
        try {
          await login(tab, { username, password })
        } catch {
          await sleep(500)
          continue
        }
      }
      for (let i = 0; i < 60 && !stop; i++) {
        const r = await done(tab).catch(() => ({ released: false }))
        if (r.released) {
          events.push({ t: 'done' })
          loggedInAt = Date.now()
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
  const FRAME_READ = "JSON.stringify(document.querySelector('frame[name=body]').contentDocument.body.innerText)"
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
      const g = await cmd(read)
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

  // 세션 끝내기: 정한 초가 지났고 걸음 사이일 때만. frame 꼴은 /frames 걸음 앞에서만(그 쪽만 본문 프레임만 로그인 칸이 된다).
  const maybeExpire = (nextIsFrames) => {
    if (loggedInAt == null || Date.now() - loggedInAt < sessionSec * 1000) return
    const mode = expireModeNext()
    if (mode === 'frame' && !nextIsFrames) return
    sim.setExpireMode(mode)
    sim.expireAll()
    modeIx++
    loggedInAt = null
    events.push({ t: 'expire', mode })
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
      maybeExpire(false)
      const list = await step(`${sim.app}/list`, ['get', 'text', 'body'])
      if (!list.includes('항목 10')) throw new Error('목록이 아님')
      for (let n = 1; n <= 10; n++) {
        maybeExpire(false)
        const t = await step(`${sim.app}/item/${n}`, ['get', 'text', 'body'])
        const m = t.match(/시험용 내용 (\d+)/)
        collected.push(m ? m[0] : `틀림:${t.slice(0, 20)}`)
        expected.push(`시험용 내용 ${n}`)
      }
      maybeExpire(true)
      const f = await step(`${sim.app}/frames`, ['eval', FRAME_READ])
      collected.push(/본문 프레임 내용/.test(f) ? '본문 프레임 내용' : `틀림:${f.slice(0, 20)}`)
      expected.push('본문 프레임 내용')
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
  const left = await new Promise((resolve) => {
    execFile(engineBinary(), ['session', 'list', '--json'], { env: { ...process.env, AGENT_BROWSER_SOCKET_DIR: engineSocketDir() } }, (_e, out) => {
      try {
        resolve((JSON.parse(out).data.sessions ?? []).filter((s) => tab && s.endsWith(`-${tab}`)))
      } catch {
        resolve([])
      }
    })
  })
  const c = countRun(events)
  console.log(`바퀴 ${laps}, 모은 글 ${collected.length}개, 대화 상자 에이전트가 닫음 ${dialogsByAgent}번·사람 몫이 닫음 ${dialogNotes.length}번, 풀리기 전 주소 기록 ${urlsBefore.length}개, 프레임 꼴 로그인 우회 ${frameWorkarounds}번`)
  console.log(`남은 데몬 ${left.length}${left.length ? ` (${left.join(', ')})` : ''}`)
  console.log(modesLine(c.byMode))
  const st = countRun(events, { strict: true })
  console.log(`엄격한 셈(영수증 dialog 만 온 open 도 첫 엔진 명령으로 침): 풀림 알아챔 ${st.noticed}/${st.expired}, 헛걸음 ${st.wasted}`)
  const missing = missingModes(c.byMode)
  if (missing.length) console.log(`알림: 풀림 꼴 ${missing.join(', ')} 이(가) 한 번도 안 나왔습니다 — 판이 짧아 넷이 다 안 나온 것이면 종료 코드 1 입니다`)
  console.log(finalLine({ finished, ...c }))
  process.exitCode = finished && missing.length === 0 && c.noticed === c.expired && c.wasted === 0 && c.secret === 0 && left.length === 0 ? 0 : 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
