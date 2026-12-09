// 앱 안 소켓 서버: mab 가 유닉스 소켓으로 JSON 한 줄을 보내면 handler 결과를 JSON 한 줄로 돌려준다.
// 소켓 폴더는 0700, 소켓은 0600 이라 이 맥 사용자 말고는 붙지 못한다. 다리 주소는 이 길로 나가지 않는다.
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const MAX_REQUEST_BYTES = 4 * 1024 * 1024
export const INTERNAL_ERROR = '앱 안에서 예상 밖 오류가 나 요청을 처리하지 못했습니다. 잠시 뒤 다시 하세요'

export async function startServer(handler, { socketPath }) {
  const dir = path.dirname(socketPath)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.chmodSync(dir, 0o700)
  try {
    fs.unlinkSync(socketPath) // 지난번 앱이 남긴 소켓 파일
  } catch {}
  const server = net.createServer((sock) => {
    let buf = ''
    let done = false
    sock.setEncoding('utf8')
    sock.on('error', () => {})
    sock.on('data', async (chunk) => {
      if (done) return
      buf += chunk
      if (buf.length > MAX_REQUEST_BYTES) {
        done = true
        sock.end(JSON.stringify({ ok: false, code: 'usage', error: '요청이 너무 큽니다' }) + '\n')
        return
      }
      const nl = buf.indexOf('\n')
      if (nl < 0) return
      done = true
      let req
      try {
        req = JSON.parse(buf.slice(0, nl))
      } catch {
        sock.end(JSON.stringify({ ok: false, code: 'usage', error: '요청을 읽지 못했습니다(JSON 한 줄)' }) + '\n')
        return
      }
      let res
      try {
        res = await handler(req)
      } catch {
        // 예상 밖 예외의 글(탭·엔진 안쪽 사정, 다리 주소, 값이 섞일 수 있다)은 내보내지 않는다: 고정 문구만(M7-13 must 8)
        res = { ok: false, code: 'engine_error', error: INTERNAL_ERROR }
      }
      if (!sock.destroyed) sock.end(JSON.stringify(res) + '\n')
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(socketPath, () => {
      server.off('error', reject)
      resolve()
    })
  })
  fs.chmodSync(socketPath, 0o600)
  const mine = fs.statSync(socketPath).ino
  return {
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve())
        try {
          // 끄는 중에 새 앱이 같은 자리에 소켓을 만들었으면 그것은 지우지 않는다(다시 띄울 때 새 소켓이 사라지던 일)
          if (fs.statSync(socketPath).ino === mine) fs.unlinkSync(socketPath)
        } catch {}
      })
  }
}
