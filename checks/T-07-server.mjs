// T-07 시험 서버(S11 칸 안 읽기·누르기): 한 포트에 열고 127.0.0.1 과 localhost 두 이름으로 부른다(이름이 다르면 다른 출처). 가짜 사이트이며 계정·비밀번호는 없다.
// 쪽: /cell?name=X(제목 글 #t, 단추 #b — 누르면 #t 가 "CLICKED X"), /same(같은 출처 frameset 2칸), /xo(frameset: 같은 출처 칸 SAME + localhost 칸 CROSS),
//     /xi(iframe 하나가 localhost 쪽 칸 + 바깥 단추 #outer), /many?n=N&x=0|1(iframe N개, x=1 이면 모두 localhost 쪽)
// s.inner(localhost 주소 앞부분), s.outer(127.0.0.1 주소 앞부분), s.close()
import http from 'node:http'

const cell = (name) => `<!doctype html><html><head><meta charset="utf-8"><title>CELL ${name}</title></head><body><h1 id="t">CELL ${name}</h1><button id="b" onclick="document.getElementById('t').textContent='CLICKED ${name}'">누르기 ${name}</button></body></html>`

export async function startT07Server() {
  const sockets = new Set()
  let port = 0
  const inner = () => `http://localhost:${port}`
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1')
    const p = u.pathname
    res.on('error', () => {})
    const html = (body) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(body) }
    if (p === '/cell') return html(cell((u.searchParams.get('name') ?? 'X').replace(/[^A-Za-z0-9_-]/g, '')))
    if (p === '/same') return html('<!doctype html><html><head><title>SAME</title></head><frameset rows="50%,50%"><frame name="top1" src="/cell?name=S1"><frame name="bottom1" src="/cell?name=S2"></frameset></html>')
    if (p === '/xo') return html(`<!doctype html><html><head><title>XO</title></head><frameset cols="50%,50%"><frame name="same" src="/cell?name=SAME"><frame name="cross" src="${inner()}/cell?name=CROSS"></frameset></html>`)
    if (p === '/cellpw') return html('<!doctype html><html><head><meta charset="utf-8"><title>PW</title></head><body><h1 id="t">CELL PW</h1><input type="password" id="pw" value=""></body></html>')
    if (p === '/xpw') return html(`<!doctype html><html><head><title>XPW</title></head><frameset cols="50%,50%"><frame name="same" src="/cell?name=SAME"><frame name="cross" src="${inner()}/cellpw"></frameset></html>`)
    if (p === '/xi') return html(`<!doctype html><html><head><meta charset="utf-8"><title>XI</title></head><body><h1>바깥 쪽</h1><button id="outer">바깥 단추</button><iframe id="xf" name="xf" width="300" height="100" src="${inner()}/cell?name=CROSS"></iframe></body></html>`)
    if (p === '/many') {
      const n = Math.min(100, Math.max(1, Number(u.searchParams.get('n')) || 4))
      const cross = u.searchParams.get('x') === '1'
      const base = cross ? inner() : ''
      let s = '<!doctype html><html><head><meta charset="utf-8"><title>MANY</title></head><body><h1>MANY</h1>'
      for (let i = 0; i < n; i++) s += `<iframe id="f${i}" name="f${i}" width="200" height="60" src="${base}/cell?name=F${i}"></iframe>`
      return html(s + '</body></html>')
    }
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('없음')
  })
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)) })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
  return {
    port,
    outer: `http://127.0.0.1:${port}`,
    inner: inner(),
    close: () => { for (const s of sockets) s.destroy(); server.close() },
  }
}
