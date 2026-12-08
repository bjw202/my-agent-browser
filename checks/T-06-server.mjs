// T-06 시험 서버(S10 느린 쪽): 127.0.0.1 한 포트에만 연다. 가짜 사이트이며 계정·비밀번호는 없다.
// 쪽: /fast(빠른 앞 쪽, 제목 FAST, 단추 #b), /slow-head(머리 응답이 delayMs 늦음 — 새 문서가 아직 안 섬), /slow-body(머리·앞 조각은 곧, 나머지 본문이 delayMs 늦음 — 새 문서가 이미 섬)
// s.hits: 요청 기록({ path, t }), s.close()
import http from 'node:http'

const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`

export async function startT06Server({ delayMs = 3000 } = {}) {
  const hits = []
  const sockets = new Set()
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname
    hits.push({ path: p, t: Date.now() })
    res.on('error', () => {})
    if (p === '/fast') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      return res.end(page('FAST', '<h1>앞 쪽</h1><button id="b" onclick="document.title=\'FAST-clicked\'">누르기</button>'))
    }
    if (p === '/slow-head') {
      const t = setTimeout(() => {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(page('SLOWHEAD', '<h1>머리 늦은 쪽</h1>'))
      }, delayMs)
      res.on('close', () => clearTimeout(t))
      return
    }
    if (p === '/slow-body') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.write('<!doctype html><html><head><meta charset="utf-8"><title>SLOWBODY</title></head><body><h1>본문 늦은 쪽</h1><button id="b" onclick="document.title=\'SLOWBODY-clicked\'">누르기</button>' + '<!-- ' + 'x'.repeat(2048) + ' -->')
      const t = setTimeout(() => res.end('<p>끝</p></body></html>'), delayMs)
      res.on('close', () => clearTimeout(t))
      return
    }
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('없음')
  })
  server.on('connection', (s) => {
    sockets.add(s)
    s.on('close', () => sockets.delete(s))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = `http://127.0.0.1:${server.address().port}`
  return {
    origin,
    fast: origin + '/fast',
    slowHead: origin + '/slow-head',
    slowBody: origin + '/slow-body',
    hits,
    close: () => {
      for (const s of sockets) s.destroy()
      server.close()
    },
  }
}
