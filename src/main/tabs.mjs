// 탭 관리: 탭 하나 = WebContentsView 하나 + 그 탭만 조종하는 다리(CdpWsProxy) 하나.
// 다리 주소(토큰 포함)는 이 파일 밖으로 내보내지 않고 engine 이 환경 변수로만 쓴다.
import { EventEmitter } from 'node:events'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebContentsView } from 'electron'
import { HumanTurns, maskPolicy, cookieContextForms, cookieSecretForms, countGrew, isLocalOrigin, pickReason, storageSecretForms, ticketValuesIn } from './commands.mjs'
import { spaceMaxTabs } from './spaces.mjs'
import { CdpWsProxy } from '../vendor/orca/cdp-ws-proxy.mjs'

export const TAB_BAR_HEIGHT = 36
export const BAND_HEIGHT = 32 // 사람 차례 띠(그 탭이 지금 탭일 때만 탭 줄이 이만큼 늘어난다)
const DIALOG_RAW_MAX = 5000 // 대화 상자 문구·기본값을 탭이 들고 있는 한도(메모리 보호용, 보이는 글 자르기는 commands 가 관문 뒤에)
const LATE_CHECK_MS = 200
const BAND_NOTE_AUTH = '아직 기본 인증 입력이 남아 있습니다 — 아이디·비밀번호를 넣고 "넣기"를 누르세요'
const BAR_FIELDS = new Set(['#mab-basic-user', '#mab-basic-pass', '#mab-basic-submit', '#mab-basic-cancel'])
const TIMED_OUT = Symbol('timed-out')
// M11-4(G5): 탭 쪽에 미리 읽히는 스크립트(window.prompt 를 앱에 동기로 묻는 것으로 바꿈)와, 답이 안 올 때 쪽을 풀어 주는 한도(null 을 돌려줌)
const TAB_PRELOAD = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tab-preload.cjs')
const PROMPT_TIMEOUT_MS = Number(process.env.MAB_PROMPT_TIMEOUT_MS) > 0 ? Number(process.env.MAB_PROMPT_TIMEOUT_MS) : 180_000

// 한 프레임 안의 비밀번호 칸을 읽는 글(열린 shadow root 안까지 돈다)
const PASSWORD_PROBE = `(() => {
  const isPw = (e) => e && e.tagName === 'INPUT' && String(e.type).toLowerCase() === 'password'
  const values = []
  const all = []
  let count = 0
  const walk = (root) => { for (const e of root.querySelectorAll('*')) { if (isPw(e)) { count++; all.push(e.value || ''); if (e.value) values.push(e.value) } if (e.shadowRoot) walk(e.shadowRoot) } }
  walk(document)
  let a = document.activeElement
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement
  return { count, values, all, focused: isPw(a) }
})()`

// M9-5: 주 문서의 초점 요소가 비밀번호 칸이 아닌 일반 입력 칸(또는 초점 없음)이면 true. 열린 shadow 는 따라 들어가고, iframe·닫힌 shadow host 등 못 따라가는 곳은 false.
const FOCUS_PROBE = `(() => {
  let a = document.activeElement
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement
  if (!a || a === document.body || a === document.documentElement) return true
  if (a.shadowRoot) return false
  const t = a.tagName
  if (t === 'INPUT') return String(a.type).toLowerCase() !== 'password'
  if (t === 'TEXTAREA' || t === 'SELECT') return true
  return a.isContentEditable === true
})()`

// 풀림 알아채기(D-12 D): 한 프레임 안의 "보이는" 비밀번호 칸 수만 센다(값은 읽지 않는다). 프레임 창이 0×0 이면 그 프레임 칸은 안 센다.
// 안 보임 = 크기 0·display:none·visibility:hidden·불투명도 0(조상 포함). 이 프레임의 iframe/frame 요소가 같은 잣대로 숨겨졌는지도 kids 에 돌려준다
// (window[i] 번째 자식 프레임 ↔ 그 요소, 다른 출처여도 WindowProxy 비교는 된다). 부모가 자식 프레임 목록과 같은 차례로 짝지어 숨은 프레임 속 칸을 뺀다.
const VISIBLE_PROBE = `(() => {
  if (!(window.innerWidth > 0 && window.innerHeight > 0)) return { n: 0, kids: [], zero: true }
  const parentOf = (e) => e.parentElement || (e.getRootNode && e.getRootNode().host) || null
  const shown = (e) => {
    if (e.getClientRects().length === 0 || e.offsetWidth <= 0 || e.offsetHeight <= 0) return false
    const s = getComputedStyle(e)
    if (s.visibility === 'hidden' || s.display === 'none') return false
    for (let x = e; x; x = parentOf(x)) if (parseFloat(getComputedStyle(x).opacity) === 0) return false
    return true
  }
  let n = 0
  const frames = []
  const walk = (root) => { for (const e of root.querySelectorAll('*')) { if (e.tagName === 'INPUT' && String(e.type).toLowerCase() === 'password' && shown(e)) n++; if (e.tagName === 'IFRAME' || e.tagName === 'FRAME') frames.push(e); if (e.shadowRoot) walk(e.shadowRoot) } }
  walk(document)
  const kids = []
  for (let i = 0; i < window.length; i++) { const el = frames.find((f) => f.contentWindow === window[i]); kids.push(el ? shown(el) : true) }
  return { n, kids, zero: false }
})()`
// 저장소 값 읽기(M7-8): 이 프레임 문서의 localStorage·sessionStorage 값만(키 이름은 가림 대상이 아니라 읽지 않는다)
const STORAGE_PROBE = `(() => { const out = []; for (const s of [() => localStorage, () => sessionStorage]) { try { const st = s(); for (let i = 0; i < st.length; i++) { const v = st.getItem(st.key(i)); if (typeof v === 'string' && v.length <= 4096) out.push(v) } } catch {} } return out })()`
// 요소 확인 글(M8-3): 선택자 요소 수(열린 shadow 안까지; 선택자가 CSS 가 아니면 n:null)와 화면 모양 숫자(요소 수·글자 수)
const QUIET_WORLD = 7041
const elementProbeCode = (selector) => `((sel) => {
  let n = null
  try {
    const count = (root) => { let c = root.querySelectorAll(sel).length; for (const e of root.querySelectorAll('*')) if (e.shadowRoot) c += count(e.shadowRoot); return c }
    n = count(document)
  } catch { n = null }
  const el = document.documentElement
  // 화면 모양 숫자 하나: 글자 전체의 해시와 요소 수·class·style 의 해시(같은 길이로 바뀌는 쪽도 잡는다, M8-8 must 4). 글자·값은 내보내지 않는다.
  const fnv = (str, h) => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
  if (!el) return { n, sig: -1 }
  const all = document.getElementsByTagName('*')
  let ha = 2166136261
  const lim = Math.min(all.length, 20000)
  for (let i = 0; i < lim; i++) { const e = all[i]; ha = fnv((e.getAttribute('class') || '') + '|' + (e.getAttribute('style') || ''), ha) }
  ha = (ha ^ all.length) >>> 0
  const ht = fnv(el.textContent || '', 2166136261)
  return { n, sig: ht + 4294967296 * (ha & 0xfffff) }
})(${JSON.stringify(String(selector))})`
// 여러 개 걸림 후보(M10-5, G15): 선택자에 걸린 요소 수(보이는 것·숨은 것)와 후보 최대 셋. 읽기만 한다(쪽 DOM 을 바꾸지 않는다).
// 후보 글은 요소 글 앞 80자만: 칸·글상자·선택 상자는 값(value)을 읽지 않고 aria-label·placeholder·name·id 만, 비밀번호 칸은 후보에서 뺀다. 숨은 요소는 글을 싣지 않는다.
const candidatesCode = (selector) => `((sel) => {
  const shown = (e) => { try { const r = e.getClientRects(); if (!r.length) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && (r[0].width > 0 || r[0].height > 0) } catch { return false } }
  const clip = (s) => String(s || '').replace(/\\s+/g, ' ').trim().slice(0, 1000) // 넉넉히 읽고 80자 자르기는 commands 가 관문 뒤에(M10-7 must 6)
  const textOf = (e) => { let out = ''; const w = (n) => { if (out.length > 400) return; for (const c of n.childNodes) { if (c.nodeType === 3) out += c.nodeValue + ' '; else if (c.nodeType === 1 && !/^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|NOSCRIPT)$/.test(c.tagName)) w(c) } }; w(e); return out }
  const label = (e) => { const t = e.tagName.toLowerCase(); return t === 'input' || t === 'textarea' || t === 'select' ? clip(e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('name') || e.id) : clip(e.getAttribute('aria-label') || textOf(e) || e.getAttribute('title')) }
  let all = []
  let docN = 0
  try {
    all = [...document.querySelectorAll(sel)]
    docN = all.length
    const walk = (root) => { for (const e of root.querySelectorAll('*')) if (e.shadowRoot) { all.push(...e.shadowRoot.querySelectorAll(sel)); walk(e.shadowRoot) } }
    walk(document)
  } catch { return null }
  const rows = all.map((e, i) => ({ n: i < docN ? i : null, tag: e.tagName.toLowerCase(), vis: shown(e), pw: e.tagName === 'INPUT' && String(e.type).toLowerCase() === 'password', e }))
  const pick = [...rows.filter((r) => r.vis && !r.pw), ...rows.filter((r) => !r.vis && !r.pw)].slice(0, 3).sort((a, b) => rows.indexOf(a) - rows.indexOf(b))
  return { total: rows.length, vis: rows.filter((r) => r.vis).length, items: pick.map((r) => ({ n: r.n, tag: r.tag, vis: r.vis, text: r.vis ? label(r.e) : '' })) }
})(${JSON.stringify(String(selector))})`
// M10-5-fix: find role|text|label 이 엔진에서 고르는 요소와 같은 뜻으로 센다(읽기만, 쪽 DOM 불변). 엔진 0.43.0 을 직접 눌러 본 맞춤(2026-12-09):
//  text  = 쪽 모든 요소 중 자식 요소가 없는 것(leaf)의 textContent 에 글이 들어 있는 첫 요소(--exact 가 아니면 대소문자 무시 부분 일치). 숨은 것이 첫째면 엔진이 not visible 로 실패, 보이는 것이 둘 이상이면 첫째를 누른다.
//  role  = 역할(속성 role 의 첫 유효 토큰, 없으면 태그의 기본 역할)이 같고 이름이 맞는 보이는 요소(--exact 면 이름이 같음, 아니면 대소문자 무시 부분 일치). 숨은 것은 건너뛴다.
//  label = 라벨 글이 맞는 칸. 엔진의 맞춤은 확인하지 못해 라벨·aria-label 어느 쪽이든 맞으면 센다(넉넉하게 세어 애매하면 거절 쪽).
// 이름 후보는 aria-labelledby·aria-label·value(버튼 입력)·라벨·title·alt·글 중 어느 하나라도 맞으면 센다(엔진이 고를 후보를 넉넉하게: 엉뚱한 곳 누르기가 헛거절보다 나쁘다).
// 보이는 것은 느슨하게(자리가 있고 visibility 가 hidden 이 아님) 센다. 돌려주는 것은 개수와 태그뿐이고 쪽의 글은 읽어 내보내지 않는다.
const semanticCode = (spec) => `((spec) => {
  const norm = (s) => String(s == null ? '' : s).replace(/\\s+/g, ' ').trim()
  const lax = (e) => { try { const r = e.getClientRects(); return r.length > 0 && getComputedStyle(e).visibility !== 'hidden' } catch { return false } }
  const hiddenTree = (e) => { try { return !!e.closest('[aria-hidden="true"]') } catch { return false } }
  const want = String(spec.value ?? '')
  const ex = !!spec.exact
  const hit = (s) => { if (s == null) return false; const t = String(s); return ex ? t === want || norm(t) === norm(want) : norm(t).toLowerCase().includes(norm(want).toLowerCase()) }
  const all = []
  const walk = (root) => { for (const e of root.querySelectorAll('*')) { all.push(e); if (e.shadowRoot) walk(e.shadowRoot) } }
  try { walk(document) } catch { return null }
  const VALID = new Set(['alert','alertdialog','application','article','banner','blockquote','button','caption','cell','checkbox','code','columnheader','combobox','complementary','contentinfo','definition','deletion','dialog','directory','document','emphasis','feed','figure','form','generic','grid','gridcell','group','heading','img','insertion','link','list','listbox','listitem','log','main','mark','marquee','math','meter','menu','menubar','menuitem','menuitemcheckbox','menuitemradio','navigation','none','note','option','paragraph','presentation','progressbar','radio','radiogroup','region','row','rowgroup','rowheader','scrollbar','search','searchbox','separator','slider','spinbutton','status','strong','subscript','superscript','switch','tab','table','tablist','tabpanel','term','textbox','time','timer','toolbar','tooltip','tree','treegrid','treeitem'])
  const roleOf = (e) => {
    const tok = (e.getAttribute('role') || '').trim().toLowerCase().split(/\\s+/).find((t) => VALID.has(t))
    if (tok) return tok
    const t = e.tagName.toLowerCase(); const ty = String(e.getAttribute('type') || 'text').toLowerCase()
    if (t === 'button') return 'button'
    if (t === 'a' || t === 'area') return e.hasAttribute('href') ? 'link' : 'generic'
    if (/^h[1-6]$/.test(t)) return 'heading'
    if (t === 'input') return ['button', 'submit', 'reset', 'image'].includes(ty) ? 'button' : ty === 'checkbox' ? 'checkbox' : ty === 'radio' ? 'radio' : ty === 'range' ? 'slider' : ty === 'number' ? 'spinbutton' : ty === 'search' ? (e.hasAttribute('list') ? 'combobox' : 'searchbox') : ['hidden', 'file', 'color', 'date', 'datetime-local', 'month', 'time', 'week'].includes(ty) ? 'generic' : e.hasAttribute('list') ? 'combobox' : 'textbox'
    if (t === 'textarea') return 'textbox'
    if (t === 'select') return e.multiple || Number(e.size) > 1 ? 'listbox' : 'combobox'
    return ({ img: 'img', li: 'listitem', ul: 'list', ol: 'list', nav: 'navigation', main: 'main', table: 'table', tr: 'row', td: 'cell', th: 'columnheader', form: 'form', section: 'region', article: 'article', aside: 'complementary', header: 'banner', footer: 'contentinfo', dialog: 'dialog', option: 'option', progress: 'progressbar', hr: 'separator', summary: 'button', fieldset: 'group', details: 'group', meter: 'meter', output: 'status', p: 'paragraph' })[t] || 'generic'
  }
  const names = (e) => {
    const out = []
    const lb = e.getAttribute('aria-labelledby')
    if (lb) out.push(lb.split(/\\s+/).map((id) => { const r = e.getRootNode().getElementById ? e.getRootNode().getElementById(id) : null; return r ? r.textContent : '' }).join(' '))
    out.push(e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('alt'), e.getAttribute('placeholder'))
    const t = e.tagName.toLowerCase(); const ty = String(e.getAttribute('type') || '').toLowerCase()
    if (t === 'input' && ['button', 'submit', 'reset'].includes(ty)) out.push(e.value, e.getAttribute('value'))
    try { if (e.labels) for (const l of e.labels) out.push(l.textContent) } catch {}
    out.push(e.textContent)
    return out
  }
  const pwOf = (e) => e.tagName === 'INPUT' && String(e.type).toLowerCase() === 'password'
  let rows = []
  if (spec.kind === 'text') {
    rows = all.filter((e) => e.children.length === 0 && hit(e.textContent) && !/^(SCRIPT|STYLE|TITLE|META|LINK|HEAD)$/.test(e.tagName)).map((e) => ({ e, vis: lax(e) }))
  } else if (spec.kind === 'role') {
    const rl = String(spec.role || '').toLowerCase()
    rows = all.filter((e) => roleOf(e) === rl && (!spec.hasName || names(e).some(hit))).map((e) => ({ e, vis: lax(e) && !hiddenTree(e) }))
  } else if (spec.kind === 'label') {
    const set = new Set()
    for (const e of all) { if (e.tagName === 'LABEL' && hit(e.textContent)) { try { if (e.control) set.add(e.control) } catch {} } else if (hit(e.getAttribute('aria-label'))) set.add(e) }
    rows = [...set].map((e) => ({ e, vis: lax(e) && !hiddenTree(e) }))
  } else return null
  const shownRows = rows.filter((r) => r.vis)
  const pick = shownRows.filter((r) => !pwOf(r.e)).slice(0, 3)
  return { total: rows.length, vis: shownRows.length, items: pick.map((r) => ({ n: null, tag: r.e.tagName.toLowerCase(), vis: true, text: '' })) }
})(${JSON.stringify(spec)})`
// 엉뚱한 칸 채우기 확인(M10-5): 엔진 find 는 찾은 요소에 표지(data-agent-browser-located)를 붙였다가 채운 뒤 지운다. 그래서 동작 직전에 격리된 세계(쪽 스크립트가 못 보는 곳)에 관찰자를 걸어
// 표지가 붙는 요소를 기억해 두었다가(fillWatchCode), 동작 뒤 그 요소에 글자가 들어갔는지 읽는다(fillCheckCode). 쪽 DOM 은 바꾸지 않고 관찰자는 읽고 나면 끊는다. 글자는 쪽 안에서만 견주고 밖으로 내지 않는다.
const fillWatchCode = `(() => { try { globalThis.__mabFw?.obs.disconnect() } catch {} const fw = { nodes: [], obs: null }; fw.obs = new MutationObserver((recs) => { for (const r of recs) if (r.oldValue === null && r.target) fw.nodes.push(r.target) }); fw.obs.observe(document, { attributes: true, attributeFilter: ['data-agent-browser-located'], attributeOldValue: true, subtree: true }); globalThis.__mabFw = fw; return true })()`
const fillCheckCode = (text) => `((txt) => {
  const shown = (e) => { try { const r = e.getClientRects(); if (!r.length) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && (r[0].width > 0 || r[0].height > 0) } catch { return false } }
  const hold = (e, t) => { if (!e) return false; if (e.isContentEditable) return (e.textContent || '').includes(t); if (typeof e.value === 'string') return t === '' ? true : e.value.includes(t); return false }
  const fillable = (e) => (e.isContentEditable || typeof e.value === 'string') && !e.disabled && !e.readOnly
  const desc = (e) => { if (!e) return ''; const t = e.tagName.toLowerCase(); if (t === 'input' && String(e.type).toLowerCase() === 'password') return '<input>'; const k = e.id ? '#' + e.id : e.getAttribute('name') ? '[name=' + e.getAttribute('name') + ']' : ''; return ('<' + t + '>' + k).slice(0, 60) }
  const fw = globalThis.__mabFw
  let marked = []
  if (fw) { try { fw.obs.takeRecords().forEach((r) => { if (r.oldValue === null && r.target) fw.nodes.push(r.target) }) } catch {} ; fw.obs.disconnect(); marked = [...new Set(fw.nodes)].filter((e) => e.isConnected); delete globalThis.__mabFw }
  if (!marked.length) return { known: false }
  const mine = marked.find((m) => hold(m, txt) && shown(m) && fillable(m))
  if (mine) return { known: true, ok: true }
  const hid = marked.find((m) => hold(m, txt) && !shown(m))
  if (hid) return { known: true, ok: false, kind: 'hidden', target: desc(hid) }
  const act = document.activeElement
  const other = act && !marked.includes(act) && hold(act, txt) ? act : null
  const first = marked.find((m) => !fillable(m) || !shown(m)) || marked[0]
  if (other) return { known: true, ok: false, kind: 'wrong', target: desc(first), field: desc(other) }
  if (marked.every((m) => fillable(m) && shown(m))) return { known: true, ok: true } // 칸이 값을 고쳐 쓴 것일 뿐(다른 칸엔 안 들어감)
  return { known: true, ok: false, kind: 'none', target: desc(first) }
})(${JSON.stringify(String(text))})`
const CHECK_MS = 500
const POLL_MS = 50
const QUIET_MIN_MS = 200
const QUIET_GAP_MS = 150
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const LOGIN_COOKIE_NAME = /(sess|sid$|^sid|token|auth|jwt|login|ticket|^sso)/i
export class TabManager extends EventEmitter {
  #win
  #tabs = new Map()
  #closedWait = new Map() // 작업 공간 id → 닫힌 탭의 가장 늦은 waitEndedAt
  #humanAt = new Map() // 작업 공간 id → 마지막 사람 활동 시각(사람 차례가 열릴 때·끝날 때·탭 닫기 drop, M12 감사2 #8)
  #next = 1
  activeId = null
  // 탭을 닫기 전에 기다릴 일(엔진 데몬 닫기). main 이 채운다. (id, 다리 주소) => Promise
  beforeClose = null

  constructor(win) {
    super()
    this.#win = win
    this.log = (m) => console.log(`[mab] ${this.scrub(m)}`)
    // 사람 차례(M6-3): 상태·기다림은 HumanTurns, 여기서는 셈·주소·화면을 잇는다. 열리면 그 탭을 지금 탭으로 하고 main 이 알림 등을 한다('human-turn').
    this.human = new HumanTurns({
      count: (id) => this.visiblePasswordCount(id, 800),
      urlOf: (id) => this.urlOf(id),
      onOpen: (id, st) => {
        this.#markHuman(id)
        if (st.reason !== 'handoff') this.markStrict(id, 'human') // D-18 정의 2: 로그인 꼴 사람 차례가 열린 적이 있는 탭
        this.log(`사람 차례: ${st.reason} (탭 ${id})${st.note ? ` 메모 ${st.note.length}자` : ''}`)
        this.activateQuiet(id)
        this.emit('human-turn', id, st)
      },
      onChange: () => {
        this.layout()
        this.#changed()
      },
      onRelease: (id, n, turn) => {
        const tab = this.#tabs.get(id)
        if (!tab) return
        this.#markHuman(id)
        if (turn && turn.reason !== 'handoff') this.#noteLoginSite(tab) // D-18 정의 3: 사람이 로그인을 마친 사이트
        if (typeof n === 'number') tab.lastVisible = tab.judged = n
        tab.lastLoginCheckAt = Date.now()
        tab.waitEndedAt = Date.now() // M12-8: 사람 차례가 풀린 시각(되찾기의 '주인 없음' 시간 세기)
        if (n === 0) tab.workUrl = this.urlOf(id)
        this.log(`사람 차례 끝 (탭 ${id})`)
      },
    })
    win.on('resize', () => this.layout())
  }

  // 새 탭을 만들고 다리를 먼저 붙인 뒤 주소를 연다(적재 끝이나 대화 상자가 뜰 때까지 기다림).
  // 다리·대화 상자 듣기를 적재 앞에 두는 까닭: 적재 중 뜬 대화 상자는 닫힐 때까지 적재를 끝내지 않는다(M2-4 리뷰). owner 는 탭을 만든 세션 이름(사람이면 null).
  // opener 가 있으면(페이지가 연 새 창, D-06 B) 그 탭의 주인을 물려받고, 여는 탭의 영수증 popups 에 이 탭 id 를 곧바로 남긴다.
  // space 는 작업 공간 id, openedBy 는 'agent' | 'human'(사람이 열었거나 돌려받은 탭, spaces.mjs).
  async create({ url = 'about:blank', owner = null, activate = true, opener = null, space = null, openedBy = 'agent' } = {}) {
    const id = `t${this.#next++}`
    const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, preload: TAB_PRELOAD } })
    const tab = { id, view, owner, space, openedBy, proxy: null, endpoint: null, dialog: null, popups: [], downloads: [], opener: opener?.id ?? null }
    let markReady
    tab.ready = new Promise((r) => (markReady = r))
    this.#tabs.set(id, tab)
    opener?.popups.push(id)
    const wc = view.webContents
    this.#watchLogin(tab, wc)
    // 페이지가 새 창을 열면 막고, 같은 주인의 새 mab 탭으로 연다(원래 탭은 그대로 남는다).
    wc.setWindowOpenHandler(({ url: next }) => {
      if (/^https?:|^about:blank$/.test(next) && tab.space && [...this.#tabs.values()].filter((t) => t.space === tab.space).length >= spaceMaxTabs()) {
        tab.popupsBlocked = (tab.popupsBlocked ?? 0) + 1 // M12-2: 작업 공간 탭 수 한도. 만들지 않고 동작 영수증에 한 줄
      } else if (/^https?:|^about:blank$/.test(next)) void this.create({ url: next, owner: tab.owner, space: tab.space, openedBy: tab.space ? 'agent' : tab.openedBy, activate: false, opener: tab }).catch(() => {})
      return { action: 'deny' }
    })
    for (const ev of ['page-title-updated', 'did-navigate', 'did-navigate-in-page']) wc.on(ev, () => this.#changed())
    // 페이지가 스스로 닫으면(window.close()) 목록에 죽은 탭이 남아 모든 명령이 깨진다(M3-5 리뷰): 탭 닫기와 같은 길로 치운다.
    wc.once('destroyed', () => { if (this.#tabs.get(id) === tab) void this.close(id) })
    this.#win.contentView.addChildView(view)
    if (activate || !this.activeId) this.activeId = id
    this.layout()
    // 아무것도 연 적 없는 탭에는 디버거가 붙자마자 떨어진다(앱에서 봄): 빈 쪽을 먼저 열고 붙인 뒤 진짜 주소로 간다.
    await wc.loadURL('about:blank').catch(() => {})
    if (!this.#tabs.has(id)) throw new Error(`탭 ${id} 가 여는 도중 닫혔습니다`)
    // 앱을 켠 직후엔 디버거 붙이기가 가끔 한 번 실패한다(M12-6-fix3). 두 번 더 붙여 보고, 끝내 못 하면 쓸 수 없는 탭을 남기지 않는다.
    let attachErr = null
    for (let tries = 0; tries < 3; tries++) {
      if (tries) await new Promise((r) => setTimeout(r, 250))
      if (!this.#tabs.has(id)) throw new Error(`탭 ${id} 가 여는 도중 닫혔습니다`)
      try {
        tab.proxy = new CdpWsProxy(wc)
        tab.endpoint = await tab.proxy.start()
        attachErr = null
        break
      } catch (e) {
        attachErr = e
        await Promise.resolve(tab.proxy?.stop()).catch(() => {})
        tab.proxy = null
        tab.endpoint = null
      }
    }
    if (attachErr) {
      markReady()
      await this.close(id).catch(() => {})
      throw new Error(`탭 ${id} 의 다리를 붙이지 못해 탭을 닫았습니다(${String(attachErr?.message ?? attachErr).slice(0, 120)})`)
    }
    this.#watchDialogs(tab)
    this.#watchPrompts(tab)
    const dialogShown = new Promise((r) => (tab.onDialog = r))
    const authShown = new Promise((r) => (tab.onAuth = r)) // 기본 인증 요구는 사람이 넣을 때까지 적재가 끝나지 않는다
    // 주소를 못 열어도(이동 취소 등) 탭과 다리는 남긴다. 에이전트가 다시 open 할 수 있다.
    const loading = (url === 'about:blank' ? Promise.resolve() : wc.loadURL(url)).catch((e) => (tab.loadError = String(e?.message ?? e)))
    await Promise.race([loading, dialogShown, authShown])
    tab.onDialog = null
    tab.onAuth = null
    markReady()
    if (!this.#tabs.has(id)) throw new Error(`탭 ${id} 가 여는 도중 닫혔습니다`)
    this.#changed()
    return this.info(tab)
  }

  // 풀림 신호: 이 탭 문서·하위 문서의 401 응답, 기본 인증 요구(login 신호), 적재·이동 신호 때. 기본 인증 요구는 콜백을 잡아 두고 사람 입력을 기다린다(M6-4).
  #watchLogin(tab, wc) {
    tab.loginSignals = []
    tab.lastSignalAt = 0
    tab.lastVisible = null
    const ses = wc.session
    if (ses && !this.#hooked.has(ses)) {
      this.#hooked.add(ses)
      ses.webRequest.onCompleted({ urls: ['<all_urls>'] }, (d) => {
        this.#netEnd(d)
        if (d.statusCode !== 401 || (d.resourceType !== 'mainFrame' && d.resourceType !== 'subFrame')) return
        for (const t of this.#tabs.values()) if (t.view.webContents.id === d.webContentsId) t.loginSignals.push({ kind: '401', t: Date.now() })
      })
      // 조용함 신호(M8-3, G16): 이 탭이 보낸 요청이 진행 중인가·마지막으로 오간 때. 콜백이 필요 없는 신호(보내기 직전·끝남·실패)만 쓴다(요청을 잡아 두지 않는다).
      ses.webRequest.onSendHeaders({ urls: ['<all_urls>'] }, (d) => this.#netStart(d))
      ses.webRequest.onErrorOccurred({ urls: ['<all_urls>'] }, (d) => this.#netEnd(d))
    }
    // 기본 인증 요구(M6-4): 콜백을 잡아 두고 그 탭을 사람 차례로 연다. 사람이 탭 줄에서 넣으면 그때 콜백으로만 넘긴다. 프록시 인증은 건드리지 않는다.
    wc.on('login', (event, details, authInfo, callback) => {
      tab.loginSignals.push({ kind: 'basicAuth', t: Date.now() })
      if (authInfo?.isProxy || typeof callback !== 'function') return
      event.preventDefault()
      this.#holdBasicAuth(tab, details, authInfo, callback)
    })
    // 문서 세대(M7-13 must 5): 이동·프레임 교체·적재가 있으면 올라간다. 판정과 실행이 같은 세대인지 commands 가 견준다.
    tab.docGen = 0
    for (const ev of ['did-start-navigation', 'did-frame-navigate', 'did-navigate', 'did-navigate-in-page', 'did-frame-finish-load', 'render-process-gone']) wc.on(ev, () => tab.docGen++)
    // 본 문서 세대(M10-1-gen, 판정 B): 주 프레임 이동(시작·끝·쪽 안 이동)과 렌더러 죽음만 센다. 칸(하위 프레임) 이동·적재는 세지 않는다. 엔진 직전 자리들이 견주는 세대다.
    tab.mainDocGen = 0
    wc.on('did-start-navigation', (ev, ...rest) => {
      const isMain = ev?.isMainFrame !== undefined ? ev.isMainFrame : rest[1]
      if (isMain) tab.mainDocGen++
    })
    wc.on('did-frame-navigate', (ev, url, code, text, isMain) => {
      if (isMain !== false) tab.mainDocGen++
    })
    wc.on('did-navigate', () => tab.mainDocGen++)
    wc.on('did-frame-finish-load', (ev, isMain) => {
      if (isMain !== false) tab.mainDocGen++ // 주 프레임 적재 끝(칸의 적재 끝은 세지 않는다)
    })
    wc.on('did-navigate-in-page', (ev, url, isMain) => {
      if (isMain !== false) tab.mainDocGen++
    })
    wc.on('render-process-gone', () => tab.mainDocGen++)
    // 새 문서 확정 수(M8-1): 주 프레임 이동이 확정(커밋)되면 올라간다. 멈춘 이동 답의 committed 가 이것으로 정해진다.
    tab.commitCount = 0
    wc.on('did-navigate', () => tab.commitCount++)
    // 나가기 전 확인(M8-5): 쪽이 beforeunload 를 걸어 이동이 막히면 Electron 이 이 신호를 준다. 적어 두기만 한다 — preventDefault 를 부르지 않아 막힘 그대로(입력을 버리지 않는다).
    tab.leaveBlocks = 0
    wc.on('will-prevent-unload', () => tab.leaveBlocks++)
    // 주 문서 이동 중 표지(M8-2): 주 프레임이 문서를 바꾸는 이동이 시작되면 서고, 주 문서가 DOMContentLoaded(dom-ready)에 닿거나 실패·적재 멈춤이면 선다.
    // 이미지 같은 부속 적재는 표지에 안 든다(isLoading 은 부속까지 센다). 읽을 때 wc.isLoading() 도 같이 본다(표지가 못 내려와도 갇히지 않게).
    tab.mainNav = false
    tab.navStartCount = 0
    wc.on('did-start-navigation', (ev, ...rest) => {
      const isMain = ev?.isMainFrame !== undefined ? ev.isMainFrame : rest[1]
      const same = ev?.isSameDocument !== undefined ? ev.isSameDocument : rest[0]
      if (isMain && !same) {
        tab.mainNav = true
        tab.navStartCount++
      }
    })
    tab.netPending = new Set()
    tab.netAt = 0
    wc.on('did-start-navigation', (ev, ...rest) => {
      const isMain = ev?.isMainFrame !== undefined ? ev.isMainFrame : rest[1]
      const same = ev?.isSameDocument !== undefined ? ev.isSameDocument : rest[0]
      if (isMain && !same) tab.netPending.clear() // 새 문서: 앞 문서의 끝나지 않은 요청 기록은 버린다(새어 남지 않게)
    })
    wc.on('dom-ready', () => (tab.mainNav = false))
    wc.on('did-fail-load', (ev, code, desc, url, isMain) => {
      if (isMain !== false) tab.mainNav = false
    })
    wc.on('did-stop-loading', () => (tab.mainNav = false))
    for (const ev of ['did-frame-navigate', 'did-navigate', 'did-navigate-in-page', 'did-frame-finish-load']) wc.on(ev, () => this.#siteCheck(tab))
    for (const ev of ['did-frame-finish-load', 'did-navigate', 'did-navigate-in-page']) {
      wc.on(ev, () => {
        tab.lastSignalAt = Date.now()
        tab.judged = null // 이동·적재가 있었으니 기준은 늦은 훑기(또는 동작 뒤 훑기)가 새로 잡는다
        tab.wake?.()
        this.#scheduleLate(tab)
      })
    }
  }

  // 답이 나간 뒤 늦게 오는 풀림(느린 이동 등): 적재·이동 신호 뒤 잠깐 있다가 훑어, 풀림이면 그 탭을 사람 차례로 연다.
  // 에이전트가 한 번이라도 동작한 탭(lastVisible 을 아는 탭)만 본다: 사람이 혼자 쓰는 탭의 로그인 쪽은 알리지 않는다.
  #scheduleLate(tab) {
    if (tab.lateTimer || typeof tab.lastVisible !== 'number') return
    tab.lateTimer = setTimeout(() => {
      tab.lateTimer = null
      void this.#lateCheck(tab).catch(() => {})
    }, LATE_CHECK_MS)
  }

  // 로그인 풀림 검사를 막는 사람 차례가 있나. handoff 차례는 막지 않는다(그 중 풀림이 오면 까닭이 로그인 꼴로 올라간다).
  #blocksCheck(id) {
    const t = this.human.turnOf(id)
    return !!t && t.reason !== 'handoff'
  }

  async #lateCheck(tab) {
    const id = tab.id
    const wc = tab.view.webContents
    if (this.#tabs.get(id) !== tab || wc.isDestroyed() || tab.dialog || tab.checking || this.#blocksCheck(id) || typeof tab.lastVisible !== 'number') return
    const since = tab.lastLoginCheckAt ?? 0
    const found = tab.loginSignals.filter((x) => x.t > since).map((x) => x.kind)
    const n = await this.visiblePasswordCount(id)
    if (this.#tabs.get(id) !== tab || tab.checking || this.#blocksCheck(id)) return
    if (typeof n === 'number') {
      if (countGrew(tab.lastVisible, n)) found.push('newPasswordField')
      tab.lastVisible = tab.judged = n
      if (n === 0) tab.workUrl = this.urlOf(id)
    }
    tab.lastLoginCheckAt = Date.now()
    const reason = pickReason(found)
    if (reason) this.human.open(id, reason, tab.workUrl)
  }

  #hooked = new WeakSet()

  #tabOfRequest(d) {
    for (const t of this.#tabs.values()) if (!t.view.webContents.isDestroyed() && t.view.webContents.id === d.webContentsId) return t
    return null
  }
  #netStart(d) {
    const t = this.#tabOfRequest(d)
    if (!t?.netPending) return
    t.netPending.add(d.id)
    if (t.netPending.size > 500) t.netPending.delete(t.netPending.values().next().value)
    t.netAt = Date.now()
  }
  #netEnd(d) {
    const t = this.#tabOfRequest(d)
    if (!t?.netPending) return
    t.netPending.delete(d.id)
    t.netAt = Date.now()
  }

  // 요소 확인(M8-3, G16): 이 탭 주 문서에 CSS 선택자 요소가 몇 개 있나(열린 shadow 안까지), 그리고 쪽이 조용해진 지 몇 ms 인가.
  // 격리된 세계(쪽 스크립트가 못 보는 곳)에서 한 번 읽고 끝난다: 쪽에 남는 스크립트·관찰자 없음. 돌려주는 것은 개수와 화면 모양 숫자뿐(글자·값은 읽어 내보내지 않는다).
  // 조용함 = 진행 중인 요청 없음 + 마지막 요청 신호·화면 모양 변화·적재가 모두 그만큼 전. begin 이면 이 명령의 관찰을 새로 시작한다.
  // 돌려줌: { count: 수 | null(CSS 선택자가 아니라 판단 못 함), quietMs } · 읽지 못하면 null(대화 상자·기본 인증·닫힘·시간 초과).
  async elementProbe(id, selector, { begin = false, timeoutMs = 1000 } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog || tab.basicAuth) return null
    const now = Date.now()
    if (begin || !tab.quiet) tab.quiet = { sig: null, changedAt: now }
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = Promise.resolve()
      .then(() => wc.executeJavaScriptInIsolatedWorld(QUIET_WORLD, [{ code: elementProbeCode(selector) }]))
      .catch(() => null)
    const r = await Promise.race([run, limit]).finally(() => clearTimeout(timer))
    if (!r || typeof r !== 'object' || typeof r.sig !== 'number' || tab.dialog || wc.isDestroyed()) return null
    const q = tab.quiet
    const at = Date.now()
    if (q.sig !== null && q.sig !== r.sig) q.changedAt = at
    q.sig = r.sig
    const busy = tab.netPending.size > 0 || wc.isLoading()
    const last = Math.max(q.changedAt, tab.netAt ?? 0)
    return { count: typeof r.n === 'number' ? r.n : null, quietMs: busy ? 0 : at - last }
  }

  // M10-5: 선택자에 걸린 요소 수와 후보(읽기만). CSS 선택자가 아니거나 못 읽으면 null.
  async candidatesOf(id, selector, { timeoutMs = 1000 } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog || tab.basicAuth) return null
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = Promise.resolve()
      .then(() => wc.executeJavaScriptInIsolatedWorld(QUIET_WORLD, [{ code: candidatesCode(selector) }]))
      .catch(() => null)
    const r = await Promise.race([run, limit]).finally(() => clearTimeout(timer))
    return r && typeof r === 'object' && typeof r.total === 'number' && Array.isArray(r.items) ? r : null
  }

  // M10-5-fix: find role|text|label 이 가리킬 요소 수(읽기만). spec = { kind, value, role?, hasName?, exact? }. 못 읽으면 null.
  async semanticCandidatesOf(id, spec, { timeoutMs = 1000 } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog || tab.basicAuth) return null
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = Promise.resolve()
      .then(() => wc.executeJavaScriptInIsolatedWorld(QUIET_WORLD, [{ code: semanticCode(spec) }]))
      .catch(() => null)
    const r = await Promise.race([run, limit]).finally(() => clearTimeout(timer))
    return r && typeof r === 'object' && typeof r.total === 'number' && Array.isArray(r.items) ? r : null
  }

  // M10-5: find … fill|type 를 엔진에 보내기 직전, 찾는 요소를 기억할 관찰자를 건다(못 걸면 뒤 확인이 { known: false } 가 되어 지금처럼 성공으로 둔다).
  async fillWatchBegin(id, { timeoutMs = 800 } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog || tab.basicAuth) return false
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(false), timeoutMs)))
    const run = Promise.resolve().then(() => wc.executeJavaScriptInIsolatedWorld(QUIET_WORLD, [{ code: fillWatchCode }])).then(() => true, () => false)
    return Promise.race([run, limit]).finally(() => clearTimeout(timer))
  }

  // M10-5: find … fill|type 뒤, 찾은 칸에 글자가 실제로 들어갔는지. 못 읽거나 표지가 없으면 { known: false }.
  async fillCheckOf(id, text, { timeoutMs = 1000 } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog || tab.basicAuth) return { known: false }
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = Promise.resolve()
      .then(() => wc.executeJavaScriptInIsolatedWorld(QUIET_WORLD, [{ code: fillCheckCode(text) }]))
      .catch(() => null)
    const r = await Promise.race([run, limit]).finally(() => clearTimeout(timer))
    return r && typeof r === 'object' && typeof r.known === 'boolean' ? r : { known: false }
  }

  // 모든 프레임의 보이는 비밀번호 칸 수. 못 읽으면(프레임이 이동 중·시간 초과·대화 상자) null.
  async visiblePasswordCount(id, timeoutMs = 300) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog) return null
    let frames
    try {
      frames = wc.mainFrame.framesInSubtree
    } catch {
      return null
    }
    const one = (f) => {
      let timer
      const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
      return Promise.race([f.executeJavaScript(VISIBLE_PROBE).catch(() => null), limit]).finally(() => clearTimeout(timer))
    }
    const all = await Promise.all(frames.map(one))
    if (all.some((r) => !r || typeof r.n !== 'number')) return null
    const key = (f) => `${f.processId}:${f.routingId}`
    const res = new Map(frames.map((f, i) => [key(f), all[i]]))
    // 위에서 아래로: 숨은 프레임·0×0 프레임 속 칸은 세지 않는다(그 안의 프레임도 같이)
    const total = (f, shownSoFar) => {
      const r = res.get(key(f))
      if (!r) return 0
      let sum = shownSoFar ? r.n : 0
      let kids = []
      try {
        kids = f.frames
      } catch {}
      kids.forEach((c, i) => {
        const vis = !r.zero && (r.kids.length === kids.length ? r.kids[i] : true)
        sum += total(c, shownSoFar && vis)
      })
      return sum
    }
    return total(wc.mainFrame, true)
  }

  // 동작 앞: 앞 셈과 시작 때를 잡는다. 대화 상자가 떠 있으면 못 세므로 마지막 셈을 쓴다.
  async loginBegin(id) {
    const tab = this.#tabs.get(id)
    if (!tab) return null
    const count = tab.dialog ? tab.lastVisible : await this.visiblePasswordCount(id)
    const prior = tab.judged // 마지막으로 판정한 뒤 셈
    if (typeof count === 'number') tab.lastVisible = count
    const url = this.urlOf(id)
    if (count === 0 && url) tab.workUrl = url // 로그인 칸이 없는 쪽 = 업무 쪽 주소(풀리기 전 주소)
    // 늦은 풀림(M6-7): 답이 나간 뒤 같은 문서에 칸이 새로 생겼으면, 이 동작은 엔진에 보내지 않고 사람 차례로 연다
    let late = false
    if (!tab.dialog && typeof count === 'number') {
      if (typeof prior === 'number' && countGrew(prior, count) && !this.#blocksCheck(id)) {
        late = true
        this.log?.(`로그인 풀림: newPasswordField (탭 ${id})`)
        this.human.open(id, 'newPasswordField', tab.workUrl || url)
      }
      tab.judged = count
    }
    return { count: typeof count === 'number' ? count : null, t0: Date.now(), url, late }
  }

  // 동작 뒤: 0.5초 동안 50ms 마다 셈을 본다(적재·이동 신호가 오면 바로 한 번 더, 적재가 끝나 조용하면 일찍 멈춤).
  // 풀림 까닭('basicAuth'|'401'|'newPasswordField') 또는 null.
  async loginCheck(id, begin) {
    const tab = this.#tabs.get(id)
    if (!tab || !begin) return null
    const deadline = Date.now() + CHECK_MS
    const started = Date.now()
    let reason = null
    tab.checking = (tab.checking ?? 0) + 1
    try {
      reason = await this.#loginCheckLoop(tab, id, begin, deadline, started)
    } finally {
      tab.checking--
      tab.lastLoginCheckAt = Date.now()
    }
    if (reason) {
      this.log?.(`로그인 풀림: ${reason} (탭 ${id})`)
      if (this.#tabs.has(id)) this.human.open(id, reason, tab.workUrl || begin.url)
    }
    return reason
  }

  async #loginCheckLoop(tab, id, begin, deadline, started) {
    let reason = null
    for (;;) {
      const found = []
      const sig = tab.loginSignals.filter((x) => x.t >= begin.t0).map((x) => x.kind)
      found.push(...sig)
      const readFrom = Date.now()
      const n = tab.dialog ? null : await this.visiblePasswordCount(id)
      if (typeof n === 'number') {
        tab.lastVisible = tab.judged = n
        if (countGrew(begin.count, n)) found.push('newPasswordField')
      }
      reason = pickReason(found)
      if (reason) break
      const wc = tab.view.webContents
      if (!this.#tabs.has(id) || wc.isDestroyed() || tab.dialog) break
      const now = Date.now()
      if (now >= deadline) break
      // 조용함으로 멈추려면 마지막 신호 뒤에 시작해 읽어 낸 셈이 있어야 한다. 탐침이 한도에 걸려 못 읽었으면(M8-7: 바쁜 곁 앱·프레임 문서 교체 중) 다시 읽는다.
      const readAfterSignal = typeof n === 'number' && readFrom >= tab.lastSignalAt
      if (readAfterSignal && now - started >= QUIET_MIN_MS && !wc.isLoading() && now - tab.lastSignalAt >= QUIET_GAP_MS) break
      await Promise.race([wait(Math.min(POLL_MS, deadline - now)), new Promise((r) => (tab.wake = r))])
      tab.wake = null
    }
    return reason
  }

  // 기본 인증(M6-4): 요구가 오면 앞 콜백은 취소하고 새 것을 잡는다. 글자(아이디·비밀번호)는 사람이 넣을 때 잡아 둔 콜백으로만 가고 어디에도 남기지 않는다.
  #holdBasicAuth(tab, details, authInfo, callback) {
    if (tab.basicAuth) this.#cancelAuth(tab)
    let origin = ''
    try {
      origin = new URL(String(details?.url ?? '')).origin
    } catch {
      origin = `${authInfo?.host ?? ''}:${authInfo?.port ?? ''}`
    }
    let url = ''
    try {
      const u = new URL(String(details?.url ?? ''))
      u.username = ''
      u.password = ''
      url = u.href
    } catch {}
    tab.basicAuth = { callback, origin, url, realm: String(authInfo?.realm ?? '').slice(0, 60) }
    tab.onAuth?.()
    this.log(`기본 인증 요구 (탭 ${tab.id})`)
    this.human.open(tab.id, 'basicAuth', tab.workUrl || this.urlOf(tab.id))
    const turn = this.human.turnOf(tab.id)
    if (turn) turn.note = null
    this.layout()
    this.#changed()
  }

  #cancelAuth(tab) {
    const a = tab.basicAuth
    tab.basicAuth = null
    if (!a) return
    try {
      a.callback() // 인자 없이 부르면 요구를 취소한다(그 쪽은 401 로 끝남)
    } catch {}
  }

  // 사람이 탭 줄에서 "넣기"(main 이 탭 줄 화면에서 온 신호만 넘긴다). 글자는 콜백으로만 가고 여기 남지 않는다.
  basicAuthSubmit(id, username, password) {
    const tab = this.#tabs.get(id)
    const a = tab?.basicAuth
    if (!a) return false
    tab.basicAuth = null
    tab.authSubmitted = true
    const turn = this.human.turnOf(id)
    if (turn) turn.note = null
    try {
      a.callback(String(username ?? ''), String(password ?? ''))
    } catch {}
    this.#changed()
    return true
  }

  basicAuthCancel(id) {
    const tab = this.#tabs.get(id)
    if (!tab?.basicAuth) return false
    this.#cancelAuth(tab)
    const turn = this.human.turnOf(id)
    if (turn) turn.note = null
    this.#changed()
    return true
  }

  // 탭 줄 화면(앱 화면)을 알려 준다: 시험 도우미가 기본 인증 입력 칸을 채울 때만 쓴다
  setBar(wc) {
    this.bar = wc
  }

  // 시험 도우미(시험 모드에서만 commands 가 부른다): 탭 줄의 기본 인증 입력 칸 채우기·넣기·취소
  async #helperBar(id, selector, text) {
    const tab = this.#tabs.get(id)
    const bar = this.bar
    const a = tab?.basicAuth
    if (!a || !bar || bar.isDestroyed()) return false
    // M7-10(리뷰 must 8): 그 탭이 지금 보이는 탭이고, 처음 확인한 인증 요청이 그대로이고, 그 쪽이 127.0.0.1 계열일 때만.
    if (this.activeId !== id || !isLocalOrigin(a.url || a.origin)) return false
    if (tab.helperAuth && tab.helperAuth !== a) {
      // 다른 인증 요청으로 바뀜: 앞 요청에 넣던 글자를 지우고 이번 호출도 받지 않는다
      tab.helperAuth = null
      await this.#clearBarFields()
      return false
    }
    tab.helperAuth = a
    const same = () => tab.basicAuth === a && this.activeId === id && !bar.isDestroyed()
    if (selector === '#mab-basic-user' || selector === '#mab-basic-pass') {
      return bar.executeJavaScript(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.value = ${JSON.stringify(String(text))}; return true })()`).catch(() => false)
    }
    if (selector === '#mab-basic-cancel') {
      await this.#clearBarFields()
      tab.helperAuth = null
      return same() ? this.basicAuthCancel(id) : false
    }
    const v = await bar.executeJavaScript(`[document.querySelector('#mab-basic-user')?.value ?? '', document.querySelector('#mab-basic-pass')?.value ?? '']`).catch(() => null)
    await this.#clearBarFields()
    if (!same()) {
      tab.helperAuth = null
      return false
    }
    tab.helperAuth = null
    return Array.isArray(v) ? this.basicAuthSubmit(id, v[0], v[1]) : false
  }

  async #clearBarFields() {
    if (this.bar && !this.bar.isDestroyed()) await this.bar.executeJavaScript(`for (const i of ['#mab-basic-user', '#mab-basic-pass']) { const e = document.querySelector(i); if (e) e.value = '' }`).catch(() => {})
  }

  // 기본 인증을 기다리는 탭의 읽기를 앱이 직접 답한다(M6-7): 지금 열려 있는 쪽(요구한 쪽은 아직 안 열림) 기준.
  async countOf(id, selector, timeoutMs = 2000) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed()) return null
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = wc.mainFrame.executeJavaScript(`(() => { try { return document.querySelectorAll(${JSON.stringify(String(selector))}).length } catch { return null } })()`).catch(() => null)
    return Promise.race([run, limit]).finally(() => clearTimeout(timer))
  }

  // 그 탭 웹 화면만 PNG 로 찍어 준다(탭 줄은 안 찍힘). 못 찍으면 null.
  // 창이 숨겨져 있으면 capturePage 가 실패하므로, 그때는 엔진이 쓰는 것과 같은 길(탭 디버거의 Page.captureScreenshot)로 찍는다.
  async captureOf(id, timeoutMs = 4000) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed()) return null
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const viaDebugger = async () => {
      const dbg = wc.debugger
      const mine = !dbg.isAttached()
      try {
        if (mine) dbg.attach('1.3')
        const r = await dbg.sendCommand('Page.captureScreenshot', { format: 'png' })
        return r?.data ? Buffer.from(r.data, 'base64') : null
      } catch {
        return null
      } finally {
        if (mine) try { dbg.detach() } catch {}
      }
    }
    const shot = wc.capturePage().then((img) => (img.isEmpty() ? null : img.toPNG())).catch(() => null).then((png) => png ?? viaDebugger())
    return Promise.race([shot, limit]).finally(() => clearTimeout(timer))
  }

  // M11-2(G24): 초점 칸 안 글 전체 선택(편집 명령 selectAll). 엔진이 보낸 Meta+a 키가 맥에서 전체 선택을 못 할 때 뒤에 거는 보조. 글자를 넣지도 읽지도 않는다.
  async selectAllOf(id) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed()) return false
    try { wc.selectAll(); return true } catch { return false }
  }

  // M11-2(G25): <select> 의 항목 목록(순번·값·글)을 읽는다. 격리된 세계에서 읽기만 한다(쪽 DOM 을 바꾸지 않음).
  // <select> 요소만 읽는다: <input> 의 value 나 다른 요소는 읽지 않는다(null). 항목은 앞 limit 개만 담고 전체 수(total)를 함께 준다.
  // 선택자는 CSS(주 문서, 열린 shadow 는 안 봄). 못 읽거나 select 가 아니거나 여러 개 걸리면 null.
  async selectOptionsOf(id, selector, { limit = 30, timeoutMs = 2000, at = null } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog || tab.basicAuth) return null
    const code = `((sel, lim, at) => { try {
      const all = document.querySelectorAll(sel)
      if (all.length !== 1) return { n: all.length }
      const el = all[0]
      if (!(el instanceof HTMLSelectElement)) return { n: 1, notSelect: true }
      const opts = Array.from(el.options)
      return { n: 1, multiple: el.multiple, selectedIndex: el.selectedIndex, total: opts.length, items: opts.slice(0, lim).map((o, i) => ({ i, value: o.value, text: (o.text || '').trim().slice(0, 2000), disabled: o.disabled })),
        at: Number.isInteger(at) && at >= 0 && at < opts.length ? { i: at, value: opts[at].value, text: (opts[at].text || '').trim().slice(0, 2000), disabled: opts[at].disabled, dup: opts.filter((o) => o.value === opts[at].value).length } : null }
    } catch { return null } })(${JSON.stringify(String(selector))}, ${Number(limit)}, ${Number.isInteger(at) ? at : 'null'})`
    let timer
    const lim = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = Promise.resolve().then(() => wc.executeJavaScriptInIsolatedWorld(QUIET_WORLD, [{ code }])).catch(() => null)
    const r = await Promise.race([run, lim]).finally(() => clearTimeout(timer))
    return r && typeof r === 'object' && !wc.isDestroyed() ? r : null
  }

  // M11-2(G44): 화면 한 구석(clip: x,y,width,height, CSS 픽셀, 지금 보이는 화면 기준)만 PNG 로. 탭 디버거의 Page.captureScreenshot 의 clip 을 쓴다(창을 앞으로 올리지 않음).
  // 돌려줌: { png } | { out: { w, h } }(화면 밖: 지금 화면 크기) | null(못 찍음).
  async clipCaptureOf(id, clip, timeoutMs = 5000) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog || tab.basicAuth) return null
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = async () => {
      const dbg = wc.debugger
      const mine = !dbg.isAttached()
      try {
        if (mine) dbg.attach('1.3')
        const lm = await dbg.sendCommand('Page.getLayoutMetrics')
        const v = lm?.cssVisualViewport ?? lm?.visualViewport
        const w = Math.floor(v?.clientWidth ?? 0)
        const h = Math.floor(v?.clientHeight ?? 0)
        if (!(w > 0 && h > 0)) return null
        if (clip.x + clip.width > w + 0.5 || clip.y + clip.height > h + 0.5) return { out: { w, h } }
        const sx = Number(v.pageX ?? 0)
        const sy = Number(v.pageY ?? 0)
        // 화면 좌표 → 쪽 좌표(스크롤 위치를 더한다): captureScreenshot 의 clip 은 쪽 기준이다
        const r = await dbg.sendCommand('Page.captureScreenshot', { format: 'png', clip: { x: clip.x + sx, y: clip.y + sy, width: clip.width, height: clip.height, scale: 1 }, captureBeyondViewport: false })
        return r?.data ? { png: Buffer.from(r.data, 'base64') } : null
      } catch {
        return null
      } finally {
        if (mine) try { dbg.detach() } catch {}
      }
    }
    return Promise.race([run(), limit]).finally(() => clearTimeout(timer))
  }

  // M10-3(D-16 A): 화면 안 판정에 쓸 읽기 전용 정보. 탭 디버거로 읽기만 한다(쪽 스크립트·표지 속성·스크롤 옮기기 없음).
  // 돌려주는 것: 문서마다 { scrollY, vh, pageH, nodes: [{ role, name, top, bottom }](접근성 트리 앞순서), kids: [칸 문서 | null] }.
  // kids 는 그 문서 안 iframe 요소를 DOM 순서로 담고, 다른 프로세스 칸은 null(읽지 못함 → 자르지 않음). 못 읽으면 null.
  async viewInfoOf(id, timeoutMs = 4000) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!wc || wc.isDestroyed() || tab.basicAuth) return null
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = async () => {
      const dbg = wc.debugger
      const mine = !dbg.isAttached()
      try {
        if (mine) dbg.attach('1.3')
        const [lm, snap] = await Promise.all([dbg.sendCommand('Page.getLayoutMetrics'), dbg.sendCommand('DOMSnapshot.captureSnapshot', { computedStyles: [] })])
        if (!snap || !Array.isArray(snap.documents)) return null
        const lay = lm?.cssLayoutViewport ?? lm?.layoutViewport
        const vis = lm?.cssVisualViewport ?? lm?.visualViewport
        const size = lm?.cssContentSize ?? lm?.contentSize
        const s = (k) => (k >= 0 ? String(snap.strings[k] ?? '') : '')
        // DOMSnapshot 의 좌표는 기기 픽셀(레티나 2배)이라 CSS 픽셀로 나눈다. 비율은 문서 너비(기기 픽셀) ÷ 쪽 너비(CSS 픽셀)로 읽고, 못 읽으면 1.
        const cssW = size?.width ?? lay?.clientWidth
        const rawW = Number(snap.documents[0]?.contentWidth)
        const dpr = cssW > 0 && rawW > 0 ? Math.max(1, Math.round((rawW / cssW) * 4) / 4) : 1
        const build = async (di, vh, vw) => {
          const d = snap.documents[di]
          const nd = d?.nodes
          if (!d || !nd || !Array.isArray(nd.backendNodeId) || !Array.isArray(d.layout?.nodeIndex)) return null
          const boxOf = new Map() // backendNodeId → [위, 아래, 왼쪽, 오른쪽](문서 좌표, CSS 픽셀)
          d.layout.nodeIndex.forEach((ni, k) => {
            const b = d.layout.bounds?.[k]
            const bid = nd.backendNodeId[ni]
            if (Array.isArray(b) && b.length >= 4 && bid != null) boxOf.set(bid, [b[1] / dpr, (b[1] + b[3]) / dpr, b[0] / dpr, (b[0] + b[2]) / dpr])
          })
          // M10-4: 다시 쓸 선택자(loc=)용. 읽기만 하고 href·id·name·type 네 속성만 꺼낸다(value 등 나머지 속성은 밖으로 내지 않는다).
          // 쪽 전체(화면 밖·숨은 요소 포함)에서 같은 href 의 a·같은 id·같은 태그+name 이 몇 개인지 센다(받는 쪽 CSS 가 찾는 범위와 같다).
          const domOf = new Map() // backendNodeId → { tag, href?, id?, name?, type? }
          const cnt = { hrefs: new Map(), ids: new Map(), names: new Map() }
          const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1)
          for (let ni = 0; ni < nd.nodeName.length; ni++) {
            const at = nd.attributes?.[ni] ?? []
            if (!Array.isArray(at)) continue
            const tag = s(nd.nodeName[ni]).toLowerCase()
            const o = { tag }
            for (let k = 0; k + 1 < at.length; k += 2) {
              const an = s(at[k]).toLowerCase()
              if (an === 'href' || an === 'id' || an === 'name' || an === 'type') o[an] = s(at[k + 1])
            }
            if (o.href !== undefined && tag === 'a') bump(cnt.hrefs, o.href)
            if (o.id) bump(cnt.ids, o.id)
            if (o.name) bump(cnt.names, `${tag}\u0000${o.name}`)
            if (nd.backendNodeId[ni] != null) domOf.set(nd.backendNodeId[ni], o)
          }
          const cd = new Map()
          const cdi = nd.contentDocumentIndex
          if (cdi && Array.isArray(cdi.index)) cdi.index.forEach((ni, k) => cd.set(ni, cdi.value[k]))
          // iframe 요소를 DOM 순서로(이 문서 안, 칸 안 칸은 그 칸 문서에서)
          const kids = []
          for (let ni = 0; ni < nd.nodeName.length; ni++) {
            if (s(nd.nodeName[ni]).toLowerCase() !== 'iframe' && s(nd.nodeName[ni]).toLowerCase() !== 'frame') continue
            const sub = cd.get(ni)
            const box = boxOf.get(nd.backendNodeId[ni])
            kids.push(sub === undefined || !box ? null : await build(sub, box[1] - box[0], box[3] - box[2]))
          }
          let ax = null
          try {
            ax = await dbg.sendCommand('Accessibility.getFullAXTree', di === 0 ? {} : { frameId: s(d.frameId) })
          } catch {
            return null
          }
          if (!ax || !Array.isArray(ax.nodes)) return null
          const byId = new Map(ax.nodes.map((n) => [n.nodeId, n]))
          const nodes = []
          const seen = new Set()
          const walk = (n) => {
            if (!n || seen.has(n.nodeId)) return
            seen.add(n.nodeId)
            if (!n.ignored) {
              const b = n.backendDOMNodeId != null ? boxOf.get(n.backendDOMNodeId) : null
              nodes.push({ role: String(n.role?.value ?? ''), name: String(n.name?.value ?? ''), top: b ? b[0] : null, bottom: b ? b[1] : null, left: b ? b[2] : null, right: b ? b[3] : null, dom: n.backendDOMNodeId != null ? (domOf.get(n.backendDOMNodeId) ?? null) : null })
            }
            for (const c of n.childIds ?? []) walk(byId.get(c))
          }
          for (const n of ax.nodes) if (!n.parentId) walk(n)
          // DOMSnapshot 의 쪽 크기·스크롤은 기기 픽셀(레티나 2배)이라 위 좌표와 같이 CSS 픽셀로 나눈다(칸 문서는 아래에서 덮어쓰지 않으므로 여기서 맞춘다)
          return { scrollY: Number(d.scrollOffsetY ?? 0) / dpr, scrollX: Number(d.scrollOffsetX ?? 0) / dpr, vh: vh ?? 0, vw: vw ?? 0, pageH: Number(d.contentHeight ?? 0) / dpr, nodes, kids, count: cnt }
        }
        const main = await build(0, lay?.clientHeight, lay?.clientWidth)
        if (main && lm) {
          if (vis && Number.isFinite(vis.pageY)) main.scrollY = vis.pageY
          if (vis && Number.isFinite(vis.pageX)) main.scrollX = vis.pageX
          if (size && Number.isFinite(size.height)) main.pageH = size.height
        }
        return main
      } catch {
        return null
      } finally {
        if (mine) try { dbg.detach() } catch {}
      }
    }
    return Promise.race([run(), limit]).finally(() => clearTimeout(timer))
  }

  // M10-7(must 4): `frame @eN` 으로 고른 칸 문서 안에서 CSS 선택자에 맞는 요소 수. 엔진의 get count 는 고른 칸을 따르지 않고 주 문서를 세므로(2026-12-09 확인) 탭 디버거의 DOM 읽기로 센다(쪽 DOM·스크립트 불변).
  // ent: 앱이 기억한 칸 { path(칸 쪽 차례), cnts(그 칸 쪽 iframe 수) }. 돌려주는 것: 수(정수), CSS 가 아니면 { css: false }, 칸을 못 찾음·못 읽음·짝이 안 맞음이면 null.
  async frameCountOf(id, ent, selector, timeoutMs = 4000) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!wc || wc.isDestroyed() || tab.basicAuth || !ent || !Array.isArray(ent.path) || !Array.isArray(ent.cnts) || ent.cnts.length !== ent.path.length) return null
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = async () => {
      const dbg = wc.debugger
      const mine = !dbg.isAttached()
      try {
        if (mine) dbg.attach('1.3')
        const { root } = await dbg.sendCommand('DOM.getDocument', { depth: -1, pierce: true })
        const iframesOf = (doc) => {
          const out = []
          const walk = (n) => {
            for (const c of [...(n.shadowRoots ?? []), ...(n.children ?? [])]) {
              const nm = String(c.nodeName ?? '').toLowerCase()
              if (nm === 'iframe' || nm === 'frame') out.push(c)
              else walk(c)
            }
          }
          walk(doc)
          return out
        }
        let doc = root
        for (let d = 0; d < ent.path.length; d++) {
          const ifs = iframesOf(doc)
          if (ifs.length !== ent.cnts[d]) return null
          doc = ifs[ent.path[d]]?.contentDocument
          if (!doc) return null
        }
        try {
          const q = await dbg.sendCommand('DOM.querySelectorAll', { nodeId: doc.nodeId, selector: String(selector) })
          return Array.isArray(q?.nodeIds) ? q.nodeIds.length : null
        } catch {
          return { css: false }
        }
      } catch {
        return null
      } finally {
        if (mine) try { dbg.detach() } catch {}
      }
    }
    return Promise.race([run(), limit]).finally(() => clearTimeout(timer))
  }

  // 기본 인증 요구가 걸려 있는 탭의 요구한 주소·출처(없으면 null). 이 동안 엔진은 그 탭에 붙지 못하므로 읽기는 앱이 직접 답한다(M6-4).
  basicAuthOf(id) {
    const a = this.#tabs.get(id)?.basicAuth
    return a ? { url: a.url || a.origin, origin: a.origin, realm: a.realm } : null
  }

  // 사람 차례(M6-3)
  humanTurnOf(id) {
    return this.human.turnOf(id)
  }

  // 에이전트가 넘기기·되찾기(M7-5)
  humanHandoff(id, note) {
    if (!this.#tabs.has(id)) return false
    return this.human.open(id, 'handoff', this.urlOf(id) || '', note)
  }

  // 되찾기(M7-10, 리뷰 must 11): handoff 중 아직 알리지 않은 늦은 풀림(보이는 비밀번호 칸이 새로 생김)을 풀기 전에 센다.
  // 늘었으면 까닭을 로그인 꼴로 올리고 되찾지 못하게 한다(takeover 가 차례를 먼저 지워 기준값을 새로 잡으면 이 늘어남이 사라진다).
  async humanTakeover(id) {
    const tab = this.#tabs.get(id)
    if (tab && this.human.turnOf(id)?.reason === 'handoff') {
      // 확인할 수 없으면(대화 상자가 떠 있어 쪽을 못 읽음) 되찾지 않는다(M7-13 must 10)
      if (tab.dialog) return { released: false, refused: true, reason: 'unreadable' }
      // 아직 처리하지 않은 로그인 신호(마지막 동작 뒤 검사가 끝난 뒤에 온 401·기본 인증)를 먼저 반영해 사람 차례 까닭을 올린다
      const since = tab.lastLoginCheckAt ?? 0
      const sig = pickReason((tab.loginSignals ?? []).filter((x) => x.t >= since).map((x) => x.kind))
      if (sig) {
        this.log?.(`로그인 풀림: ${sig} (탭 ${id}, 되찾기 앞)`)
        this.human.open(id, sig, tab.workUrl || this.urlOf(id))
        return { released: false, refused: true, reason: sig }
      }
      const n = await this.visiblePasswordCount(id, 800)
      const prior = typeof tab.judged === 'number' ? tab.judged : tab.lastVisible
      if (typeof n !== 'number') return { released: false, refused: true, reason: 'unreadable' }
      if (typeof prior === 'number' && countGrew(prior, n)) {
        tab.lastVisible = tab.judged = n
        this.log?.(`로그인 풀림: newPasswordField (탭 ${id}, 되찾기 앞)`)
        this.human.open(id, 'newPasswordField', tab.workUrl || this.urlOf(id))
        return { released: false, refused: true, reason: 'newPasswordField' }
      }
      if (this.human.turnOf(id)?.reason !== 'handoff') return { released: false, refused: true, reason: this.human.turnOf(id)?.reason ?? null }
    }
    return this.human.takeover(id)
  }

  waitHuman(id, timeoutMs) {
    return this.human.wait(id, timeoutMs)
  }

  // 기본 인증 글자가 아직 안 들어갔으면 풀지 않는다("그대로 넘기기"는 요구를 취소하고 푼다). 넣은 뒤라면 그 쪽 적재가 끝날 때까지 잠깐 기다린 다음 센다.
  async humanDone(id, opts) {
    const tab = this.#tabs.get(id)
    if (tab?.basicAuth) {
      if (!opts?.force) {
        const turn = this.human.turnOf(id)
        if (turn) {
          turn.note = BAND_NOTE_AUTH
          this.#changed()
        }
        return { released: false, remaining: null, basicAuth: true }
      }
      this.#cancelAuth(tab)
      // 요구를 취소하면 그 쪽은 401 로 끝난다: 그 응답이 "풀림 신호"로 남아 사람 차례를 다시 열지 않게 적재가 끝나기를 잠깐 기다린 뒤 푼다(M6-7).
      const wc = tab.view.webContents
      for (let i = 0; i < 30 && !wc.isDestroyed() && wc.isLoading(); i++) await wait(100)
      await wait(150)
    }
    if (tab?.authSubmitted) {
      tab.authSubmitted = false
      const wc = tab.view.webContents
      for (let i = 0; i < 50 && !wc.isDestroyed() && wc.isLoading() && !tab.basicAuth; i++) await wait(100)
      if (tab.basicAuth && !opts?.force) return { released: false, remaining: null, basicAuth: true }
    }
    return this.human.done(id, opts)
  }

  // 띠가 있으면 탭 줄이 그만큼 늘어난다(지금 탭이 사람 차례일 때만)
  barHeight() {
    return TAB_BAR_HEIGHT + (this.activeId && this.human.turnOf(this.activeId) ? BAND_HEIGHT : 0)
  }

  // 지금 탭만 바꾼다(창 앞으로·알림은 main 이 한다)
  activateQuiet(id) {
    if (this.#tabs.has(id)) this.activeId = id
  }

  // 다리가 디버거를 붙일 때 Page.enable 을 해 두므로, 같은 디버거의 신호로 대화 상자가 떴는지 안다(D-07 A).
  #watchDialogs(tab) {
    const dbg = tab.view.webContents.debugger
    dbg.on('message', (_e, method, params) => {
      if (method === 'Page.javascriptDialogOpening') {
        tab.dialog = { type: params?.type ?? 'alert', message: String(params?.message ?? '').slice(0, DIALOG_RAW_MAX) }
        tab.onDialog?.()
      }
      else if (method === 'Page.javascriptDialogClosed' || method === 'Page.frameNavigated' && !params?.frame?.parentId) {
        // 디버거로 푼 대화 상자는 Electron 이 그려 둔 창 위 상자를 닫지 않는다(M2 리허설: 주인 화면에 남음). 닫으라고 알린다.
        if (method === 'Page.javascriptDialogClosed' && tab.dialog) tab.view.webContents.emit('-cancel-dialogs')
        if (tab.dialog) tab.waitEndedAt = Date.now()
        tab.dialog = null
        this.#dialogGone(tab)
      }
    })
  }

  // M11-4(G5): 쪽의 prompt() 는 탭 미리 읽기 스크립트가 앱에 동기로 묻는다(쪽이 멈춘다). 다른 대화 상자처럼 tab.dialog 에 type prompt·문구·기본값을 두고,
  // 에이전트의 dialog accept [글] | dismiss 가 오면 그 값(글 없으면 기본값 | null)을 돌려준다. 넣은 글은 이 함수 밖 어디에도 남기지 않는다.
  #watchPrompts(tab) {
    const wc = tab.view.webContents
    wc.ipc?.on?.('mab:prompt', (event, message, defaultValue) => {
      if (tab.dialog || tab.promptPending || event.senderFrame !== wc.mainFrame) { event.returnValue = null; return }
      const def = String(defaultValue ?? '').slice(0, 2000) // 쪽에 돌려줄 값(기존 약속: 2000자 한도). 자르기는 앱 쪽에서 한다(탭 미리 읽기는 원본을 넘김, M11-7 must 4)
      const shownDef = String(defaultValue ?? '').slice(0, DIALOG_RAW_MAX) // 보이는 글은 넉넉히만 읽고 300자 자르기는 commands 가 관문 뒤에(M11-7 must 4)
      let timer = null
      const settle = (value) => {
        clearTimeout(timer)
        if (tab.promptPending?.settle === settle) tab.promptPending = null
        if (tab.dialog) tab.waitEndedAt = Date.now()
        tab.dialog = null
        this.#dialogGone(tab)
        event.returnValue = value
      }
      timer = setTimeout(() => settle(null), PROMPT_TIMEOUT_MS)
      tab.promptPending = { settle, def }
      tab.dialog = { type: 'prompt', message: String(message ?? '').slice(0, DIALOG_RAW_MAX), ...(shownDef ? { defaultPrompt: shownDef } : {}) }
      tab.onDialog?.()
      this.#changed()
    })
  }

  // 다리가 붙을 때까지 기다린다(새 창으로 막 생긴 탭에 곧바로 명령이 와도 되게). 없는 탭이면 false.
  async whenReady(id, timeoutMs = 15_000) {
    const tab = this.#tabs.get(id)
    if (!tab) return false
    await Promise.race([tab.ready, new Promise((r) => setTimeout(r, timeoutMs))])
    return !!tab.endpoint
  }

  // 대화 상자 풀기는 엔진을 거치지 않고 그 탭 디버거에 바로 보낸다: 엔진은 대화 상자가 뜬 쪽에 새로 붙지 못한다(M2-4 리뷰).
  async handleDialog(id, accept, promptText) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (tab?.promptPending && wc && !wc.isDestroyed()) {
      // 앱이 붙들고 있는 prompt: 디버거를 거치지 않고 멈춘 쪽에 값을 돌려준다
      const { settle, def } = tab.promptPending
      settle(accept ? (promptText === undefined ? def : String(promptText)) : null)
      this.#changed()
      return true
    }
    if (!tab?.dialog || !wc || wc.isDestroyed() || !wc.debugger.isAttached()) return false
    await wc.debugger.sendCommand('Page.handleJavaScriptDialog', { accept, ...(promptText === undefined ? {} : { promptText }) })
    if (tab.dialog) tab.waitEndedAt = Date.now()
    tab.dialog = null
    this.#dialogGone(tab)
    return true
  }

  // ── 파일 고르기 가로채기(M11-3, G9) ──
  // 쪽에 닿는 에이전트 명령이 도는 동안 탭 디버거의 Page.setInterceptFileChooserDialog 를 켠다(운영체제 파일 창이 뜨지 않고 Page.fileChooserOpened 만 온다).
  // 명령이 끝나 겹친 명령이 없으면 끈다: 사람이 앱 창에서 직접 누르는 올리기 단추는 평소처럼 운영체제 창이 뜬다.
  // 겹친 명령이 동시에 begin 해도 켜기 약속(promise) 하나를 나눠 쓴다(켜기·리스너가 두 번 붙지 않게).
  // 켤 수 없으면 던진다(창이 뜰 수 있는 채로 에이전트 명령을 보내지 않으려고).
  // 한계(M11-3-fix, 못 한 것): 명령이 끝난 뒤 쪽이 setTimeout 으로 늦게 input.click() 하는 경우를 위해 끝난 뒤 5초 더 켜 두면(사람 입력이 오면 끄는 꼴),
  // 켠 채 문서 이동(open·링크 click)이 일어난 탭에서 이동 뒤 읽기(비밀번호 칸 훑기·영수증)가 끝내 안 돌아오는 멈춤이 났다(tests/logout-detect 의 open). 원인을 못 찾아 켜 두기는 하지 않는다.
  async chooserBegin(id, { timeoutMs = 3000 } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || !wc.debugger.isAttached()) throw new Error('탭 디버거가 붙어 있지 않습니다')
    const dbg = wc.debugger
    let st = tab.chooser
    if (!st) {
      st = tab.chooser = { n: 0, events: [], on: null, enabled: false, enabling: null }
      st.on = (_e, method, params) => {
        if (method === 'Page.fileChooserOpened' && Number.isInteger(params?.backendNodeId)) st.events.push({ backendNodeId: params.backendNodeId, mode: String(params.mode ?? ''), claimed: false })
      }
    }
    st.n++ // 켜기를 기다리는 동안에도 셈에 넣는다
    try {
      if (!st.enabled) {
        if (!st.enabling) {
          st.enabling = (async () => {
            await Promise.race([dbg.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true }), new Promise((_r, rej) => setTimeout(() => rej(new Error('intercept timeout')), timeoutMs))])
            dbg.on('message', st.on)
            st.enabled = true
          })().finally(() => { st.enabling = null })
        }
        await st.enabling
      }
    } catch (e) {
      st.n = Math.max(0, st.n - 1)
      // 늦게 도착한 켜기가 켠 채 남지 않게, 우리가 쥔 겹침이 없으면 끄기를 뒤따라 보낸다(답은 기다리지 않음)
      if (st.n === 0 && !st.enabled && !wc.isDestroyed() && dbg.isAttached()) dbg.sendCommand('Page.setInterceptFileChooserDialog', { enabled: false }).catch(() => {})
      throw e
    }
    return { mark: st.events.length }
  }

  // 겹친 명령이 모두 끝나면 끈다. 막 누른 뒤 신호가 늦게 오는 것을 잠깐(80ms) 기다려, 이 명령 동안 열린 고르기 목록(pick 이 가져간 것 빼고)을 돌려준다.
  async chooserEnd(id, tok, settleMs = 80) {
    const tab = this.#tabs.get(id)
    const st = tab?.chooser
    if (!st || !tok) return []
    if (settleMs > 0) await new Promise((r) => setTimeout(r, settleMs))
    const opened = st.events.slice(tok.mark).filter((e) => !e.claimed)
    await this.#chooserDrop(tab)
    return opened
  }

  // 겹침 셈을 하나 내리고, 0 이 되면 가로채기를 끈다(끄기는 답을 기다리지 않는다)
  async #chooserDrop(tab) {
    const st = tab?.chooser
    if (!st) return
    if (--st.n <= 0) {
      st.n = 0
      st.events.length = 0
      st.held = false
      if (st.enabling) await st.enabling.catch(() => {}) // 켜는 중이면 끝난 뒤 끈다(켠 채 남지 않게)
      if (st.enabled && st.n === 0) {
        st.enabled = false
        const wc = tab.view.webContents
        if (!wc.isDestroyed()) {
          wc.debugger.removeListener('message', st.on)
          // 끄기는 답을 기다리지 않는다(쪽이 멈춰 있어도 명령 마감을 늦추지 않음). 디버거는 보낸 순서대로 처리하므로 다음 켜기보다 먼저 간다.
          if (wc.debugger.isAttached()) wc.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: false }).catch(() => {})
        }
      }
    }
  }

  // M11-7(9): 대화 상자를 연 명령이 끝났는데 그 탭에 대화 상자가 떠 있으면, 가로채기를 끄지 않고 이어 둔다(대화 상자가 뜬 쪽은 렌더러가 멈춰 있어 새 켜기 답이 안 온다).
  // 이어 둔 셈은 dialog 명령이 chooserAdopt 로 넘겨받아 끝날 때 끄고, 그 전에 대화 상자가 다른 길(쪽 타이머·이동·닫힘)로 사라지면 #dialogGone 이 끈다.
  // 돌려줌: 이 명령 동안 열린 고르기 목록(chooserEnd 와 같음). 이미 이어 둔 것이 있으면 이 명령 몫만 내린다.
  async chooserHold(id, tok) {
    const tab = this.#tabs.get(id)
    const st = tab?.chooser
    if (!st || !tok) return []
    const opened = st.events.slice(tok.mark).filter((e) => !e.claimed)
    if (st.held || !tab.dialog || !st.enabled) { await this.#chooserDrop(tab); return opened }
    st.held = true // 이 명령의 셈을 내리지 않고 대화 상자에 맡긴다
    return opened
  }
  // 이어 둔 셈을 dialog 명령이 넘겨받는다(켜기를 다시 보내지 않음). 이어 둔 것이 없으면 null.
  chooserAdopt(id) {
    const st = this.#tabs.get(id)?.chooser
    if (!st?.held || !st.enabled) return null
    st.held = false
    return { mark: st.events.length }
  }
  // 대화 상자가 명령 밖에서 사라졌다: 이어 둔 셈이 있으면 내린다
  #dialogGone(tab) {
    if (tab.chooser?.held) {
      tab.chooser.held = false
      this.#chooserDrop(tab).catch(() => {})
    }
  }

  // 누른 뒤 고르기 신호가 올 때까지 기다린다(없으면 null)
  async chooserWait(id, tok, ms = 3000) {
    const st = this.#tabs.get(id)?.chooser
    if (!st || !tok) return null
    const end = Date.now() + ms
    while (Date.now() < end) {
      const e = st.events.slice(tok.mark).filter((x) => !x.claimed)
      if (e.length) { e[e.length - 1].claimed = true; return e[e.length - 1] } // pick 이 가져간 신호는 겹친 다른 명령이 no_file 로 오인하지 않는다
      await new Promise((r) => setTimeout(r, 30))
    }
    return null
  }

  // 가로챈 input 에 정한 파일(절대 경로)을 넣는다. 넣으면 쪽의 input·change 이벤트가 난다.
  async chooserFill(id, ev, files) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed() || !wc.debugger.isAttached()) return false
    try {
      await wc.debugger.sendCommand('DOM.setFileInputFiles', { files, backendNodeId: ev.backendNodeId })
      return true
    } catch {
      return false
    }
  }

  // ── 로그인한 탭(D-18) ──
  // 정의 넷(비밀번호 칸이 있었던 적, 로그인 꼴 사람 차례, 로그인 사이트를 연 적, 탐침 실패) 가운데 하나라도 겪으면 그 탭은 닫힐 때까지 풀리지 않는다.
  setLoginSites(sites) {
    this.loginSites = sites
    for (const tab of this.#tabs.values()) this.#siteCheck(tab)
  }
  markStrict(id, why) {
    const tab = this.#tabs.get(id)
    if (tab && why === 'password') tab.sawPassword = true // M9-5: 까닭이 먼저 다른 것이어도 비밀번호 칸이 있었던 적은 따로 남긴다(판정은 그대로)
    if (!tab || tab.strict) return false
    tab.strict = String(why)
    this.log?.(`로그인한 탭: ${id} (까닭 ${tab.strict})`) // 까닭 낱말만(주소·값 없음)
    this.#changed()
    return true
  }
  // 대화 상자가 뜨기 직전 마지막 성공 탐침({ count })(M11-7 must 3). 본 문서 세대가 그때와 다르거나 읽은 적이 없으면 null(모름).
  dialogProbeOf(id) {
    const tab = this.#tabs.get(id)
    const p = tab?.probeOk
    return p && p.gen === tab.mainDocGen ? { count: p.count } : null
  }
  // 주 문서 이동이 아직 끝나지 않았나(M8-2): 부속 적재만 남았으면 false
  mainNavigatingOf(id) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    return !!tab && !!wc && !wc.isDestroyed() && tab.mainNav === true && wc.isLoading()
  }
  navStartCountOf(id) {
    return this.#tabs.get(id)?.navStartCount ?? 0
  }
  leaveBlockCountOf(id) {
    return this.#tabs.get(id)?.leaveBlocks ?? 0
  }
  commitCountOf(id) {
    return this.#tabs.get(id)?.commitCount ?? 0
  }
  docGenOf(id) {
    return this.#tabs.get(id)?.docGen ?? 0
  }
  mainDocGenOf(id) {
    return this.#tabs.get(id)?.mainDocGen ?? 0
  }
  // M9-5(D-18 끝 절): 이 탭에 비밀번호 칸이 있었던 적이 있나(정의 1). 입력 대상 확인의 적용 범위를 가르는 데만 쓴다.
  sawPasswordOf(id) {
    return this.#tabs.get(id)?.sawPassword === true
  }
  // M9-5: 지금 키보드 초점이 "비밀번호 칸이 아닌 일반 입력 칸(또는 초점 없음)"임을 주 문서에서 끝까지 따라가 확인할 수 있나.
  // iframe·닫힌 shadow 의 host 처럼 앱이 끝까지 못 따라가는 곳, 입력 칸이 아닌 요소, 못 읽음은 모두 false(확인 못 함).
  async focusPlainOf(id, timeoutMs = 1500) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog) return false
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(false), timeoutMs)))
    const run = Promise.resolve()
      .then(() => wc.mainFrame.executeJavaScript(FOCUS_PROBE))
      .then((v) => v === true)
      .catch(() => false)
    return Promise.race([run, limit]).finally(() => clearTimeout(timer))
  }
  // M9-2: 칸 머리 줄에 쓸 이름·출처. 탭의 프레임 목록(다른 출처 칸 포함)을 위에서 아래로 읽고, 값은 읽기만 한다(쪽 스크립트를 돌리지 않음). 출처는 주소의 출처(경로·질의 없음)만.
  frameHeadsOf(id) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed()) return null
    const originOf = (u) => {
      try {
        const x = new URL(String(u))
        return x.origin && x.origin !== 'null' ? x.origin : x.protocol
      } catch {
        return ''
      }
    }
    const kidsOf = (f, depth) => {
      let kids = []
      try {
        kids = f.frames
      } catch {}
      return kids.map((c) => {
        let name = ''
        try {
          name = String(c.name ?? '')
        } catch {}
        return { name, origin: originOf(c.url), kids: depth < 6 ? kidsOf(c, depth + 1) : [] }
      })
    }
    try {
      return kidsOf(wc.mainFrame, 0)
    } catch {
      return null
    }
  }
  strictOf(id) {
    const tab = this.#tabs.get(id)
    if (!tab) return false
    if (!tab.strict) this.#siteCheck(tab)
    return !!tab.strict
  }
  #hostOf(url) {
    try {
      return /^https?:/i.test(String(url)) ? new URL(String(url)).hostname.toLowerCase() : ''
    } catch {
      return ''
    }
  }
  // 이 탭 어느 프레임이든 로그인 사이트(목록에 있는 호스트)를 열었으면 로그인한 탭이 된다
  #siteCheck(tab) {
    const sites = this.loginSites
    const wc = tab.view?.webContents
    if (tab.strict || !sites || !wc || wc.isDestroyed()) return
    try {
      for (const u of [wc.getURL(), ...wc.mainFrame.framesInSubtree.map((f) => f.url)]) {
        const h = this.#hostOf(u)
        if (h && sites.has(h)) return void this.markStrict(tab.id, 'site')
      }
    } catch {}
  }
  // 이 탭에서 사람이 로그인을 마친 사이트(주소의 호스트 이름만)를 목록에 더한다
  #noteLoginSite(tab, frames) {
    const wc = tab.view?.webContents
    if (!this.loginSites || !wc || wc.isDestroyed()) return
    try {
      for (const u of frames ?? [wc.getURL()]) {
        const h = this.#hostOf(u)
        if (h) this.loginSites.add(h)
      }
    } catch {}
  }

  // 탭 디버거로 DOM 을 꿰뚫어(닫힌 shadow root·모든 같은 프로세스 프레임) type=password 인 input 수를 센다. 못 읽으면(디버거 없음·예외·시간 초과·이상한 답) null.
  // 값은 읽지 않고 속성 이름·값만 훑는다. 이미 붙은 디버거를 쓰고, 안 붙어 있었으면 붙였다가 뗀다.
  async #pierceCount(tab, wc, timeoutMs, minDocs = 0, sink = null) {
    // 기본 인증 요구가 걸린 동안은 쪽이 아직 안 열려 DOM 조회가 멈춘다(읽을 쪽 자체가 없음). 그 탭은 사람 차례라 어차피 로그인한 탭이다.
    if (tab.basicAuth) return 0
    let timer
    const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
    const run = async () => {
      const dbg = wc.debugger
      const mine = !dbg.isAttached()
      try {
        if (mine) dbg.attach('1.3')
        // DOM 조회 도메인은 켜야 해서 엔진과 나눠 쓰는 디버거에 상태를 남긴다. DOMSnapshot 은 켜지 않아도 되고 닫힌 shadow root·iframe 안까지 담긴다.
        const r = await dbg.sendCommand('DOMSnapshot.captureSnapshot', { computedStyles: [] })
        if (!r || !Array.isArray(r.documents) || !Array.isArray(r.strings)) return null
        // 조사한 문서가 프레임 수보다 적으면 모든 프레임을 훑었다고 확인할 수 없다(M7-13 must 6): 못 읽은 것으로 센다
        if (r.documents.length < minDocs) return null
        const str = (k) => String(r.strings[k] ?? '').toLowerCase()
        let n = 0
        for (const d of r.documents) {
          const names = d?.nodes?.nodeName
          const attrs = d?.nodes?.attributes
          if (!Array.isArray(names) || !Array.isArray(attrs)) return null
          for (let k = 0; k < names.length; k++) {
            if (str(names[k]) !== 'input' || !Array.isArray(attrs[k])) continue
            for (let a = 0; a + 1 < attrs[k].length; a += 2) if (str(attrs[k][a]) === 'type' && str(attrs[k][a + 1]) === 'password') n++
          }
        }
        // 닫힌 shadow root 안 초점(M7-15 must 1): 쪽 글은 닫힌 shadow 안을 못 보니 접근성 트리의 초점 노드를 찾아 그 노드가 비밀번호 칸인지 본다.
        // 칸이 하나라도 있을 때만 보고, 확인하지 못하면 초점이 비밀번호 칸에 있다고 친다(엄격한 쪽).
        if (n > 0 && sink) sink.focused = await this.#axFocusIsPassword(dbg)
        return n
      } catch {
        return null
      } finally {
        if (mine) try { dbg.detach() } catch {}
      }
    }
    return Promise.race([run(), limit]).finally(() => clearTimeout(timer))
  }

  // 초점이 있는 노드가 type=password 인 input 인가(닫힌 shadow 안까지). 읽지 못하면 true.
  async #axFocusIsPassword(dbg) {
    try {
      const tree = await dbg.sendCommand('Accessibility.getFullAXTree')
      if (!tree || !Array.isArray(tree.nodes)) return true
      for (const nd of tree.nodes) {
        if (!Array.isArray(nd?.properties) || !nd.properties.some((p) => p?.name === 'focused' && p?.value?.value === true)) continue
        if (typeof nd.backendDOMNodeId !== 'number') return true
        const d = await dbg.sendCommand('DOM.describeNode', { backendNodeId: nd.backendDOMNodeId })
        const node = d?.node
        if (!node || !Array.isArray(node.attributes)) return true
        if (String(node.nodeName).toLowerCase() !== 'input') continue
        for (let a = 0; a + 1 < node.attributes.length; a += 2) if (String(node.attributes[a]).toLowerCase() === 'type' && String(node.attributes[a + 1]).toLowerCase() === 'password') return true
      }
      return false
    } catch {
      return true
    }
  }

  // 비밀번호(D-10 C): 이 탭 모든 프레임(다른 출처 포함, 열린 shadow 안까지)의 비밀번호 칸을 읽는다.
  // { count: 칸 수(빈 칸 포함), values: 빈 값 아닌 지금 값들, focused: 초점이 비밀번호 칸에 있나 }. 없는 탭·닫힌 탭·대화 상자 뜬 탭은 null(대화 상자가 뜨면 실행이 멈춘다).
  async passwordInfo(id, timeoutMs = 2000) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog) return null
    // 프레임 목록을 못 읽으면 못 읽은 것: 그 탭은 로그인한 탭(D-18 정의 4, M7-13 must 6)
    let frames
    try {
      frames = wc.mainFrame.framesInSubtree
    } catch {
      this.markStrict(id, 'probe')
      return null
    }
    const one = (f) => {
      let timer
      const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
      let job
      try {
        job = Promise.resolve(f.executeJavaScript(PASSWORD_PROBE)).catch(() => null) // 프레임 쪽이 동기로 던져도 호출자까지 새지 않는다
      } catch {
        job = Promise.resolve(null)
      }
      return Promise.race([job, limit.then(() => TIMED_OUT)]).finally(() => clearTimeout(timer))
    }
    let sink = {}
    let [all, deep] = await Promise.all([Promise.all(frames.map(one)), this.#pierceCount(tab, wc, timeoutMs, frames.length, sink)])
    // 한 프레임이라도 못 읽었으면(시간 초과·즉시 거절) 읽지 못한 것(null): 부르는 쪽이 입력을 거절하고, 가림은 마지막으로 읽은 값으로 한다.
    // 이동 도중의 일시 실패일 수 있어 한 번 더 읽어 보고, 그래도 못 읽으면 그 탭은 로그인한 탭이다(D-18 정의 4 — 못 읽으면 엄격한 쪽. 대화 상자 때문에 안 읽은 것은 위에서 이미 null 로 끝남).
    if (all.some((g) => !g || g === TIMED_OUT) || deep === null) {
      await wait(100)
      if (tab.dialog || wc.isDestroyed()) return null
      try {
        frames = wc.mainFrame.framesInSubtree
      } catch {
        this.markStrict(id, 'probe')
        return null
      }
      ;sink = {}
      ;[all, deep] = await Promise.all([Promise.all(frames.map(one)), this.#pierceCount(tab, wc, timeoutMs, frames.length, sink)])
    }
    if (all.some((g) => !g || g === TIMED_OUT) || deep === null) {
      this.markStrict(id, 'probe')
      return null
    }
    // 쪽 스크립트가 못 보는 닫힌 shadow root 안 칸(M7-9): 쪽 탐침이 이미 칸을 찾았으면 꿰뚫는 조회 결과는 더하지 않는다(중복 셈 방지)
    const pageCount = all.reduce((n, g) => n + g.count, 0)
    const info = { count: pageCount + (pageCount > 0 ? 0 : deep), values: all.flatMap((g) => g.values), focused: all.some((g) => g.focused) || sink.focused === true, frames: all.map((g) => g.all ?? null) }
    tab.probeOk = { count: info.count, gen: tab.mainDocGen } // M11-7 must 3: prompt 글 허용 판정이 쓰는 "대화 상자 뜨기 직전 마지막 성공 탐침"(대화 상자가 떠 있으면 위에서 null 로 끝나므로 뜬 뒤에는 갱신되지 않는다)
    tab.lastSecrets = info.values // 앱 메모리에만 둔다(탭이 닫히면 같이 버려짐, 디스크·로그에 쓰지 않음)
    if (info.count > 0) {
      // D-18 정의 1(보이든 숨든 어느 프레임이든) + 정의 3(비밀번호 칸이 보인 사이트의 호스트 이름만 목록에)
      this.markStrict(id, 'password')
      this.#noteLoginSite(tab, frames.filter((_, i) => all[i]?.count > 0).map((f) => f.url))
    }
    return info
  }

  // eval 이 바꾼 비밀번호 칸을 앞 값으로 되돌린다(frames: passwordInfo 가 준 프레임별 칸 값 목록). 값은 앱 안에서만 오간다.
  async restorePasswords(id, frames) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed()) return false
    let list
    try {
      list = wc.mainFrame.framesInSubtree
    } catch {
      return false
    }
    await Promise.all(
      list.map((f, i) =>
        frames[i]
          ? f
              .executeJavaScript(`((prev) => { let i = 0; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
                const walk = (root) => { for (const e of root.querySelectorAll('*')) { if (e.tagName === 'INPUT' && String(e.type).toLowerCase() === 'password') { const v = prev[i++]; if (v !== undefined && e.value !== v) { set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })) } } if (e.shadowRoot) walk(e.shadowRoot) } }
                walk(document) })(${JSON.stringify(frames[i])})`)
              .catch(() => {})
          : null
      )
    )
    return true
  }

  // 쿠키 값(M7-1): 그 탭 주소와 모든 프레임 출처에 닿는 쿠키의 값들(HttpOnly 포함). Electron 쿠키 저장소에서 읽고 1초 캐시한다.
  // 값은 앱 메모리에만 있고(캐시도 탭 객체) 로그·답에는 나가지 않는다. fresh 면 캐시를 쓰지 않는다(명령이 막 받은 쿠키).
  async cookieValuesOf(id, { fresh = false } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed()) return []
    if (!fresh && tab.cookieCache && Date.now() - tab.cookieCache.at < 1000) return tab.cookieCache.values
    const urls = new Set()
    const hosts = new Set()
    try {
      for (const u of [wc.getURL(), ...wc.mainFrame.framesInSubtree.map((f) => f.url)]) {
        if (!/^https?:/i.test(u ?? '')) continue
        urls.add(u)
        hosts.add(new URL(u).hostname)
      }
    } catch {}
    // 값 하나가 늘 가릴 만한가(로그인 쿠키)는 쿠키 메타로 정한다: httpOnly 이거나 이름이 session·sid·token·auth 꼴. 아니면 값 모양으로 commands 가 가린다.
    const values = new Map((tab.cookieCache?.values ?? []).map((x) => [typeof x === 'string' ? x : x.value, x])) // 읽지 못한 때도 앞서 안 값은 계속 가린다
    try {
      const lists = await Promise.all([
        ...[...urls].map((url) => wc.session.cookies.get({ url }).catch(() => [])),
        ...[...hosts].map((domain) => wc.session.cookies.get({ domain }).catch(() => [])), // 경로가 다른 쿠키(Path=/admin)도 같은 출처면 넣는다
      ])
      for (const list of lists) for (const c of list) {
        if (typeof c.value !== 'string') continue
        const sensitive = c.httpOnly === true || LOGIN_COOKIE_NAME.test(String(c.name))
        if (sensitive || !values.has(c.value)) values.set(c.value, sensitive ? { value: c.value, sensitive: true } : c.value)
      }
    } catch {}
    tab.cookieCache = { at: Date.now(), values: [...values.values()] }
    return tab.cookieCache.values
  }

  // 저장소 값(M7-8 출력 관문): 그 탭 모든 프레임의 localStorage·sessionStorage 값. 쪽 안에서 읽는 값이라 앱 메모리에만 두고(캐시도 탭 객체) 로그·답에는 내보내지 않는다.
  // 1초 캐시, fresh 면 다시 읽는다. 읽지 못한 프레임(다른 출처 거절·이동 중)은 건너뛰고, 앞서 안 값은 계속 가린다(최대 300개).
  async storageValuesOf(id, { fresh = false, timeoutMs = 400 } = {}) {
    const tab = this.#tabs.get(id)
    const wc = tab?.view.webContents
    if (!tab || !wc || wc.isDestroyed() || tab.dialog) return tab?.storageCache?.values ?? []
    if (!fresh && tab.storageCache && Date.now() - tab.storageCache.at < 1000) return tab.storageCache.values
    let frames = []
    try {
      frames = wc.mainFrame.framesInSubtree
    } catch {}
    const one = (f) => {
      let timer
      const limit = new Promise((r) => (timer = setTimeout(() => r(null), timeoutMs)))
      return Promise.race([f.executeJavaScript(STORAGE_PROBE).catch(() => null), limit]).finally(() => clearTimeout(timer))
    }
    const lists = await Promise.all(frames.map(one))
    const values = new Set(tab.storageCache?.values ?? [])
    for (const l of lists) if (Array.isArray(l)) for (const v of l) if (typeof v === 'string' && v) values.add(v)
    const arr = [...values].slice(-300)
    tab.storageCache = { at: Date.now(), values: arr }
    return arr
  }

  // 지금까지 읽어 둔 모든 탭의 저장소 값(기다리지 않음: 다른 탭의 답에 섞여 나오는 경우까지 가린다)
  cachedStorageValues() {
    return [...this.#tabs.values()].flatMap((t) => t.storageCache?.values ?? [])
  }

  // 모든 탭의 쿠키 값(마지막 거름망·앱 기록용)
  async allCookieValues() {
    return [...new Set((await Promise.all([...this.#tabs.keys()].map((id) => this.cookieValuesOf(id)))).flat())]
  }

  // 앱 기록에 쓸 글에서 쿠키 값·비밀번호·로그인 표를 가린다(동기: 캐시에 있는 값만 본다).
  // 응답 관문(commands.gate)과 같은 함수(maskPolicy)를 쓴다(M7-15 must 3): 글 안의 표 값은 응답처럼 먼저 배워 맨몸으로 또 나와도 가린다.
  scrub(text) {
    const t = String(text)
    const cookies = []
    const secrets = []
    const storage = []
    const tokens = []
    const tickets = new Set()
    ticketValuesIn(t, tickets)
    for (const tab of this.#tabs.values()) {
      cookies.push(...(tab.cookieCache?.values ?? []))
      secrets.push(...(tab.lastSecrets ?? []))
      storage.push(...(tab.storageCache?.values ?? []))
      try {
        const ep = this.endpointOf(tab.id)
        const tok = ep && new URL(ep).pathname.replace(/^\//, '')
        if (tok) tokens.push(tok)
        const wc = tab.view?.webContents
        if (wc && !wc.isDestroyed()) ticketValuesIn(wc.getURL(), tickets)
      } catch {}
    }
    return maskPolicy.apply(t, { tokens, passwords: secrets, cookies: cookieSecretForms(cookies), context: cookieContextForms(cookies), storage: storageSecretForms(storage), tickets: [...tickets] })
  }

  // 이 탭에서 마지막으로 읽은 비밀번호 값들(지금 읽지 못할 때 가림에 쓴다).
  lastSecretsOf(id) {
    return this.#tabs.get(id)?.lastSecrets ?? []
  }

  async secretsOf(id) {
    return (await this.passwordInfo(id))?.values ?? []
  }

  // 도우미가 채울 칸이 든 쪽 주소(M7-3): 탭 줄 칸이면 기본 인증을 요구한 쪽, 아니면 칸을 찾는 주 프레임의 주소. 못 알면 빈 글.
  helperOriginOf(id, selector) {
    const ba = this.#tabs.get(id)?.basicAuth
    if (BAR_FIELDS.has(selector) || (selector === undefined && ba)) return this.#tabs.get(id)?.basicAuth?.url || this.#tabs.get(id)?.basicAuth?.origin || ''
    const wc = this.#tabs.get(id)?.view.webContents
    return wc && !wc.isDestroyed() ? wc.mainFrame.url || wc.getURL() : ''
  }

  // 시험 도우미 전용(commands 가 시험 모드에서만 부른다): 탭 디버거로 칸에 글을 넣는다. 명령줄 인자에는 글자가 남지 않는다.
  // 맨 위 프레임만이 아니라 모든 프레임에서 칸을 찾는다(M7-4: frameset 본문 프레임 안 로그인 칸). 단 그 프레임 자신의 주소가
  // 127.0.0.1·localhost·[::1] 일 때만 채운다(M7-3 규칙을 프레임 단위로). 채운 뒤 칸 글자 수가 넣은 수와 같은지 보고, 다르면 실패(값은 안 냄).
  async helperFill(id, selector, text) {
    if (BAR_FIELDS.has(selector)) return this.#helperBar(id, selector, text)
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed() || !wc.debugger.isAttached()) return false
    let frames = []
    try {
      frames = wc.mainFrame.framesInSubtree
    } catch {}
    for (const fr of frames) {
      let url = ''
      try {
        url = fr.url
      } catch {}
      if (!isLocalOrigin(url)) continue
      // M7-10(리뷰 must 8): 확인과 넣기를 그 프레임 안 한 번의 스크립트로 한다. 프레임 자신의 주소가 127.0.0.1 계열인지,
      // 칸에 초점이 그대로인지(비운 뒤 쪽 코드가 초점을 옮겼으면 거절)를 넣기 직전에 다시 보고, 글자는 그 프레임 문서의 그 칸에만 넣는다(탭 전체 초점 아님).
      await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
      const r = await fr
        .executeJavaScript(`(() => {
          const local = () => ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
          const e = document.querySelector(${JSON.stringify(selector)})
          if (!e) return 'none'
          if (!local()) return 'refused'
          e.focus(); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true }))
          if (!local() || document.activeElement !== e || !e.isConnected) return 'refused'
          const text = ${JSON.stringify(String(text))}
          if (text) {
            const ok = document.execCommand('insertText', false, text)
            if (!ok || e.value.length === 0) { e.value = text; e.dispatchEvent(new Event('input', { bubbles: true })) }
          }
          return typeof e.value === 'string' && e.value.length === text.length ? 'ok' : 'bad'
        })()`)
        .catch(() => 'bad')
      if (r === 'none') continue
      return r === 'ok'
    }
    return false
  }

  dialogOf(id) {
    return this.#tabs.get(id)?.dialog ?? null
  }

  urlOf(id) {
    const wc = this.#tabs.get(id)?.view.webContents
    return wc && !wc.isDestroyed() ? wc.getURL() : ''
  }

  isLoading(id) {
    const wc = this.#tabs.get(id)?.view.webContents
    return !!wc && !wc.isDestroyed() && wc.isLoading()
  }

  // 영수증에 담을 것을 꺼낸다: 이 탭이 연 새 탭, 이 탭에서 끝난 내려받기. 꺼내면 비운다.
  takeReceipt(id) {
    const tab = this.#tabs.get(id)
    if (!tab) return {}
    const out = { popups: tab.popups.splice(0), downloads: tab.downloads.splice(0), popupsBlocked: tab.popupsBlocked ?? 0 }
    tab.popupsBlocked = 0
    return out
  }

  // 내려받기(D-08 A): webContents 로 어느 탭 것인지 찾는다. 탭들이 기본 세션을 같이 써서 신호는 한곳으로 모인다.
  tabOfContents(wc) {
    for (const t of this.#tabs.values()) if (t.view.webContents === wc) return t
    return null
  }

  // `download <누를 곳> <경로>`: 다음 내려받기를 이 경로로 받게 걸어 두고, 끝나면 풀리는 약속을 돌려준다.
  armDownload(id, savePath, timeoutMs = 30_000) {
    const tab = this.#tabs.get(id)
    if (!tab) return Promise.resolve(null)
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (tab.pendingDownload?.resolve === done) tab.pendingDownload = null
        resolve(null)
      }, timeoutMs)
      const done = (rec) => {
        clearTimeout(timer)
        resolve(rec)
      }
      tab.pendingDownload = { path: savePath, resolve: done }
    })
  }

  // 누르기가 실패하면 걸어 둔 경로를 푼다(남아 있으면 그 탭의 다른 내려받기를 가로챈다).
  disarmDownload(id) {
    const tab = this.#tabs.get(id)
    if (tab?.pendingDownload) {
      const p = tab.pendingDownload
      tab.pendingDownload = null
      p.resolve(null)
    }
  }

  // 쪽 코드 끊기(M8-4, G22): 끝나지 않는 eval 의 고리를 탭 디버거로 끊는다(Runtime.terminateExecution). 쪽·탭·다리는 그대로. 보냈으면 true.
  // 안 풀리는 약속은 돌고 있는 코드가 아니라 끊을 것이 없다(엔진 줄은 부르는 쪽이 데몬을 끝내 푼다).
  async terminateScript(id) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed() || !wc.debugger.isAttached()) return false
    try {
      await Promise.race([wc.debugger.sendCommand('Runtime.terminateExecution'), new Promise((_r, rej) => setTimeout(() => rej(new Error('terminate timeout')), 1500))])
      return true
    } catch {
      return false
    }
  }

  // 쪽 코드가 지금 돌고 있나(M8-8 must 6): 디버거로 쉬운 식을 보내 짧은 시간 안에 답이 없으면 돌고 있다(true). 답이 오면 false. 못 보면 null(부르는 쪽이 돌고 있다고 본다).
  async scriptRunningOf(id, timeoutMs = 400) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (!wc || wc.isDestroyed() || !wc.debugger.isAttached()) return null
    let timer
    const busy = new Promise((r) => (timer = setTimeout(() => r(true), timeoutMs)))
    const probe = wc.debugger.sendCommand('Runtime.evaluate', { expression: '1' }).then(() => false, () => null)
    return Promise.race([probe, busy]).finally(() => clearTimeout(timer))
  }

  // 멈춘 이동 끊기: 적재 중이면 멈춘다.
  stopLoading(id) {
    const wc = this.#tabs.get(id)?.view.webContents
    if (wc && !wc.isDestroyed() && wc.isLoading()) {
      wc.stop()
      return true
    }
    return false
  }

  info(tab) {
    const wc = tab.view.webContents
    const dead = !wc || wc.isDestroyed()
    return { id: tab.id, title: dead ? '' : wc.getTitle(), url: dead ? '' : wc.getURL(), active: tab.id === this.activeId, owner: tab.owner, openedBy: tab.openedBy, ...(tab.space ? { space: tab.space } : {}), ...(tab.opener ? { opener: tab.opener } : {}), ...(tab.dialog ? { dialog: tab.dialog } : {}), ...(tab.strict ? { strict: true } : {}), ...(typeof tab.waitEndedAt === 'number' ? { waitEndedAt: tab.waitEndedAt } : {}), ...(this.human.turnOf(tab.id) ? { humanTurn: { reason: this.human.turnOf(tab.id).reason, note: this.human.turnOf(tab.id).note, ...(tab.basicAuth ? { auth: { origin: tab.basicAuth.origin, realm: tab.basicAuth.realm } } : {}) } } : {}) }
  }

  list() {
    return [...this.#tabs.values()].map((t) => this.info(t))
  }

  get(id) {
    return this.#tabs.get(id) ?? null
  }

  // 작업 공간·주인 바꾸기(spaces.mjs 만 부른다)
  assign(id, fields) {
    const tab = this.#tabs.get(id)
    if (!tab) return false
    for (const k of ['space', 'owner', 'openedBy']) if (k in fields) tab[k] = fields[k]
    this.#changed()
    return true
  }

  // engine 만 부른다: 그 탭의 다리 주소. 탭이 없거나 다리가 아직 없으면 null.
  endpointOf(id) {
    return this.#tabs.get(id)?.endpoint ?? null
  }

  activate(id) {
    if (!this.#tabs.has(id)) return false
    this.activeId = id
    this.layout()
    this.#changed()
    return true
  }

  // 그 작업 공간에 있었던 탭(닫힌 탭 포함)의 가장 늦은 waitEndedAt, 없으면 null
  #markHuman(id) {
    const sp = this.#tabs.get(id)?.space
    if (sp) this.#humanAt.set(sp, Math.max(this.#humanAt.get(sp) ?? 0, Date.now()))
  }

  lastWaitEndedOf(spaceId) {
    let m = Math.max(this.#closedWait.get(spaceId) ?? 0, this.#humanAt.get(spaceId) ?? 0)
    for (const t of this.#tabs.values()) if (t.space === spaceId && typeof t.waitEndedAt === 'number') m = Math.max(m, t.waitEndedAt)
    return m || null
  }

  async close(id) {
    const tab = this.#tabs.get(id)
    if (!tab) return false
    if (this.human.turnOf(id)) this.#markHuman(id) // 열린 사람 차례가 탭 닫기로 끝나는 길(drop)도 마지막 사람 활동
    this.#tabs.delete(id)
    if (tab.space && typeof tab.waitEndedAt === 'number') this.#closedWait.set(tab.space, Math.max(this.#closedWait.get(tab.space) ?? 0, tab.waitEndedAt)) // 닫힌 탭의 풀린 시각도 공간에 남긴다(M12 감사 must 1)
    clearTimeout(tab.lateTimer)
    this.#cancelAuth(tab)
    this.human.drop(id)
    // 다리를 닫기 전에 엔진 데몬을 닫고 끝날 때까지 기다린다(mab tab close 가 돌아온 뒤 데몬이 남지 않게)
    await Promise.resolve(this.beforeClose?.(id, tab.endpoint)).catch(() => {})
    await tab.proxy?.stop().catch(() => {})
    try {
      if (!this.#win.isDestroyed() && !tab.view.webContents?.isDestroyed?.()) this.#win.contentView.removeChildView(tab.view)
    } catch {
      // 창·뷰가 이미 없어졌으면 넘어간다
    }
    const wc = tab.view.webContents
    if (wc && !wc.isDestroyed()) wc.close()
    if (this.activeId === id) this.activeId = [...this.#tabs.keys()].at(-1) ?? null
    this.layout()
    this.#changed()
    return true
  }

  // 모든 탭을 같은 자리에 겹쳐 두고 지금 탭을 맨 위로 올린다. setVisible(false) 로 숨기면 그 탭은 그리기를 멈춰
  // 다리로 찍는 사진(Page.captureScreenshot)이 멈추므로(M0-1 에서 확인) 숨기지 않고 가리기만 한다.
  layout() {
    if (this.#win.isDestroyed()) return
    const { width, height } = this.#win.getContentBounds()
    const top0 = this.barHeight()
    for (const t of this.#tabs.values()) t.view.setBounds({ x: 0, y: top0, width, height: Math.max(0, height - top0) })
    this.emit('layout')
    const top = this.#tabs.get(this.activeId)
    if (top) this.#win.contentView.addChildView(top.view) // 이미 있는 뷰를 다시 더하면 맨 위로 옮겨진다
  }

  #changed() {
    this.emit('changed', this.list())
  }
}
