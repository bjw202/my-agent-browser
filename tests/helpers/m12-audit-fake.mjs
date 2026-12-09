// M12 감사 b 시험 공용 가짜 도구(시험 아님). 진짜 앱·진짜 신호 없음.
// 가짜 앱 서버: <home>/mab.sock 에 올라 한 줄 JSON 요청에 한 줄 JSON 답을 낸다. run 요청은 따로 센다.
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

export function startApp({ home, spaces = ['sp1'], title = 'T' }) {
  const sock = path.join(home, 'mab.sock')
  const requests = []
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
      requests.push(req)
      let data = {}
      if (req.op === 'space-list') data = { spaces: spaces.map((id) => ({ id, name: id, tabs: [] })) }
      else if (req.op === 'tab-list') data = { tabs: [] }
      else if (req.op === 'run') data = { title }
      c.end(JSON.stringify({ ok: true, data }) + '\n')
    })
  })
  try { fs.unlinkSync(sock) } catch {}
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(sock, () => resolve({
      requests,
      runs: () => requests.filter((r) => r.op === 'run').length,
      close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.() }),
    }))
  })
}
export const isUp = (pid) => { try { const s = execFileSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); return s !== '' && !s.startsWith('Z') } catch { return false } }
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
