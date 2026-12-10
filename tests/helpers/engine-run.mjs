// 시험 도우미(감사7): 앱은 시작할 때마다 바탕 폴더(MAB_ENGINE_SOCKET_DIR) 아래 새 실행 폴더(r-…)를 만들어 데몬을 거기 둔다.
// 앱이 떠 있는 동안 기록(<MAB_HOME>/engine-run-dir)으로 그 폴더를 잡아 두고(capture), 그 폴더로만 남은 데몬을 세거나(sessions·pidFiles) 치운다(sweep).
// - 세기: 한 번도 못 잡았으면 던진다("셈 못 함" — 0 으로 통과하지 않는다). 잡았던 폴더가 지금 없으면 앱이 데몬 흔적이 없음을 확인하고 지운 것이므로 0.
// - 치우기: 못 잡았거나 폴더가 없으면 할 일 없음(안전망이라 던지지 않는다).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { Engine, engineBinary, engineEnv } from '../../src/main/engine.mjs'
import { readEngineRunDir } from '../../src/main/paths.mjs'

export function engineRun({ home, sockDir }) {
  const env = { MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sockDir }
  let dir = null
  const capture = () => {
    try { dir = readEngineRunDir(env) } catch { /* 앱이 아직 없거나 기록이 안 맞음: 이전에 잡은 값을 둔다 */ }
    return dir
  }
  const needDir = () => {
    capture()
    if (!dir) throw new Error('엔진 실행 폴더를 잡지 못해 남은 데몬을 셀 수 없다(앱이 떠 있을 때 capture 필요)')
    return dir
  }
  return {
    capture,
    get dir() { return dir },
    // 남은 .pid 파일 수
    pidFiles() {
      const d = needDir()
      return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.pid')).length : 0
    },
    // 남은 데몬 세션 수(session list)
    sessions() {
      const d = needDir()
      if (!fs.existsSync(d)) return 0
      const e = Object.fromEntries(Object.entries(engineEnv({ socketDir: d })).filter(([, v]) => v !== undefined))
      const out = execFileSync(engineBinary(), ['session', 'list', '--json'], { env: e, encoding: 'utf8', timeout: 10_000 })
      return (JSON.parse(out).data?.sessions ?? []).length
    },
    // 실행 폴더의 데몬을 엔진으로 닫는다(정리용)
    async sweep(runId = 'er') {
      capture()
      if (!dir || !fs.existsSync(dir)) return []
      return new Engine({ home, socketDir: dir, runId }).sweep().catch(() => [])
    },
  }
}
