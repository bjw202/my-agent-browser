// M12-8 b 시험 공용 가짜 도구. 진짜 앱·진짜 신호 없음. 이 파일은 시험이 아니다(node --test 'b-*.test.mjs' 에 안 걸린다).
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

// 가짜 앱 서버: <home>/mab.sock 에 올라 한 줄 JSON 요청에 한 줄 JSON 답을 낸다(진짜 앱과 같은 말투).
// 답에 "앱 실행을 가리는 값"(runId 등)을 여러 이름으로 모두 싣는다. 지금 진짜 앱 답에는 이런 값이 없다(고칠 작업자가 앱 시작 표지를 만들 때 이름을 맞춘다).
export function startFakeApp({ home, spaces = ['sp1'], runId = 'run-A', delayMs = 0 }) {
  const sock = path.join(home, 'mab.sock')
  const state = { delayMs, requests: [] }
  const mark = { runId, appRun: runId, bootId: runId, startedAt: runId, appStart: runId }
  const server = net.createServer((c) => {
    let buf = ''
    c.setEncoding('utf8')
    c.on('error', () => {})
    c.on('data', (d) => {
      buf += d
      const nl = buf.indexOf('\n')
      if (nl < 0) return
      let req = {}
      try { req = JSON.parse(buf.slice(0, nl)) } catch {}
      buf = ''
      state.requests.push(req)
      let data = {}
      if (req.op === 'space-list') data = { spaces: spaces.map((id) => ({ id })), ...mark }
      else if (req.op === 'tab-list') data = { tabs: [], ...mark }
      else if (req.op === 'space-create') data = { space: spaces[0], ...mark }
      const reply = { ok: true, data, ...mark }
      setTimeout(() => { if (!c.destroyed) c.end(JSON.stringify(reply) + '\n') }, state.delayMs)
    })
  })
  try { fs.unlinkSync(sock) } catch {}
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(sock, () => resolve({
      requests: state.requests,
      setDelay: (ms) => { state.delayMs = ms },
      close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.() }),
    }))
  })
}

// 위치 문자열로 프로세스가 살아 있는지(좀비는 죽은 것으로 본다)
import { execFileSync } from 'node:child_process'
export const isUp = (pid) => { try { const s = execFileSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); return s !== '' && !s.startsWith('Z') } catch { return false } }
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
