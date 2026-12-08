// 사내 흉내 사이트(M4-1): 로그인 출처와 업무 출처, 두 포트(=두 출처)를 127.0.0.1 에만 연다.
// 실행: node scripts/intranet-sim/server.mjs [--login-port N] [--app-port M] [--session-sec S]
// 시작하면 표준 출력 첫 줄에 {"login":"http://127.0.0.1:N","app":"http://127.0.0.1:M"}
// 비밀번호는 로그·출력에 찍지 않는다(이 서버는 시작 줄 말고는 아무것도 출력하지 않는다).
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const HOST = '127.0.0.1'
const COOKIE = 'intranet_sid'
const accounts = JSON.parse(
  fs.readFileSync(new URL('./accounts.json', import.meta.url), 'utf8'),
).accounts

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const page = (title, body) =>
  `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title></head><body>${body}</body></html>`
const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers })
  res.end(body)
}
const redirect = (res, to, headers = {}) => { res.writeHead(302, { location: to, 'cache-control': 'no-store', ...headers }); res.end() }
const readForm = (req) => new Promise((resolve) => {
  let b = ''
  req.on('data', (c) => { b += c; if (b.length > 1e5) req.destroy() })
  req.on('end', () => resolve(new URLSearchParams(b)))
  req.on('error', () => resolve(new URLSearchParams()))
})
const cookieOf = (req, name) => {
  for (const p of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = p.trim().split('=')
    if (k === name) return v.join('=')
  }
  return null
}
const listen = (server, port) => new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(port, HOST, () => resolve(server.address().port))
})

export async function startSim({ loginPort = 0, appPort = 0, sessionSec = 1800 } = {}) {
  const sessions = new Map() // sid -> 마지막 요청 시각(ms)
  const tickets = new Map() // 한 번 쓰는 표 -> true
  let loginOrigin = ''
  let appOrigin = ''

  // 세션 확인: 마지막 요청 뒤 sessionSec 초가 지났으면 잊는다. 살아 있으면 시각을 갱신한다.
  const touch = (req) => {
    const sid = cookieOf(req, COOKIE)
    if (!sid || !sessions.has(sid)) return false
    if (Date.now() - sessions.get(sid) > sessionSec * 1000) { sessions.delete(sid); return false }
    sessions.set(sid, Date.now())
    return true
  }

  // ── 뒤 마일스톤이 더할 자리 ──
  // (M6) 풀림 꼴 넷: expireMode 별로 "세션 없음" 응답을 바꾼다(전체 302, 프레임 안만 로그인 칸 등).
  const onExpired = (req, res) => redirect(res, `${loginOrigin}/login?next=${encodeURIComponent(appOrigin + req.url)}`)
  // (M8) frameset·다른 출처 iframe 쪽: routeExtraPages 에 경로를 더한다.
  const routeExtraPages = (_req, _res, _path) => false
  // (M6~) 느린 쪽: 응답을 늦추는 경로를 routeExtraPages 에 더한다.

  const appServer = http.createServer((req, res) => {
    const url = new URL(req.url, appOrigin)
    const path = url.pathname
    if (path === '/sso') {
      const t = url.searchParams.get('ticket')
      if (!t || !tickets.delete(t)) return send(res, 400, page('오류', '<p>표가 없거나 이미 썼습니다</p>'))
      const sid = crypto.randomBytes(24).toString('hex')
      sessions.set(sid, Date.now())
      let next = url.searchParams.get('next') || '/'
      if (!next.startsWith('/') || next.startsWith('//')) next = '/'
      // 만료 없는 쿠키: Expires·Max-Age 를 일부러 쓰지 않는다
      return redirect(res, next, { 'set-cookie': `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax` })
    }
    if (!touch(req)) return onExpired(req, res)
    if (routeExtraPages(req, res, path)) return
    if (path === '/') return send(res, 200, page('업무 첫 화면', '<h1>업무 첫 화면</h1><p><a href="/list">목록</a></p>'))
    if (path === '/list') {
      const rows = Array.from({ length: 10 }, (_, i) => `<tr><td>${i + 1}</td><td><a href="/item/${i + 1}">항목 ${i + 1}</a></td></tr>`).join('')
      return send(res, 200, page('목록', `<h1>목록</h1><table><tr><th>번호</th><th>제목</th></tr>${rows}</table>`))
    }
    const m = path.match(/^\/item\/(\d+)$/)
    if (m) return send(res, 200, page(`항목 ${m[1]}`, `<h1>항목 ${m[1]} 상세</h1><p>시험용 내용 ${m[1]}</p><p><a href="/list">목록으로</a></p>`))
    send(res, 404, page('없음', '<p>없는 쪽</p>'))
  })

  const loginServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, loginOrigin)
    if (url.pathname !== '/login') return send(res, 404, page('없음', '<p>없는 쪽</p>'))
    const next = url.searchParams.get('next') || `${appOrigin}/`
    const form = (msg) => send(res, msg ? 401 : 200, page('로그인', `<h1>로그인</h1>${msg ? `<p>${esc(msg)}</p>` : ''}
<form method="post" action="/login?next=${encodeURIComponent(next)}">
<label>아이디 <input name="username" type="text"></label>
<label>비밀번호 <input type="password" name="password"></label>
<button type="submit">로그인</button></form>`))
    if (req.method !== 'POST') return form('')
    const f = await readForm(req)
    const ok = accounts.some((a) => a.username === f.get('username') && a.password === f.get('password'))
    if (!ok) return form('아이디 또는 비밀번호가 틀렸습니다')
    const ticket = crypto.randomBytes(24).toString('hex')
    tickets.set(ticket, true)
    let back = '/'
    try { const n = new URL(next); if (n.origin === appOrigin) back = n.pathname + n.search } catch {}
    redirect(res, `${appOrigin}/sso?ticket=${ticket}&next=${encodeURIComponent(back)}`)
  })

  const lp = await listen(loginServer, loginPort)
  const ap = await listen(appServer, appPort).catch((e) => { loginServer.close(); throw e })
  loginOrigin = `http://${HOST}:${lp}`
  appOrigin = `http://${HOST}:${ap}`
  const close = () => new Promise((resolve) => {
    let n = 2
    const done = () => { if (--n === 0) resolve() }
    for (const s of [loginServer, appServer]) { s.close(done); s.closeAllConnections?.() }
  })
  return { login: loginOrigin, app: appOrigin, close }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2)
  const opt = (name, def) => { const i = a.indexOf(name); return i >= 0 ? Number(a[i + 1]) : def }
  const sim = await startSim({ loginPort: opt('--login-port', 0), appPort: opt('--app-port', 0), sessionSec: opt('--session-sec', 1800) })
  process.stdout.write(JSON.stringify({ login: sim.login, app: sim.app }) + '\n')
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => sim.close().then(() => process.exit(0)))
}
