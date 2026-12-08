// 엔진(agent-browser 0.43.0) 부르기. Orca 의 helper-process·session-lifecycle 을 본떠 새로 썼다(코드는 옮기지 않음).
// 약속: 다리 주소(토큰 포함)는 명령 인자가 아니라 환경 변수 AGENT_BROWSER_CDP 로만 넘긴다. 인자는 다른 사용자도 ps 로 본다.
// 약속: 명령마다 주소를 넘긴다. 안 넘기면 다시 뜬 데몬이 크롬을 따로 띄울 수 있다(Orca agent-browser-bridge-execution.ts:171).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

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
export function buildInvocation({ session, endpoint, args, env }) {
  return { file: engineBinary(), args: ['--session', session, ...args, '--json'], env: { ...env, AGENT_BROWSER_CDP: endpoint } }
}

function exec(file, args, opts) {
  return new Promise((resolve) => {
    execFile(file, args, { maxBuffer: 64 * 1024 * 1024, timeout: 60_000, ...opts }, (err, stdout, stderr) => {
      let j = null
      try {
        j = JSON.parse(stdout)
      } catch {}
      if (j && typeof j === 'object') return resolve({ success: !!j.success, data: j.data ?? null, error: j.error ?? null, warning: j.warning })
      resolve({ success: false, data: null, error: (String(stderr || stdout).trim() || err?.message || '엔진이 답하지 않았습니다').slice(0, 2000) })
    })
  })
}

export class Engine {
  constructor({ home, socketDir, runId }) {
    fs.mkdirSync(socketDir, { recursive: true, mode: 0o700 })
    fs.chmodSync(socketDir, 0o700)
    fs.mkdirSync(home, { recursive: true, mode: 0o700 })
    const configPath = path.join(home, 'agent-browser-config.json')
    fs.writeFileSync(configPath, '{}\n', { mode: 0o600 })
    this.env = engineEnv({ socketDir, configPath })
    this.runId = runId
  }

  sessionOf(tabId) {
    return `mab-${this.runId}-${tabId}`
  }

  run(tabId, endpoint, args, { cwd } = {}) {
    const inv = buildInvocation({ session: this.sessionOf(tabId), endpoint, args, env: this.env })
    return exec(inv.file, inv.args, { env: inv.env, ...(cwd && fs.existsSync(cwd) ? { cwd } : {}) })
  }

  // 탭을 닫을 때 그 탭의 데몬도 닫는다. close 에도 주소를 넘겨 데몬이 크롬을 띄우지 않게 한다.
  close(tabId, endpoint) {
    const inv = buildInvocation({ session: this.sessionOf(tabId), endpoint: endpoint ?? '', args: ['close'], env: this.env })
    return exec(inv.file, inv.args, { env: inv.env, timeout: 10_000 })
  }

  // 앱 시작 때: 지난번 앱이 남긴 이 앱 몫 데몬(mab- 로 시작)을 모두 닫는다. 이 앱 소켓 폴더만 보므로 남의 세션은 건드리지 않는다.
  async sweep() {
    const list = await exec(engineBinary(), ['session', 'list', '--json'], { env: this.env, timeout: 10_000 })
    const names = Array.isArray(list.data?.sessions) ? list.data.sessions.filter((n) => typeof n === 'string' && n.startsWith('mab-')) : []
    const closed = []
    for (const name of names) {
      const r = await exec(engineBinary(), ['--session', name, 'close', '--json'], { env: this.env, timeout: 10_000 })
      if (r.success) closed.push(name)
    }
    return closed
  }
}
