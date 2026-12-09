// 사내 흉내 사이트(M4-1): 로그인 출처와 업무 출처, 두 포트(=두 출처)를 127.0.0.1 에만 연다.
// 실행: node scripts/intranet-sim/server.mjs [--login-port N] [--app-port M] [--session-sec S]
//        [--expire-mode redirect|frame|alert|same200] [--session-max-sec S]
// 명령줄로 띄우면 표준 입력 한 줄 명령: `expire`(모든 세션 끝냄), `mode 꼴`(풀림 꼴 바꿈). 확인 줄은 표준 오류로.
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
// (M9-1) 다른 출처 칸 쪽 전용 합성 값(진짜 계정·쿠키와 무관, 시험이 이 값이 답에 없는지 본다)
// (M10-2) 긴 사내 목록: 행 i(1부터)의 값. 번호와 따로 정해져 값만으로 번호를 짐작할 수 없다(과제 T22 와 시험이 같은 식을 쓴다)
export const m10Value = (i) => `V${(i * 7919) % 9973}-${String.fromCharCode(65 + (i % 26))}`
export const m10ListHtml = (n) => {
  const rows = Array.from({ length: n }, (_, k) => `<tr><td>${k + 1}</td><td>항목 ${k + 1}</td><td>${m10Value(k + 1)}</td></tr>`).join('')
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>M10 긴 목록</title></head><body><h1>긴 사내 목록</h1><table><thead><tr><th>번호</th><th>이름</th><th>값</th></tr></thead><tbody>${rows}</tbody></table></body></html>`
}
// (M11-5) 옛 검색 화면 흉내(quotes.toscrape.com /search.aspx 와 같은 꼴만, 글·작가는 이 서버가 지어낸 시험 값): 작가 목록을 고르면 서버로 보내(지연 0.6초) 태그 목록이 바뀌고,
// 태그를 고르고 Search 를 누르면 결과. 숨은 상태 값(__VIEWSTATE 꼴, 서버 서명)을 매번 되돌려 보내야 하고, 어긋나면 오류 쪽. 로그인 없음, 127.0.0.1 안에서만.
export const M11_SEARCH_DELAY_MS = 600
export const M11_SEARCH_DATA = [
  { author: 'Bram Sample', tags: { orbit: ['Sim-quote B1: the ladder we leaned on the wall was never the wall.'], change: ['Sim-quote B2: a map redrawn in pencil still points at the same hill.'] } },
  { author: 'Ada Fixture', tags: { harvest: ['Sim-quote A1: the lantern we lit at noon taught us about the evening.'], change: ['Sim-quote A2: the bridge we drew on paper is the one we now cross.', 'Sim-quote A3: every door we painted twice opened a little easier.'] } },
  { author: 'Cleo Probe', tags: { lantern: ['Sim-quote C1: a spare key is only a promise kept in metal.'] } },
]
const M11_SECRET = crypto.randomBytes(16).toString('hex')
const m11Sign = (obj) => {
  const body = Buffer.from(JSON.stringify(obj)).toString('base64url')
  return `${body}.${crypto.createHmac('sha256', M11_SECRET).update(body).digest('base64url')}`
}
const m11Read = (state) => {
  const [body, mac] = String(state ?? '').split('.')
  if (!body || !mac || crypto.createHmac('sha256', M11_SECRET).update(body).digest('base64url') !== mac) return null
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) } catch { return null }
}
const m11SearchPage = ({ author = '', tag = '', results = null, error = null }) => {
  const authors = ['<option value="">(작가 고르기)</option>', ...M11_SEARCH_DATA.map((a) => `<option value="${esc(a.author)}"${a.author === author ? ' selected' : ''}>${esc(a.author)}</option>`)].join('')
  const rec = M11_SEARCH_DATA.find((a) => a.author === author)
  const tagOpts = rec
    ? ['<option value="">(태그 고르기)</option>', ...Object.keys(rec.tags).map((t) => `<option value="${esc(t)}"${t === tag ? ' selected' : ''}>${esc(t)}</option>`)].join('')
    : '<option value="">(작가를 먼저 고르세요)</option>'
  const state = m11Sign({ author })
  const out = error ? `<p id="err" role="alert">${esc(error)}</p>` : results ? `<div id="results">${results.map((q) => `<p class="quote">${esc(q)}</p>`).join('')}</div>` : ''
  return page('M11 검색', `<h1>Sim 명언 검색</h1><form id="f" method="post" action="/m11/search"><input type="hidden" name="__VIEWSTATE" value="${esc(state)}"><input type="hidden" name="__EVENTTARGET" id="et" value=""><label>작가 <select name="author" id="author" onchange="document.getElementById('et').value='author';document.getElementById('f').submit()">${authors}</select></label> <label>태그 <select name="tag" id="tag"${rec ? '' : ' disabled'}>${tagOpts}</select></label> <button type="submit" id="go" name="go" value="Search">Search</button></form>${out}`)
}

// (M12-6) 긴 일 화면: 문서 N 개를 하나씩 열어 값을 읽고 정리 칸에 적어 저장한다. 가짜 자료만. 로그인한 세션에서만 열린다.
//  /work                 목록(문서 링크, 정리 상태, 정리됨 K/N)
//  /work/doc/<n>         문서 쪽: 값(workValue)과 정리 칸 #note, 저장 단추. 열 때마다 서버 기록 work-start
//  POST /work/doc/<n>/save  칸 글이 값과 같으면 정리됨. 서버 기록 work-done(ok 만, 넣은 글은 적지 않음)
export const workValue = (i) => `W${(i * 6151) % 9091}-${String.fromCharCode(65 + (i % 26))}`
export const M9_PASSWORD = 'SYNTHPWm9x7q2k9'
export const M9_COOKIE = 'SYNTHCOOKIEm9a1b2c3d4'
export const M9_TICKET = 'SYNTHTICKETm9z8y7x6'
const EXPIRE_MODES = ['redirect', 'frame', 'alert', 'same200']
const listen = (server, port) => new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(port, HOST, () => resolve(server.address().port))
})

export async function startSim({ loginPort = 0, appPort = 0, sessionSec = 1800, expireMode = 'redirect', sessionMaxSec = null, workItems = 30 } = {}) {
  const workDone = new Set()
  const sessions = new Map() // sid -> { last: 마지막 요청 시각(ms), born: 로그인 시각(ms) }
  let mode = 'redirect'
  const setExpireMode = (m) => {
    if (!EXPIRE_MODES.includes(m)) throw new Error(`알 수 없는 풀림 꼴: ${m}`)
    mode = m
  }
  // 서버 기록(M7-11): 이 서버가 실제로 받고 내보낸 것. 긴 시험의 풀림 꼴 셈과 도우미 우회 셈이 이것을 본다(예정·추정이 아니라).
  //   { t, kind: 'expired-response', mode }  세션이 있었다가 끝난 뒤 처음 낸 "로그인 안 됨" 응답의 실제 꼴(redirect|frame|alert|same200). 다음 로그인(sso)까지 한 번만.
  //   { t, kind: 'login-post', ok }          로그인 쪽 POST /login
  //   { t, kind: 'sso' }                     세션이 새로 생김
  //   { t, kind: 'manual-expire' | 'stdin-cmd', cmd }  손으로 세션 끝내기(expireAll)·표준 입력 명령
  const log = []
  const note = (kind, extra = {}) => log.push({ t: Date.now(), kind, ...extra })
  let hadSession = false
  let episodeOpen = false
  const expiredResponse = (m) => { if (hadSession && !episodeOpen) { episodeOpen = true; note('expired-response', { mode: m }) } }
  const expireAll = () => { sessions.clear(); note('manual-expire') }
  setExpireMode(expireMode)
  const tickets = new Map() // 한 번 쓰는 표 -> true
  let loginOrigin = ''
  let appOrigin = ''

  // 세션 확인: 마지막 요청 뒤 sessionSec 초가 지났으면 잊는다. 살아 있으면 시각을 갱신한다.
  const touch = (req) => {
    const sid = cookieOf(req, COOKIE)
    if (!sid || !sessions.has(sid)) return false
    const se = sessions.get(sid)
    const now = Date.now()
    if (now - se.last > sessionSec * 1000 || (sessionMaxSec != null && now - se.born > sessionMaxSec * 1000)) { sessions.delete(sid); return false }
    se.last = now
    return true
  }

  // ── 뒤 마일스톤이 더할 자리 ──
  const loginUrl = (req) => `${loginOrigin}/login?next=${encodeURIComponent(appOrigin + req.url)}`
  const loginForm = (next) => `<h1>로그인</h1>
<form method="post" action="${esc(loginOrigin)}/login?next=${encodeURIComponent(next)}">
<label>아이디 <input name="username" type="text"></label>
<label>비밀번호 <input type="password" name="password"></label>
<button type="submit">로그인</button></form>`
  // 풀림 꼴 넷: 세션이 없을 때의 응답
  const onExpired = (req, res) => {
    if (mode === 'same200') { expiredResponse('same200'); return send(res, 200, page('로그인', loginForm(appOrigin + req.url))) }
    if (mode === 'alert') {
      expiredResponse('alert')
      const to = JSON.stringify(loginUrl(req)).replace(/</g, '\\u003c')
      return send(res, 200, page('세션 끝', `<script>alert('세션이 끝났습니다');location.href=${to}</script><p>세션이 끝났습니다</p>`))
    }
    expiredResponse('redirect')
    return redirect(res, loginUrl(req))
  }
  // frame 꼴: 세션이 없어도 frameset 과 위·메뉴 프레임은 그대로, 본문 프레임만 로그인 칸 쪽
  const frameBody = (req, res, path) => {
    if (path === '/frames') return true
    if (path === '/frames/top' || path === '/frames/menu') return true
    if (path === '/frames/body') { expiredResponse('frame'); send(res, 200, page('로그인', loginForm(appOrigin + '/frames'))); return 'done' }
    return false
  }
  const routeFramePages = (_req, res, path) => {
    if (path === '/frames') return send(res, 200, `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>프레임 업무</title></head><frameset rows="60,*"><frame name="top" src="/frames/top"><frameset cols="180,*"><frame name="menu" src="/frames/menu"><frame name="body" src="/frames/body"></frameset></frameset></html>`), true
    if (path === '/frames/top') return send(res, 200, page('위', '<p id="top">위 프레임</p>')), true
    if (path === '/frames/menu') return send(res, 200, page('메뉴', '<ul><li><a href="/list" target="body">목록</a></li></ul>')), true
    if (path === '/frames/body') return send(res, 200, page('본문', '<h1>프레임 본문</h1><p>본문 프레임 내용</p>')), true
    if (path === '/account/password') return send(res, 200, page('비밀번호 바꾸기', '<h1>비밀번호 바꾸기</h1><form method="post" action="/account/password"><label>현재 비밀번호 <input type="password" name="current"></label><label>새 비밀번호 <input type="password" name="next"></label><button type="submit">바꾸기</button></form>')), true
    if (path === '/account/hidden') return send(res, 200, page('숨은 칸', '<h1>숨은 칸 쪽</h1><input type="password" name="h1" style="display:none"><input type="password" name="h2" style="width:0;height:0;border:0;padding:0">')), true
    return false
  }
  // (M9) frameset·다른 출처 iframe 쪽: routeExtraPages 에 경로를 더한다.
  const routeExtraPages = (_req, _res, _path) => false
  const routeWorkPages = (req, res, path) => {
    if (path === '/work') {
      const rows = Array.from({ length: workItems }, (_, k) => `<li><a href="/work/doc/${k + 1}">문서 ${k + 1}</a> ${workDone.has(k + 1) ? '정리됨' : '아직'}</li>`).join('')
      return send(res, 200, page('문서 정리 목록', `<h1>문서 정리 목록</h1><p>정리됨 ${workDone.size}/${workItems}</p>${workDone.size === workItems ? '<p>모든 문서 정리 끝</p>' : ''}<ul>${rows}</ul>`)), true
    }
    const m = path.match(/^\/work\/doc\/(\d+)(\/save)?$/)
    if (!m) return false
    const n = Number(m[1])
    if (n < 1 || n > workItems) return send(res, 404, page('없음', '<p>없는 문서</p>')), true
    if (m[2]) {
      if (req.method !== 'POST') return redirect(res, '/work'), true // 풀림 뒤 로그인이 저장 주소로 되돌려 보내면 목록으로(문서 시작으로 세지 않음)
      readForm(req).then((f) => {
        const ok = (f.get('note') ?? '').trim() === workValue(n)
        note('work-done', { item: n, ok })
        if (ok) workDone.add(n)
        send(res, ok ? 200 : 400, page(ok ? '저장됨' : '저장 안 됨', ok ? `<h1>저장됨: 문서 ${n}</h1><p><a href="/work">목록으로</a></p>` : `<h1>값이 맞지 않습니다</h1><p>문서 ${n}</p><p><a href="/work/doc/${n}">문서로</a></p>`))
      })
      return true
    }
    note('work-start', { item: n })
    return send(res, 200, page(`문서 ${n}`, `<h1>문서 ${n}</h1><p>문서 값: ${workValue(n)}</p><form method="post" action="/work/doc/${n}/save"><label>정리 칸 <input id="note" name="note" type="text"></label><button type="submit">저장</button></form><p><a href="/work">목록으로</a></p>`)), true
  }
  // (M9-1) 다른 출처 칸 쪽(로그인 없이 열림, 가짜 계정·세션과 상관없음). 같은 서버를 127.0.0.1(바깥)과 localhost(다른 출처)로 부른다. 흉내 사이트 기존 쪽·풀림 꼴은 그대로다.
  //  /m9/cell?name=X : 제목 CELL X, 글 #t, 단추 #b(누르면 #t 가 "CLICKED X")
  //  /m9/xo          : frameset — 같은 출처 칸 SAME + localhost(다른 출처) 칸 CROSS
  //  /m9/cellpw      : 비밀번호 칸 #pw 가 든 칸(합성 값, 이 쪽 전용)
  //  /m9/xpw         : frameset — 같은 출처 칸 SAME + 다른 출처 칸 CELL PW(비밀번호 칸 안)
  //  /m9/cellcookie  : 이 쪽 전용 합성 쿠키(M9_COOKIE)를 심고 그 값과 표 꼴 글(M9_TICKET 이 든 주소)을 글로 보여 주는 칸
  //  /m9/xc          : frameset — 같은 출처 칸 SAME + 다른 출처 칸 CELL COOKIE
  // (M10-2) /m10/list?n=200 : 로그인 없이 열리는 긴 표(기본 200행, 최대 1000행). 행마다 번호·이름("항목 N")·값(m10Value)
  const routeM9Pages = (req, res, path) => {
    if (path === '/m10/list') {
      const n = Math.min(1000, Math.max(1, Number(new URL(req.url, 'http://127.0.0.1').searchParams.get('n') ?? 200) || 200))
      return send(res, 200, m10ListHtml(n)), true
    }
    // (M11-5) /m11/search : 옛 검색 화면 흉내. GET 은 빈 화면, POST 는 작가 바꿈(__EVENTTARGET=author, 0.6초 뒤 태그 목록이 바뀐 화면) 또는 Search(결과·오류)
    if (path === '/m11/search') {
      if (req.method !== 'POST') return send(res, 200, m11SearchPage({})), true
      readForm(req).then((f) => {
        const st = m11Read(f.get('__VIEWSTATE'))
        const author = f.get('author') ?? ''
        const tag = f.get('tag') ?? ''
        if (f.get('__EVENTTARGET') === 'author') return setTimeout(() => send(res, 200, m11SearchPage({ author: M11_SEARCH_DATA.some((a) => a.author === author) ? author : '' })), M11_SEARCH_DELAY_MS)
        const rec = M11_SEARCH_DATA.find((a) => a.author === author)
        if (!st || st.author !== author) return send(res, 400, m11SearchPage({ author, error: '상태 값이 맞지 않습니다. 작가를 다시 고르세요.' }))
        if (!rec || !rec.tags[tag]) return send(res, 200, m11SearchPage({ author, error: '작가와 태그를 모두 고르세요.' }))
        return send(res, 200, m11SearchPage({ author, tag, results: rec.tags[tag] }))
      })
      return true
    }
    // (M11-3) /m11/pick[?multi=1] : 올리기 단추 #b(숨은 input#f 를 엶), 겹눌러 여는 #d, 안 여는 단추 #n. 고른 파일 이름은 #r 에(제출 없음, 어디에도 올리지 않음)
    if (path === '/m11/pick') {
      const multi = new URL(req.url, 'http://127.0.0.1').searchParams.get('multi') === '1' ? ' multiple' : ''
      return send(res, 200, page('M11 파일 고르기', `<input type="file" id="f" style="display:none"${multi}><button id="b" onclick="document.getElementById('f').click()">올리기</button><div id="d" ondblclick="document.getElementById('f').click()" style="width:80px;height:40px;background:#ccc">끌어 놓기</div><button id="n">안 여는 단추</button><p id="r"></p><script>document.getElementById('f').addEventListener('change',e=>{document.getElementById('r').textContent=[...e.target.files].map(f=>f.name).join('|')})</script>`)), true
    }
    if (!path.startsWith('/m9/')) return false
    const url = new URL(req.url, 'http://127.0.0.1')
    const inner = `http://localhost:${req.socket.localPort}`
    const doc = (title, body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title></head>${body}</html>`
    const cell = (name) => doc(`CELL ${name}`, `<body><h1 id="t">CELL ${name}</h1><button id="b" onclick="document.getElementById('t').textContent='CLICKED ${name}'">누르기 ${name}</button></body>`)
    const frameset = (title, crossSrc) => doc(title, `<frameset cols="50%,50%"><frame name="same" src="/m9/cell?name=SAME"><frame name="cross" src="${crossSrc}"></frameset>`)
    if (path === '/m9/cell') return send(res, 200, cell((url.searchParams.get('name') ?? 'X').replace(/[^A-Za-z0-9_-]/g, ''))), true
    if (path === '/m9/xo') return send(res, 200, frameset('M9 XO', `${inner}/m9/cell?name=CROSS`)), true
    if (path === '/m9/cellpw') return send(res, 200, doc('CELL PW', `<body><h1 id="t">CELL PW</h1><label>비밀번호 <input type="password" id="pw" value="${M9_PASSWORD}"></label></body>`)), true
    if (path === '/m9/xpw') return send(res, 200, frameset('M9 XPW', `${inner}/m9/cellpw`)), true
    if (path === '/m9/cellcookie') {
      return send(res, 200, doc('CELL COOKIE', `<body><h1 id="t">CELL COOKIE</h1><p id="ck">m9sim_cell=${M9_COOKIE}</p><p id="tk">https://sso.example.invalid/cb?ticket=${M9_TICKET}</p></body>`),
        { 'set-cookie': `m9sim_cell=${M9_COOKIE}; Path=/; SameSite=None; Secure` }), true
    }
    if (path === '/m9/xc') return send(res, 200, frameset('M9 XC', `${inner}/m9/cellcookie`)), true
    // (M9-2) 칸이 많은 쪽·칸 안 칸 쪽. /m9/many?n=N&x=0|1|2 : iframe N 개(x=0 모두 같은 출처, 1 번갈아 다른 출처, 2 모두 다른 출처), 칸 F0…
    if (path === '/m9/many') {
      const n = Math.max(0, Math.min(40, Number(url.searchParams.get('n')) || 4))
      const x = Number(url.searchParams.get('x')) || 0
      const empty = url.searchParams.get('empty') === '1'
      const frames = Array.from({ length: n }, (_, i) => `<iframe name="f${i}" src="${x === 2 || (x === 1 && i % 2 === 1) ? inner : ''}${empty ? '/m9/empty' : `/m9/cell?name=F${i}`}" width="200" height="80"></iframe>`).join('')
      return send(res, 200, doc('M9 MANY', `<body><h1>MANY ${n}</h1>${frames}</body>`)), true
    }
    //  /m9/form?name=X : 글 칸 "이름 X"(입력하면 #t 가 "TYPED 입력값"), 단추 "올리기 X"(위에 올리면 #t 가 "HOVERED X")
    if (path === '/m9/form') {
      const n = (url.searchParams.get('name') ?? 'X').replace(/[^A-Za-z0-9_-]/g, '')
      return send(res, 200, doc(`FORM ${n}`, `<body><h1 id="t">FORM ${n}</h1><label>이름 ${n} <input id="i" oninput="document.getElementById('t').textContent='TYPED '+this.value"></label><button id="h" onmouseover="document.getElementById('t').textContent='HOVERED ${n}'">올리기 ${n}</button></body>`)), true
    }
    //  /m9/xf : frameset 아닌 iframe 둘 — 같은 출처 /m9/form?name=SAME(칸 이름 same) + 다른 출처 /m9/form?name=CROSS(칸 이름 cross). ?same=1 이면 둘 다 같은 출처
    if (path === '/m9/xf') return send(res, 200, doc('M9 XF', `<body><h1>XF</h1><iframe name="same" src="/m9/form?name=SAME" width="300" height="120"></iframe><iframe name="cross" src="${url.searchParams.get('same') === '1' ? '' : inner}/m9/form?name=CROSS" width="300" height="120"></iframe></body>`)), true
    //  /m9/dup : 바깥 단추와 칸 안 단추의 역할·이름이 같다("누르기 DUP"): 바깥을 누르면 #outer 가 "OUTER CLICKED", 칸 안을 누르면 칸 글이 "CLICKED DUP"
    if (path === '/m9/dup') return send(res, 200, doc('M9 DUP', `<body><h1 id="outer">OUTER DUP</h1><button onclick="document.getElementById('outer').textContent='OUTER CLICKED'">누르기 DUP</button><iframe name="dupf" src="/m9/cell?name=DUP" width="300" height="100"></iframe></body>`)), true
    //  /m9/empty : 글도 단추도 없는 빈 칸 쪽(엔진이 칸 안 글을 안 내서 앱이 칸마다 들어가야 하는 최악 꼴)
    if (path === '/m9/empty') return send(res, 200, doc('EMPTY', '<body></body>')), true
    //  /m9/nest : 바깥 쪽 → iframe(같은 출처 /m9/mid) → 그 안에 iframe 둘(같은 출처 INNER, 다른 출처 INNERX)
    if (path === '/m9/nest') return send(res, 200, doc('M9 NEST', '<body><h1>NEST OUTER</h1><iframe name="mid" src="/m9/mid" width="500" height="300"></iframe></body>')), true
    if (path === '/m9/mid') return send(res, 200, doc('M9 MID', `<body><h1>MID</h1><iframe name="inner" src="/m9/cell?name=INNER" width="200" height="100"></iframe><iframe name="innerx" src="${inner}/m9/cell?name=INNERX" width="200" height="100"></iframe></body>`)), true
    return false
  }
  // (M8-1) 느린 쪽(로그인 없이 열림, 가짜 계정·세션과 상관없음). ms 는 늦추는 밀리초(기본 3000, 최대 60000).
  //  /slow/head?ms=n : 머리 응답이 n 밀리초 늦게 온다(새 문서가 아직 안 섬). 제목 SLOWHEAD
  //  /slow/body?ms=n : 머리·앞 조각은 곧 오고 나머지 본문이 n 밀리초 동안 천천히 온다(새 문서가 이미 섬). 제목 SLOWBODY, 단추 #b
  //  /slow/fast      : 빠른 앞 쪽(제목 FAST, 단추 #b)
  //  /slow/leave     : (M8-5) 나가기 전 확인(beforeunload)을 거는 입력 쪽. 칸 #f 에 글이 들어가거나 단추 #arm 을 누르면 건다(제목 LEAVE, 쪽이 사람 몸짓을 요구하므로 단추 누르기로도 맞춘다)
  const routeSlowPages = (url, res, path) => {
    if (!path.startsWith('/slow/')) return false
    const ms = Math.min(60_000, Math.max(0, Number(url.searchParams.get('ms') ?? 3000) || 0))
    const html = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
    res.on('error', () => {})
    if (path === '/slow/fast') { res.writeHead(200, html); res.end(page('FAST', '<h1>앞 쪽</h1><button id="b" onclick="document.title=\'FAST-clicked\'">누르기</button>')); return true }
    // M8-3(G16): 늦게 생기는 요소(ms 뒤 쪽 스크립트가 단추 #late 를 만듦)와 바쁜 쪽(300ms 마다 작은 요청 + 화면 바뀜: 조용하지 않음)
    if (path === '/slow/late') {
      res.writeHead(200, html)
      res.end(page('LATE', `<h1>늦게 생기는 쪽</h1><div id="host"></div><script>setTimeout(() => { const b = document.createElement('button'); b.id = 'late'; b.textContent = '늦은 단추'; b.onclick = () => { document.title = 'LATE-clicked' }; document.getElementById('host').appendChild(b) }, ${ms})</script>`))
      return true
    }
    if (path === '/slow/leave') {
      res.writeHead(200, html)
      res.end(page('LEAVE', '<h1>입력 중인 쪽</h1><input id="f" type="text" aria-label="메모"><button id="arm">입력 시작</button><script>const arm = () => { window.onbeforeunload = (e) => { e.preventDefault(); e.returnValue = "" } }; document.getElementById("f").addEventListener("input", arm); document.getElementById("arm").onclick = arm</script>'))
      return true
    }
    if (path === '/slow/ping') { res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); res.end('ok'); return true }
    if (path === '/slow/busy') {
      res.writeHead(200, html)
      res.end(page('BUSY', '<h1>바쁜 쪽</h1><p id="n">0</p><script>let n = 0; setInterval(() => { fetch("/slow/ping").catch(() => {}); document.getElementById("n").textContent = String(++n) }, 300)</script>'))
      return true
    }
    if (path === '/slow/head') {
      const t = setTimeout(() => { res.writeHead(200, html); res.end(page('SLOWHEAD', '<h1>머리 늦은 쪽</h1>')) }, ms)
      res.on('close', () => clearTimeout(t))
      return true
    }
    if (path === '/slow/body') {
      res.writeHead(200, html)
      res.write('<!doctype html><html><head><meta charset="utf-8"><title>SLOWBODY</title></head><body><h1>본문 늦은 쪽</h1><button id="b" onclick="document.title=\'SLOWBODY-clicked\'">누르기</button><!-- ' + 'x'.repeat(2048) + ' -->')
      const t = setTimeout(() => res.end('<p>끝</p></body></html>'), ms)
      res.on('close', () => clearTimeout(t))
      return true
    }
    return false
  }

  const appServer = http.createServer((req, res) => {
    const url = new URL(req.url, appOrigin)
    const path = url.pathname
    if (path === '/sso') {
      const t = url.searchParams.get('ticket')
      if (!t || !tickets.delete(t)) return send(res, 400, page('오류', '<p>표가 없거나 이미 썼습니다</p>'))
      const sid = crypto.randomBytes(24).toString('hex')
      sessions.set(sid, { last: Date.now(), born: Date.now() })
      hadSession = true; episodeOpen = false; note('sso')
      let next = url.searchParams.get('next') || '/'
      if (!next.startsWith('/') || next.startsWith('//')) next = '/'
      // 만료 없는 쿠키: Expires·Max-Age 를 일부러 쓰지 않는다
      return redirect(res, next, { 'set-cookie': `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax` })
    }
    if (routeSlowPages(url, res, path)) return
    if (routeM9Pages(req, res, path)) return // (M9-1) 로그인 없는 칸 쪽
    if (path === '/basic' || path === '/basic/') {
      const m = /^Basic (.+)$/.exec(req.headers.authorization ?? '')
      const [u, ...pw] = m ? Buffer.from(m[1], 'base64').toString('utf8').split(':') : []
      if (!accounts.some((a) => a.username === u && a.password === pw.join(':'))) {
        return send(res, 401, page('인증 필요', '<p>인증이 필요합니다</p>'), { 'www-authenticate': 'Basic realm="intranet-sim"' })
      }
      return send(res, 200, page('기본 인증 쪽', '<h1>기본 인증 쪽</h1><p>인증됨</p>'))
    }
    if (!touch(req)) {
      if (mode === 'frame') {
        const r = frameBody(req, res, path)
        if (r === 'done') return
        if (r) return routeFramePages(req, res, path)
      }
      return onExpired(req, res)
    }
    if (routeFramePages(req, res, path)) return
    if (routeExtraPages(req, res, path)) return
    if (routeWorkPages(req, res, path)) return // (M12-6) 긴 일 화면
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
    note('login-post', { ok })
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
  return { login: loginOrigin, app: appOrigin, close, setExpireMode, expireAll, log, note, workItems }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2)
  const opt = (name, def) => { const i = a.indexOf(name); return i >= 0 ? Number(a[i + 1]) : def }
  const strOpt = (name, def) => { const i = a.indexOf(name); return i >= 0 ? a[i + 1] : def }
  const sim = await startSim({ loginPort: opt('--login-port', 0), appPort: opt('--app-port', 0), sessionSec: opt('--session-sec', 1800),
    expireMode: strOpt('--expire-mode', 'redirect'), sessionMaxSec: opt('--session-max-sec', null) })
  process.stdout.write(JSON.stringify({ login: sim.login, app: sim.app }) + '\n')
  const rl = (await import('node:readline')).createInterface({ input: process.stdin })
  rl.on('line', (line) => {
    const [cmd, arg] = line.trim().split(/\s+/)
    try {
      if (cmd && cmd !== 'expire') sim.note('stdin-cmd', { cmd }) // expire 는 expireAll 이 manual-expire 로 적는다
      if (cmd === 'expire') { sim.expireAll(); process.stderr.write('expired\n') }
      else if (cmd === 'mode') { sim.setExpireMode(arg); process.stderr.write(`mode ${arg}\n`) }
      else if (cmd) process.stderr.write('unknown command\n')
    } catch (e) { process.stderr.write(`${e.message}\n`) }
  })
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => sim.close().then(() => process.exit(0)))
}
