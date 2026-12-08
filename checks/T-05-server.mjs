// T-05 시험 서버(S9 풀림 꼴): 127.0.0.1 두 포트(업무 출처·로그인 출처)에만 연다. 가짜 사이트이며 실제 계정·비밀번호는 없다.
// 쓰는 법: const s = await startT05Server({ delayMs }) → s.app, s.login(주소), s.expire(mode), s.revive(), s.close()
// mode: 'redirect'(302 로그인 출처로) | 'login200'(같은 주소 200 로그인 칸) | 'status401'(맨 401) | 'basic'(401 + WWW-Authenticate: Basic)
// 쪽: /app/home(업무 첫 화면), /app/work, /app/frames(왼쪽·오른쪽 frameset), /app/iframe, /app/content, /app/hidden(숨은 칸 둘), /app/hidden-frame(0×0 iframe 안 로그인), /api/ping
// s.hits: 서버가 내준 응답 기록({ where: 'app'|'login', path, status, login: 로그인 칸을 내줬나 }). 앱에 묻지 않고 "로그인 쪽에 닿았나"를 본다. s.hits.length = 0 으로 비움.
// 살아 있을 때는 모든 /app/* 이 업무 쪽, 풀리면 mode 대로. /app/hidden·/app/hidden-frame 은 늘 업무 쪽(오알림 확인용).
import http from 'node:http'

const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`
const LOGIN_FORM = `<h1>로그인</h1><form method="post" action="/login"><label>아이디 <input name="username"></label><label>비밀번호 <input type="password" name="password"></label><button type="submit">로그인</button></form>`
// shadow 꼴: 열린 shadow root 안에 칸을 그린다(probe 가 shadow 안까지 도는지 보려고)
const LOGIN_SHADOW = `<h1>로그인</h1><div id="host"></div><script>document.getElementById('host').attachShadow({mode:'open'}).innerHTML = ${JSON.stringify(LOGIN_FORM)}</script>`

export async function startT05Server({ delayMs = 0 } = {}) {
  let alive = true
  let appPort = 0
  let mode = 'redirect'
  let loginOrigin = ''
  const hits = []
  const send = (res, status, html, headers = {}) => {
    hits.push({ where: res.req.socket.localPort === appPort ? 'app' : 'login', path: new URL(res.req.url, 'http://x').pathname, status, login: /type=\\?"password/.test(html) && !res.req.url.startsWith('/app/hidden') })
    setTimeout(() => {
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers })
      res.end(html)
    }, delayMs)
  }
  const expired = (req, res, url) => {
    if (mode === 'redirect') return send(res, 302, '', { location: `${loginOrigin}/login?next=${encodeURIComponent(url.pathname + url.search)}` })
    if (mode === 'login200') return send(res, 200, page('로그인', LOGIN_FORM))
    if (mode === 'status401') return send(res, 401, page('401', '<h1>401 권한 없음</h1>'))
    return send(res, 401, page('401', '<h1>인증 필요</h1>'), { 'www-authenticate': 'Basic realm="t05"' })
  }
  const appServer = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const p = url.pathname
    if (p === '/api/ping') {
      hits.push({ where: 'app', path: p, status: alive ? 200 : 401, login: false })
      return setTimeout(() => {
        res.writeHead(alive ? 200 : 401, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        res.end(JSON.stringify({ ok: alive }))
      }, delayMs)
    }
    if (p === '/app/hidden') {
      return send(res, 200, page('업무 숨은 칸', `<h1>업무 숨은 칸</h1><p>숨은 비밀번호 칸이 있는 업무 쪽</p>
        <input type="password" name="h1" style="display:none">
        <input type="password" name="h2" style="width:0;height:0;border:0;padding:0;margin:0">`))
    }
    if (p === '/app/hidden-frame') {
      return send(res, 200, page('업무 숨은 프레임', `<h1>업무 숨은 프레임</h1><iframe src="${loginOrigin}/login?keepalive=1" style="width:0;height:0;border:0"></iframe>`))
    }
    if (!p.startsWith('/app/')) return send(res, 404, page('404', '없음'))
    if (!alive) return expired(req, res, url)
    if (p === '/app/home' || p === '/app/work') {
      return send(res, 200, page(p === '/app/home' ? '업무 첫 화면' : '업무 일', `<h1>업무</h1>
        <a id="to-work" href="/app/work">일</a> <a id="to-same" href="/app/home">같은 쪽 새로</a>
        <a id="to-hidden" href="/app/hidden">숨은 칸 쪽</a> <a id="to-hidden-frame" href="/app/hidden-frame">숨은 프레임 쪽</a>
        <button id="alert-btn" onclick="fetch('/api/ping').then(r=>{ if(!r.ok){ alert('세션이 끝났습니다'); location.href='${loginOrigin}/login?next=/app/home' } })">저장</button>
        <button id="spa-btn" onclick="fetch('/api/ping').then(r=>{ if(!r.ok) document.querySelector('main').innerHTML=${JSON.stringify(LOGIN_FORM).replace(/"/g, '&quot;')} })">목록 새로</button>
        <main><p>업무 내용</p></main>`))
    }
    if (p === '/app/frames') {
      return send(res, 200, `<!doctype html><html><head><meta charset="utf-8"><title>업무 프레임</title></head><frameset cols="30%,70%"><frame name="left" src="/app/menu"><frame name="right" src="/app/content"></frameset></html>`)
    }
    if (p === '/app/menu') return send(res, 200, page('메뉴', `<a id="reload-right" href="/app/content" target="right">오른쪽 새로</a>`))
    if (p === '/app/content') return send(res, 200, page('내용', `<p>업무 내용</p><a id="in-frame-work" href="/app/work?inframe=1">일</a>`))
    if (p === '/app/iframe') return send(res, 200, page('업무 iframe', `<h1>업무 iframe</h1><iframe id="inner" name="inner" src="/app/content" style="width:600px;height:400px"></iframe>`))
    return send(res, 404, page('404', '없음'))
  })
  const loginServer = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.pathname !== '/login') return send(res, 404, page('404', '없음'))
    const shadow = (url.searchParams.get('next') ?? '').includes('inframe')
    send(res, 200, page('로그인', shadow ? LOGIN_SHADOW : LOGIN_FORM))
  })
  const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)))
  const app = await listen(appServer)
  appPort = appServer.address().port
  loginOrigin = await listen(loginServer)
  return {
    hits,
    app,
    login: `${loginOrigin}/login`,
    expire(m) {
      mode = m
      alive = false
    },
    revive() {
      alive = true
    },
    close() {
      appServer.closeAllConnections?.()
      loginServer.closeAllConnections?.()
      appServer.close()
      loginServer.close()
    },
  }
}
