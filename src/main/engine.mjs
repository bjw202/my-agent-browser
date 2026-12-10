// 엔진(agent-browser 0.43.0) 부르기. Orca 의 helper-process·session-lifecycle 을 본떠 새로 썼다(코드는 옮기지 않음).
// 약속: 다리 주소(토큰 포함)는 명령 인자가 아니라 환경 변수 AGENT_BROWSER_CDP 로만 넘긴다. 인자는 다른 사용자도 ps 로 본다.
// 약속: 명령마다 주소를 넘긴다. 안 넘기면 다시 뜬 데몬이 크롬을 따로 띄울 수 있다(Orca agent-browser-bridge-execution.ts:171).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { assertEngineDirSafe } from './paths.mjs'

const require = createRequire(import.meta.url)

export function engineBinary() {
  const pkg = require.resolve('@agent-browser/cli-darwin-arm64/package.json')
  return path.join(path.dirname(pkg), 'bin', 'agent-browser')
}

// 데몬 환경: 사용자의 AGENT_BROWSER_* 설정(창 띄우기, 확장, 자동 연결 등)은 빼고 이 앱 몫만 넣는다(Orca 와 같은 셋).
export function engineEnv({ base = process.env, socketDir, configPath }) {
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => !k.toUpperCase().startsWith('AGENT_BROWSER_')))
  env.AGENT_BROWSER_SOCKET_DIR = socketDir // 이 앱 데몬만 모으는 폴더(정리할 때 남의 세션을 건드리지 않게)
  env.AGENT_BROWSER_CONFIG = configPath // 빈 설정 파일: 사용자의 ~/.agent-browser/config.json 을 읽지 않게
  env.AGENT_BROWSER_IDLE_TIMEOUT_MS = '600000' // 앱이 죽어도 데몬은 10분 놀면 스스로 끝난다
  env.AGENT_BROWSER_NO_AUTO_DIALOG = '1' // 대화 상자를 저절로 닫지 않는다(알림 글이 사라지지 않게)
  env.AGENT_BROWSER_NO_VERSION_CHECK = '1' // 크롬 판 확인(인터넷 조회) 끄기: 이 앱은 Electron 의 크로미엄을 쓴다
  return env
}

// 실행할 모양만 만든다(시험이 인자에 주소가 없는지 본다).
// 주소가 없으면(닫기 등) AGENT_BROWSER_CDP 를 아예 넣지 않는다. 빈 값·'null' 을 넘기면 엔진이 그 이름으로 데몬을 새로 띄운다(M0-2 확인).
export function buildInvocation({ session, endpoint, args, env }) {
  const e = { ...env }
  if (endpoint) e.AGENT_BROWSER_CDP = endpoint
  else delete e.AGENT_BROWSER_CDP
  return { file: engineBinary(), args: ['--session', session, ...args, '--json'], env: e }
}

function exec(file, args, opts) {
  return new Promise((resolve) => {
    const o = { maxBuffer: 64 * 1024 * 1024, timeout: 60_000, ...opts }
    execFile(file, args, o, (err, stdout, stderr) => {
      // 시간 초과로 끊긴 것은 따로 알린다(앱이 "지금 어느 문서인지" 안내를 붙인다)
      if (err?.killed) return resolve({ success: false, data: null, error: `${o.timeout / 1000}초 안에 끝나지 않았습니다`, timedOut: o.timeout })
      let j = null
      try {
        j = JSON.parse(stdout)
      } catch {}
      if (j && typeof j === 'object') return resolve({ success: !!j.success, data: j.data ?? null, error: j.error ?? null, warning: j.warning })
      resolve({ success: false, data: null, error: (String(stderr || stdout).trim() || err?.message || '엔진이 답하지 않았습니다').slice(0, 2000) })
    })
  })
}

// 명령 하나의 시간 상한: 기본 30초, 명령에 --timeout <ms> 가 있으면 그보다 5초 길게(최대 5분).
export function commandTimeout(args) {
  const i = args.indexOf('--timeout')
  const asked = i >= 0 ? Math.ceil(Number(args[i + 1])) : NaN
  return Number.isFinite(asked) && asked > 0 ? Math.min(asked + 5_000, 300_000) : 30_000
}

export const STREAM_OPEN_ERROR = '화면 송출을 끄지 못했고 엔진도 닫지 못했습니다. 명령 결과를 믿을 수 없어 돌려주지 않습니다. 잠시 뒤 다시 하세요'
export const STREAM_NOTE = '화면 송출을 끄지 못해 엔진을 닫았습니다(다음 명령에서 엔진이 다시 뜹니다)'
// 원래 명령의 성공·실패는 그대로 두고 한 줄만 붙인다: 성공이면 data.streamNote(객체가 아니면 건드리지 않음), 실패면 error 끝줄.
export function attachNote(r, note) {
  r.warning = r.warning ? `${r.warning}\n${note}` : note
  if (r.success) { if (r.data && typeof r.data === 'object' && !Array.isArray(r.data)) r.data.streamNote = note }
  else r.error = r.error ? `${r.error}\n${note}` : note
}

export class Engine {
  constructor({ home, socketDir, runId }) {
    assertEngineDirSafe(socketDir) // 링크·남의 폴더·0700 아님이면 engine_dir_unsafe (판정은 paths.mjs 한 자리, 링크 대상 chmod 없음)
    fs.mkdirSync(home, { recursive: true, mode: 0o700 })
    const configPath = path.join(home, 'agent-browser-config.json')
    fs.writeFileSync(configPath, '{}\n', { mode: 0o600 })
    this.env = engineEnv({ socketDir, configPath })
    this.socketDir = socketDir
    this.runId = runId
  }

  sessionOf(tabId) {
    return `mab-${this.runId}-${tabId}`
  }

  async run(tabId, endpoint, args, { cwd, timeoutMs } = {}) {
    // 다리 없는 탭에 엔진을 부르면 그 탭 이름의 데몬만 생기고 아무 일도 못 한다. 부르지 않는다.
    if (!endpoint) return { success: false, data: null, error: `탭 ${tabId} 의 다리가 아직 없습니다` }
    const session = this.sessionOf(tabId)
    const inv = buildInvocation({ session, endpoint, args, env: this.env })
    const r = await exec(inv.file, inv.args, { env: inv.env, timeout: timeoutMs ?? commandTimeout(args), ...(cwd && fs.existsSync(cwd) ? { cwd } : {}) })
    const off = await this.closeStream(session, endpoint)
    if (off === false) {
      // 송출을 끄지 못했으면 열린 채 두지 않는다: 그 데몬을 닫고, 원래 명령 결과는 그대로 두되 답에 한 줄을 붙인다(M7-11)
      const closed = await this.close(tabId, endpoint).catch(() => null)
      // 닫기도 실패·시간 초과면 송출이 열린 채일 수 있다: 원래 명령을 성공으로 넘기지 않고 "닫았음" 안내도 내지 않는다(M7-13 must 9)
      if (!closed?.success) return { success: false, data: null, error: STREAM_OPEN_ERROR }
      attachNote(r, STREAM_NOTE)
    }
    return r
  }

  // 엔진 데몬은 뜰 때마다 토큰 없는 화면 송출 웹소켓(127.0.0.1)을 연다. 다리의 토큰 검사를 돌아가는 길이라 바로 끈다(M0-4 리뷰).
  // 처음부터 막는 길은 없다(엔진 0.43.0 --help: "Streaming is always enabled", AGENT_BROWSER_STREAM_PORT 는 포트 고르기뿐,
  // 끄는 환경 변수·설정·옵션 없음 — 찾아본 곳: --help 전문, 엔진 바이너리 문자열). 그래서 데몬이 뜬 명령이 끝나자마자 바로 끈다.
  // 데몬이 놀다 끝나 다시 뜨면 또 열리므로, 표지 파일(<세션>.stream)이 보일 때마다 끈다.
  async closeStream(session, endpoint) {
    if (!fs.existsSync(path.join(this.socketDir, `${session}.stream`))) return true
    const inv = buildInvocation({ session, endpoint, args: ['stream', 'disable'], env: this.env })
    const r = await exec(inv.file, inv.args, { env: inv.env, timeout: 10_000 })
    return !!r.success // 실패·시간 초과면 false(호출한 쪽이 데몬을 닫는다)
  }

  // 탭을 닫을 때 그 탭의 데몬도 닫는다. 주소가 있으면 넘겨 데몬이 크롬을 띄우지 않게 하고, 없으면 빼고 닫는다(없는 세션 close 는 데몬을 만들지 않음).
  close(tabId, endpoint) {
    const inv = buildInvocation({ session: this.sessionOf(tabId), endpoint, args: ['close'], env: this.env })
    return exec(inv.file, inv.args, { env: inv.env, timeout: 10_000 })
  }

  // 멈춘 이동 뒤(M8-1): 엔진이 끝나지 않을 "적재 끝" 신호를 기다리며 그 탭 데몬을 붙들고 있으면 `close` 도 줄을 선다(10초). 그 탭 데몬 프로세스만 끝낸다.
  // 이 앱 소켓 폴더의 <세션>.pid 만 읽고, 그 프로세스가 이 엔진 실행 파일이고 환경의 세션·소켓 폴더가 이 탭 것일 때만 끝낸다. 남은 소켓·표지 파일도 치운다(다음 명령이 데몬을 새로 띄운다).
  // 글 맨 앞에 프로세스 시작 시각(lstart)이 붙는다: 신호 직전 다시 확인 때 같은 번호의 다른 프로세스를 가려내는 데 쓴다.
  commandOf(pid) {
    return new Promise((res) => execFile('ps', ['eww', '-p', String(pid), '-o', 'lstart=,command='], { timeout: 3000 }, (_e, out) => res(String(out ?? ''))))
  }

  async killDaemon(tabId) {
    const session = this.sessionOf(tabId)
    let killed = false
    try {
      const pid = Number(fs.readFileSync(path.join(this.socketDir, `${session}.pid`), 'utf8').trim())
      if (Number.isInteger(pid) && pid > 1) {
        const cmd = await this.commandOf(pid)
        // pid 가 다시 쓰였을 수 있다: 엔진 실행 파일 경로와 이 탭 세션 이름이 둘 다 명령줄에 있을 때만 끝낸다(주인 컴퓨터의 다른 프로세스 보호, M8-1-fix)
        // 데몬의 명령줄에는 세션 이름이 없고 환경(ps eww)에 있다: AGENT_BROWSER_SESSION 이 이 탭 세션이고 소켓 폴더가 이 앱 것인 것까지 본다
        const tokens = cmd.split(/\s+/)
        if (cmd.includes(engineBinary()) && tokens.includes(`AGENT_BROWSER_SESSION=${session}`) && tokens.includes(`AGENT_BROWSER_SOCKET_DIR=${this.socketDir}`)) {
          // 신호 바로 앞에서 한 번 더 본다(시작 시각 포함 글이 글자 그대로 같을 때만). 이 뒤 신호까지의 짧은 틈은 알려진 한계(README, docs/NEXT.md).
          if ((await this.commandOf(pid)) === cmd) {
            process.kill(pid, 'SIGKILL')
            killed = true
          }
        }
      }
    } catch {}
    for (const ext of ['pid', 'sock', 'stream', 'target', 'version', 'config']) fs.rmSync(path.join(this.socketDir, `${session}.${ext}`), { force: true })
    return killed
  }

  // 앱 시작·끝 때: 이 앱 소켓 폴더의 데몬을 이름과 상관없이 모두 닫는다. 이 폴더는 이 앱만 쓰므로 남의 세션은 건드리지 않는다.
  async sweep() {
    const list = await exec(engineBinary(), ['session', 'list', '--json'], { env: this.env, timeout: 10_000 })
    const names = Array.isArray(list.data?.sessions) ? list.data.sessions.filter((n) => typeof n === 'string') : []
    const closed = []
    for (const name of names) {
      const r = await exec(engineBinary(), ['--session', name, 'close', '--json'], { env: this.env, timeout: 10_000 })
      if (r.success) closed.push(name)
    }
    this.sweepTargets()
    return closed
  }

  // 데몬이 죽으면서 남긴 `.target` 잔재를 치운다. 이 앱 엔진 소켓 폴더 안(바로 아래 파일)만 보고 다른 폴더·다른 파일은 건드리지 않는다.
  sweepTargets() {
    try {
      for (const name of fs.readdirSync(this.socketDir)) {
        if (!name.endsWith('.target')) continue
        const f = path.join(this.socketDir, name)
        try {
          if (fs.lstatSync(f).isFile()) fs.rmSync(f, { force: true })
        } catch {}
      }
    } catch {}
  }
}
