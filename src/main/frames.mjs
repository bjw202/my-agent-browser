// 칸 잇기(M9-2, D-15 A): `snapshot` 한 번에 모든 칸(frameset·iframe, 칸 안 칸, 다른 출처 칸)의 글과 누를 곳을 보여 주고,
// 거기서 고른 `@eN` 을 바로 누르게 한다. 운영체제를 모르는 층이다(엔진 실행·탭 정보는 받아 쓴다).
//
// 길 하나: 앱이 칸마다 엔진 스냅숏을 떠서 칸 머리 줄 아래 들여 이어 붙인다. 이은 글은 엔진 답의 data.snapshot 한 글이고,
// 그 답은 commands 의 마지막 출력 관문(maskPolicy)을 한 번 지난다 — 이 모듈은 출력 길을 따로 만들지 않는다.
// 엔진은 새 snapshot 을 뜨면 앞 ref 를 지우므로(removedRefs), 칸 안 ref 는 "어느 칸(칸 순서 사슬)의 어떤 요소(역할·이름·몇째)" 인지를
// 기억했다가 누를 때 그 칸으로 들어가 새 ref 로 바꿔 누르고 나온다. 못 찾거나 모호하면 누르지 않고 다시 snapshot 하라는 한 줄 실패.
// 칸 옮기기(`frame`)는 탭마다 한 번에 하나만: 칸 옮기기 일은 그 탭의 독점, 보통 명령은 공유(읽기·쓰기 자물쇠).
// 이 모듈이 부르는 엔진 명령은 frame·snapshot·get attr·사용자의 동작 명령뿐이다(eval 같은 막힌 일은 쓰지 않는다).

import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'
import { commandTimeout } from './engine.mjs'

const ELEMENT_REF = /^@e\d+$/
const REF_IN_LINE = /\bref=(e\d+)\b/
const NAV_CMDS = new Set(['open', 'navigate', 'goto', 'back', 'forward', 'reload', 'pushstate'])

export const STITCH_DEFAULTS = { deadlineMs: 20_000, maxEnter: 60, maxDepth: 6 }
export const REFIND_MSG = '칸 안에서 이 요소를 다시 찾지 못했거나 같은 요소가 여럿이라 고를 수 없어 누르지 않았습니다. mab --tab <id> snapshot 으로 다시 보고 고르세요'
export const FRAME_CHANGED_MSG = '칸 구성이 바뀌어 앞 snapshot 의 칸 안 ref 가 어느 칸 것인지 확인하지 못해 누르지 않았습니다. mab --tab <id> snapshot 으로 다시 보고 고르세요'
export const DOC_CHANGED_MSG = '쪽이 바뀌어 앞 snapshot 의 칸 안 ref 를 쓸 수 없습니다. mab --tab <id> snapshot 으로 다시 보고 고르세요'
export const STALE_REF_MSG = '쪽이 바뀌어(다시 불러오거나 이동함) 앞 snapshot 의 ref 가 지금 쪽에 없어 아무것도 누르지 않았습니다. mab --tab <id> snapshot 으로 다시 보고 고르세요'
// 모르는 ref(M10-5, G17): 이 탭의 snapshot 에 한 번도 나온 적 없는 번호. 낡은 ref(STALE_REF_MSG: 나왔지만 쪽이 바뀌어 지금은 없음)와 글이 다르다.
export const UNKNOWN_REF_MSG = (ref) => `${ref} 는 이 탭의 snapshot 에 나온 적 없는 ref 라 아무것도 누르지 않았습니다. mab --tab <id> snapshot 으로 보고 거기 적힌 @eN 만 쓰세요`
export const FRAME_UNKNOWN_MSG = '그 ref 는 앞 snapshot 의 칸 머리 줄(- frame …)에 없는 것이라 칸을 고르지 못했습니다. mab --tab <id> snapshot 으로 다시 보고 칸 머리 줄의 @eN 을 고르세요'
// 명령 하나의 마감(M9-6, D-14): 자물쇠 기다림과 칸 옮기기·스냅숏의 엔진 호출이 모두 이 시각(o.deadline) 안에서만 돈다. 마감이면 엔진에 보내지 않고 이 한 줄로 돌아온다.
export const DEADLINE_MSG = '이 명령이 한도(60초) 안에 끝나지 않아 멈췄습니다(앞선 칸 읽기·누르기가 길거나 쪽이 느림). 칸 안에 들어간 채 두지 않았고 고른 칸은 풀렸을 수 있습니다. 잠시 뒤 mab --tab <id> snapshot 으로 다시 보고 다시 하세요'
export const DEADLINE_CODE = 'command_timeout'
const MIN_LEFT_MS = 300 // 마감까지 이보다 적게 남으면 엔진에 보내지 않는다
const CLEANUP_MS = 4_500 // 마감 뒤 칸에서 나오는(frame main) 정리에 더 주는 시간(마감 55초 + 이것 < 60초)
const CUT = Symbol('cut')
const CUT_GRACE_MS = 1_500 // 마감 뒤 엔진 답을 더 기다리는 시간(엔진 한도에 걸린 정상 시간 초과 답이 먼저 오게)
const LOCK_TIMEOUT = Symbol('lock-timeout')
export const SECRET_FRAME_INPUT_MSG = '그 칸은 비밀번호 칸이거나 비밀번호 칸이 아님을 확인하지 못해 글자를 넣지 않았습니다. 로그인은 사람이 앱 창에서 직접 합니다'

// ── 스냅숏 글 읽기 ──
// 줄: "  - heading \"CELL\" [level=1, ref=e3]" 꼴. 들여쓰기가 깊이다.
export function parseSnapshot(text) {
  return String(text ?? '')
    .split('\n')
    .map((raw) => {
      const indent = raw.length - raw.trimStart().length
      const m = /^\s*- (\S+)(?: "((?:[^"\\]|\\.)*)")?/.exec(raw)
      const ref = REF_IN_LINE.exec(raw)?.[1] ?? null
      return { raw, indent, role: m ? m[1] : null, name: m ? (m[2] ?? '') : null, ref, isIframe: !!m && /^iframe$/i.test(m[1]) }
    })
}

// 맨 바깥 칸 줄들: 다른 칸 줄 아래에 든 칸 줄은 그 칸의 안쪽이라 센다고 하지 않는다. { i: 줄 번호, end: 이 칸 덩이 끝(포함 안 함) }
export function topIframes(lines) {
  const out = []
  for (let i = 0; i < lines.length; ) {
    if (lines[i].isIframe) {
      let end = i + 1
      while (end < lines.length && (lines[end].raw.trim() === '' || lines[end].indent > lines[i].indent)) end++
      out.push({ i, end, ref: lines[i].ref, indent: lines[i].indent })
      i = end
    } else i++
  }
  return out
}


// ── 화면 안만(M10-3, D-16 A) ──
// 스냅숏 줄을 탭 디버거가 읽어 준 접근성 노드(앞순서, 위·아래 자리 포함)와 역할·이름·차례로 맞춰, 화면(지금 스크롤 위치부터 화면 높이만큼) 밖 줄을 뺀다.
// 쪽은 읽기만 한다. 맞추지 못한 줄은 부모 줄을 따르고, 보이는 줄의 조상 줄은 남긴다.
const normName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const unesc = (s) => String(s ?? '').replace(/\\(.)/g, '$1')
function lineKey(raw) {
  const t = /^\s*- text: ?(.*)$/.exec(raw)
  if (t) return { role: 'text', name: normName(t[1]) }
  const m = /^\s*- ([A-Za-z][\w-]*)(?: "((?:[^"\\]|\\.)*)")?/.exec(raw)
  return m ? { role: m[1].toLowerCase(), name: normName(unesc(m[2] ?? '')) } : null
}
const axRole = (r) => (r === 'StaticText' ? 'text' : String(r).toLowerCase())
const nameFits = (want, have) => want === have || (want !== '' && have !== '' && (have.startsWith(want) || want.startsWith(have)))
// lines: parseSnapshot 결과, v: viewInfoOf 의 문서 하나. { keep: bool[], below, above } 또는 못 맞추면 null
export function viewKeep(lines, v) {
  if (!v || !Array.isArray(v.nodes) || !(v.vh > 0)) return null
  const lo = v.scrollY
  const hi = v.scrollY + v.vh
  // 가로도 본다(M10-7 must 1): 화면 너비를 알 때(vw>0) 가로로 화면 밖인 줄(left:5000px 등)도 뺀다. 가로로 뺀 줄이 하나라도 있으면 side 가 켜져 끝 안내가 붙는다.
  const loX = Number(v.scrollX) || 0
  const hiX = loX + (Number(v.vw) || 0)
  const useX = v.vw > 0
  const nodes = v.nodes.map((n) => ({ role: axRole(n.role), name: normName(n.name), top: n.top, bottom: n.bottom, left: n.left, right: n.right }))
  const dec = new Array(lines.length).fill(null)
  let p = 0
  let matched = 0
  let side = false
  for (let i = 0; i < lines.length; i++) {
    const k = lineKey(lines[i].raw)
    if (!k) continue
    for (let j = p; j < nodes.length && j < p + 3000; j++) {
      const n = nodes[j]
      if (n.role !== k.role || !nameFits(k.name, n.name)) continue
      p = j + 1
      matched++
      if (n.top != null) {
        const inY = n.bottom > n.top ? n.bottom > lo && n.top < hi : n.top >= lo && n.top < hi
        const inX = !useX || n.left == null ? true : n.right > n.left ? n.right > loX && n.left < hiX : n.left >= loX && n.left < hiX
        dec[i] = inY && inX
        if (inY && !inX) side = true
      }
      break
    }
  }
  if (matched === 0) return null
  const keep = new Array(lines.length).fill(true)
  const parentOf = (i) => {
    for (let j = i - 1; j >= 0; j--) if (lines[j].raw.trim() && lines[j].indent < lines[i].indent) return j
    return -1
  }
  for (let i = 0; i < lines.length; i++) {
    if (dec[i] !== null) keep[i] = dec[i]
    else {
      const pj = parentOf(i)
      keep[i] = pj >= 0 ? keep[pj] : true
    }
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!keep[i] || !lines[i].raw.trim()) continue
    let ind = lines[i].indent
    for (let j = i - 1; j >= 0 && ind > 0; j--) if (lines[j].raw.trim() && lines[j].indent < ind) { keep[j] = true; ind = lines[j].indent }
  }
  return { keep, cut: keep.some((x, i) => !x && lines[i].raw.trim()), side }
}
// 끝 안내 한 줄: 아래에 더 있을 때(쪽이 지금 화면 아래로 더 이어질 때) 반드시. 위만 잘렸으면 위쪽 안내.
export function moreHint(v, { frame = false, side = false } = {}) {
  if (!v) return null
  const r = (x) => Math.round(Number(x) || 0)
  const where = `지금 위치 scrollY=${r(v.scrollY)}px, ${frame ? '칸 ' : ''}화면 높이 ${r(v.vh)}px, ${frame ? '칸 ' : ''}쪽 높이 ${r(v.pageH)}px`
  if (v.pageH > v.scrollY + v.vh + 2) return `- (${frame ? '칸 안 ' : ''}아래에 더 있음: ${where}. 아래를 보려면 scroll down 한 뒤 snapshot, 쪽 전체는 snapshot --full)`
  if (v.scrollY > 2) return `- (${frame ? '칸 안 ' : ''}위에 더 있음: ${where}. 위를 보려면 scroll up 한 뒤 snapshot, 쪽 전체는 snapshot --full)`
  if (side) return `- (${frame ? '칸 안 ' : ''}가로로 화면 밖인 줄을 뺐음: ${where}, ${frame ? '칸 ' : ''}화면 너비 ${r(v.vw)}px. 쪽 전체는 snapshot --full)`
  return null
}

// ── 다시 쓸 선택자 loc= (M10-4, G12·G18) ──
// 스냅숏 줄 중 "쪽 전체에서 하나로 정해지는" 것에만 `loc=` 를 붙인다(화면 밖·숨은 요소도 세어, 다음 호출이 다른 요소에 걸리지 않게). 쪽 DOM 은 바꾸지 않고 viewInfoOf 가 읽어 준 것만 쓴다.
// 줄과 요소는 (역할, 이름이 정확히 같은) 묶음의 수가 줄·요소에서 같을 때만 차례로 짝짓는다(수가 다르면 그 묶음은 붙이지 않는다). 칸(iframe) 안 줄에는 붙이지 않는다(칸 정체를 loc 글자에 담을 수 없어, 받으면 주 문서로 가 엉뚱한 요소를 누를 수 있다).
// loc 글자는 href·id·name·역할·이름(쪽 글)에서만 만든다. 칸 값(value)·비밀번호 칸은 쓰지 않는다. <input> 은 value 가 접근성 이름이 되므로(submit·button 등) loc=role 이름에 쓰지 않는다(M10-7 must 5). 로그인한 탭에서는 href 를 싣지 않는다(주소 속 표 값이 새지 않게).
const LOC_ROLES = new Set(['link', 'button', 'checkbox', 'radio', 'menuitem', 'tab', 'switch', 'option', 'textbox', 'searchbox', 'combobox'])
const LOC_ENTRY_ROLES = new Set(['textbox', 'searchbox', 'combobox']) // 글자를 넣는 칸은 css 로만(find 로 채우면 엉뚱한 칸에 들어갈 수 있다)
const LOC_TOKEN = /^[^\s"'\\[\],`]{1,150}$/
const LOC_NAME = /^[^"\\[\]\r\n\t]{1,80}$/
const LOC_IDENT = /^[A-Za-z_][\w-]{0,79}$/
// 로그인 표 꼴 질의(token=·key=·session=·code= …)나 주소 속 계정 정보가 든 href 에는 loc=href: 를 붙이지 않는다: 출력 관문이 그 값을 가려 쓸 수 없는 loc 가 나가기 때문이다(commands 의 TICKET_NAME 과 같은 이름 집합).
const SECRET_HREF = /(?:[?&;#]|%3F|%26|%3B|%23)(?:[a-z0-9]+[_.-])*(?:ticket|token|access_token|id_token|session|sessionid|session_id|sid|auth|code|key|password|pw|passwd)(?:=|%3D)|:\/\/[^/?#]*@/i
export function locFor(lines, v, { strict = false } = {}) {
  const out = new Map()
  const cnt = v?.count
  if (!v || !Array.isArray(v.nodes) || !cnt?.hrefs || !cnt.ids || !cnt.names) return out
  const skip = new Set()
  for (const t of topIframes(lines)) for (let i = t.i; i < t.end; i++) skip.add(i)
  const lg = new Map()
  lines.forEach((l, i) => {
    if (skip.has(i)) return
    const k = lineKey(l.raw)
    if (!k || !LOC_ROLES.has(k.role)) return
    const key = `${k.role}\u0000${k.name}`
    if (!lg.has(key)) lg.set(key, [])
    lg.get(key).push(i)
  })
  const ng = new Map()
  for (const n of v.nodes) {
    const role = axRole(n.role)
    if (!LOC_ROLES.has(role)) continue
    const key = `${role}\u0000${normName(n.name)}`
    if (!ng.has(key)) ng.set(key, [])
    ng.get(key).push(n)
  }
  for (const [key, idxs] of lg) {
    const nodes = ng.get(key) ?? []
    if (nodes.length !== idxs.length) continue
    const [role, name] = key.split('\u0000')
    idxs.forEach((li, k) => {
      if (!lines[li].ref) return
      const d = nodes[k].dom
      if (!d || /^password$/i.test(d.type ?? '')) return
      let loc = null
      if (role === 'link' && !strict && d.tag === 'a' && d.href !== undefined && LOC_TOKEN.test(d.href) && !SECRET_HREF.test(d.href) && cnt.hrefs.get(d.href) === 1) loc = `href:${d.href}`
      else if (d.id && LOC_IDENT.test(d.id) && cnt.ids.get(d.id) === 1) loc = `css:#${d.id}`
      else if (d.name && LOC_TOKEN.test(d.name) && /^[a-z][a-z0-9]*$/.test(d.tag ?? '') && cnt.names.get(`${d.tag}\u0000${d.name}`) === 1) loc = `css:${d.tag}[name="${d.name}"]`
      else if (!LOC_ENTRY_ROLES.has(role) && d.tag !== 'input' && name !== '' && name === name.trim() && LOC_NAME.test(name) && nodes.length === 1) loc = `role:${role}[name="${name}"]`
      if (loc) out.set(li, loc)
    })
  }
  return out
}
// `[ref=e5]` 꼴 대괄호 안 ref 뒤에 loc 를 붙인다(ref 가 없으면 그대로)
export const withLoc = (raw, loc) => raw.replace(/\bref=e\d+(?=[,\]])/, (m) => `${m}, loc=${loc}`)

// 관문 앞 자르기 막기(M10-7 must 6, 조정자 판정): 쪽·사람 글을 80자 등으로 자르는 자리는 먼저 자르지 않고 "여기서 n자로 자름" 표지로 싸 둔다.
// 마지막 출력 관문(commands 의 gate)이 온 글로 가린 뒤 표지를 풀며 자른다 — 경계에 걸친 비밀번호 앞 조각이 남지 않는다. 표지는 관문을 지나기 전 글에만 있다.
// M12-8 must 1: 표지에 앱이 뜰 때마다 정하는 난수를 넣는다. 쪽·엔진이 보낸 원본 글에 표지 글자만 섞여 있어도 난수를 몰라 자르기 지시로 읽히지 않는다(앱이 clipMark 로 싼 것만 자른다).
const CLIP_NONCE = randomBytes(12).toString('hex')
const CLIP_RE = new RegExp(`\\uE000${CLIP_NONCE}\\.(\\d+)\\uE001([\\s\\S]*?)\\uE002${CLIP_NONCE}`, 'g')
// 들어온 글에 표지 글자 셋이 섞여 있으면 싸기 전에 지운다(M12-3 must 1)
export const clipMark = (text, n) => `\uE000${CLIP_NONCE}.${n}\uE001${String(text ?? '').replace(/[\uE000-\uE002]/g, '')}\uE002${CLIP_NONCE}`
export const resolveClips = (v) => {
  if (typeof v === 'string') return v.includes('\uE000') ? v.replace(CLIP_RE, (_, n, t) => [...t].slice(0, Number(n)).join('')) : v
  if (Array.isArray(v)) return v.map(resolveClips)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveClips(x)]))
  return v
}
const sameArr = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
// clip 이 있으면(commands 가 clipMark 를 넘김) 자르지 않고 표지로 싼다: 칸 이름·출처는 쪽 글이라 관문이 온 글로 가린 뒤 자른다
const clean = (s, n, clip) => {
  const t = String(s ?? '').replace(/["\r\n]+/g, ' ').trim()
  return clip ? clip(t, n) : t.slice(0, n)
}

// 칸 머리 줄: `- frame "이름" (출처) [ref=eN]:`
export function headerLine(indent, { name, origin, ref }, clip = null) {
  const parts = ['- frame']
  const n = clean(name, 60, clip)
  if (n) parts.push(`"${n}"`)
  const o = clean(origin, 80, clip)
  if (o) parts.push(`(${o})`)
  if (ref) parts.push(`[ref=${ref}]`)
  return `${' '.repeat(indent)}${parts.join(' ')}:`
}

// 남긴 글에 나오는 ref 만 refs 표에 남긴다(text 가 null 이면 그대로)
function pruneRefs(refs, text) {
  if (!refs || typeof refs !== 'object' || text === null) return refs
  const used = new Set([...String(text).matchAll(/\bref=(e\d+)\b/g)].map((m) => m[1]))
  return Object.fromEntries(Object.entries(refs).filter(([k]) => used.has(k)))
}

// ── 탭마다 읽기·쓰기 자물쇠 ──
// 보통 엔진 명령은 공유(서로 겹쳐도 됨), 칸을 옮겨 가며 도는 일은 독점. 차례는 들어온 순서(독점이 기다리면 뒤 공유도 기다린다).
// 독점을 쥔 일 안에서 같은 탭 자물쇠를 다시 잡으면(pick 의 click 이 칸 옮기기 일을 부를 때) 기다리지 않고 지나간다(M11-7 must 8: click 부터 파일 넣기까지 한 독점).
const heldLocks = new AsyncLocalStorage()
function makeLock() {
  const token = Symbol('lock')
  let readers = 0
  let writer = false
  const q = []
  const pump = () => {
    while (q.length) {
      const h = q[0]
      if (h.exclusive) {
        if (readers > 0 || writer) return
        writer = true
      } else {
        if (writer) return
        readers++
      }
      q.shift()
      h.go()
    }
  }
  // deadline(ms 시각)이 있으면 그때까지 차례가 안 오는 대기자는 줄에서 빠지고 LOCK_TIMEOUT 으로 돌아온다(fn 은 돌지 않는다)
  const take = (exclusive, fn, deadline) => {
    if (heldLocks.getStore()?.has(token)) return Promise.resolve().then(fn)
    return new Promise((resolve, reject) => {
      const h = {
        exclusive,
        timer: null,
        go: () => {
          if (h.timer) clearTimeout(h.timer)
          return Promise.resolve()
            .then(() => (exclusive ? heldLocks.run(new Set([...(heldLocks.getStore() ?? []), token]), fn) : fn()))
            .then(resolve, reject)
            .finally(() => {
              if (exclusive) writer = false
              else readers--
              pump()
            })
        },
      }
      if (deadline != null) {
        h.timer = setTimeout(() => {
          const i = q.indexOf(h)
          if (i < 0) return
          q.splice(i, 1)
          resolve(LOCK_TIMEOUT)
          pump() // 앞에서 막고 있던 독점 대기자가 빠졌으면 뒤 공유 대기자가 풀릴 수 있다
        }, Math.max(0, deadline - Date.now()))
        h.timer.unref?.()
      }
      q.push(h)
      pump()
    })
  }
  return { shared: (fn, dl) => take(false, fn, dl), exclusive: (fn, dl) => take(true, fn, dl) }
}

// inputKind(args): 글자를 넣는 명령인지 가르는 commands 의 판정(넣는 순간 확인 M9-5 와 같은 기준). messages: 거절 글(commands 의 것).
export function createFrameLink({ engine, tabs = {}, opts = {}, inputKind = () => null, targetOf = (a) => a[1], messages = {}, gateFor = null, clip = null }) {
  const cfg = { ...STITCH_DEFAULTS, ...opts }
  const IN = { timeoutMs: 10_000 } // 앱이 칸을 옮기며 하는 일 하나의 시간 한도(D-14: 60초 넘게 멈춘 명령 없음)
  const states = new Map()
  const stateOf = (id) => {
    let s = states.get(id)
    if (!s) states.set(id, (s = { lock: makeLock(), map: null, fmap: null, gen: 0, snapArgs: ['snapshot'], ctx: null, ctxEnt: null, stale: false, seen: new Set() }))
    return s
  }
  // 엔진에 보낼 옵션에서 앱 안 표지(recheck)는 뗀다
  // o.deadline 이 있으면 남은 시간이 엔진 호출 한도의 위쪽 끝이 된다(남은 시간이 거의 없으면 엔진에 보내지 않는다)
  const deadlineFail = () => ({ success: false, data: null, error: DEADLINE_MSG, mabCode: DEADLINE_CODE })
  const expired = (dl) => dl != null && dl - Date.now() < MIN_LEFT_MS
  // 엔진에 보내기 직전 한 자리(M9-8, D-19 가): 이 앱이 엔진에 명령을 실제로 보내는 마지막 함수. 모든 엔진 호출(칸 들어가기·나오기·스냅숏·마지막 동작)이 여기를 지난다.
  // 판정은 commands 가 한 번 넘긴 gateFor(id, 사용자 명령, helper)(사람 차례·대화 상자, 읽기는 지금 판정 함수가 통과시킴). 사용자 명령은 그 명령의 일 상태(o.user·o.helper)에 실려 오고,
  // 없으면 이 호출 자신의 엔진 명령을 사용자 명령으로 봐 엄한 쪽으로 닫힌다. 걸리면 엔진에 보내지 않는다. 정리 표지(o.cleanup, 주 칸으로 나오기만)는 확인 없이 보낸다.
  const stopped = (o, stop) => {
    if (o?.hold && !o.hold.stop) o.hold.stop = stop // 일 안쪽에서 걸렸어도 맨 끝 답이 이 거절 꼴이 되게 적어 둔다
    return { success: false, data: null, error: stop.error, mabCode: stop.code }
  }
  // 초점에 글자를 넣는 명령(keyboard type·inserttext, 글자 press, clipboard paste)의 대상 확인(M10-1-gen, D-10·D-19): 세대·칸 유무와 상관없이 늘, 엔진 직전 이 한 자리에서 한다.
  // 초점이 일반 입력 칸(또는 초점 없음)임을 주 문서에서 끝까지 따라가 확인할 수 있을 때만 보낸다. 칸(iframe) 안 초점은 따라가지 못하므로 확인 못 함으로 거절한다(비밀번호 칸이면 당연히 거절).
  // 확인 함수가 없는 가짜 탭은 지금처럼 앞 단계 확인에 맡긴다.
  // 칸 안 초점은 엄격 감지의 passwordInfo(모든 프레임·접근성 트리의 초점, 부르기만 한다)로 보고, 못 읽으면 확인 못 함으로 거절한다. 비밀번호 칸이 있었던 탭은 거기에 주 문서 초점 확인(focusPlainOf)을 더한다.
  const focusUnsafe = async (id, args, o) => {
    if (o?.helper || o?.cleanup || inputKind(args) !== 'focus') return null
    const refuse = { code: 'secret_input', error: messages.secretInput ?? 'secret_input' }
    if (typeof tabs.passwordInfo === 'function') {
      const info = await tabs.passwordInfo(id)
      if (!info || info.focused) return refuse
    }
    if (tabs.sawPasswordOf?.(id) === true && typeof tabs.focusPlainOf === 'function' && !(await tabs.focusPlainOf(id))) return refuse // 비밀번호 칸이 있었던 탭만: 주 문서 초점이 일반 입력 칸이 아니면 확인 못 함(M9-5 와 같은 기준)
    return null
  }
  // 넣기 명령 확인 한 자리(M10-7 must 8, 주인 결정 "모든 넣기를 한 자리에서"): 글자를 넣는 명령(commands 의 inputKind 가 null 이 아닌 모든 명령)은 이 함수 하나로
  // 세대와 상관없이 늘 대상 칸을 확인하고, 모르면 보내지 않는다. 종류 셋: target(선택자·ref 로 고른 칸: 엔진에 속성 type 을 물음, 칸 안 ref 도 같은 길),
  // focus(초점 칸: focusUnsafe), find(find … fill|type: 어느 칸이 걸릴지 미리 모르므로 그 순간 비밀번호 칸이 하나라도 있으면 거절). target·find 는 비밀번호 칸이 한 번도 없던 탭이면 엔진 물음 없이 통과한다. 모르는 종류는 거절(새 넣기 명령이 생겨도 닫힌 채 시작).
  // 이 확인부터 송신까지는 탭 독점 자물쇠 안이다(sharedRun 이 inputKind 가 있는 명령을 독점으로 지나게 한다). 확인 함수가 없는 가짜 탭은 앞 단계 확인에 맡긴다.
  const verifyInput = async (id, endpoint, args, o, kind) => {
    const refuse = { code: 'secret_input', error: messages.secretInput ?? SECRET_FRAME_INPUT_MSG }
    if (kind === 'focus') {
      const bad = await focusUnsafe(id, args, o)
      return bad ? { stop: bad } : null
    }
    const hasInfo = typeof tabs.passwordInfo === 'function'
    const saw = tabs.sawPasswordOf?.(id) === true
    if (!hasInfo && !saw) return null // 확인 함수가 없는 가짜 탭
    if (kind === 'find') {
      if (!hasInfo) return null
      const info = await tabs.passwordInfo(id)
      if (!info || info.count > 0 || saw) return { stop: { code: 'secret_input', error: messages.findFill ?? refuse.error } }
      return null
    }
    if (kind === 'target') {
      // 모든 프레임에 비밀번호 칸이 지금 하나도 없고 있었던 적도 엄격 표지도 없으면 대상은 비밀번호 칸일 수 없다(엔진 물음 없이 통과). 하나라도 있거나 모르면 엔진에 속성 type 을 묻는다.
      if (hasInfo) {
        const info = await tabs.passwordInfo(id)
        if (!info) return { stop: { code: 'secret_unreadable', error: messages.unconfirmed ?? SECRET_FRAME_INPUT_MSG } }
        if (info.count === 0 && !saw && !tabs.strictOf?.(id)) return null
      }
      const t = targetOf(args)
      if (typeof t !== 'string' || t === '') return { stop: refuse }
      let ty
      try {
        ty = await sendRaw(id, endpoint, ['get', 'attr', t, 'type'], { cwd: o?.cwd, timeoutMs: IN.timeoutMs, deadline: o?.deadline })
      } catch {
        ty = null
      }
      if (!ty?.success) {
        // 엔진이 모르는 ref·마감이면 어차피 이 입력도 같은 이유로 실패한다: 그 답을 그대로 돌려 준다(안내 글을 바꾸는 길을 그대로 탄다)
        if (ty?.mabCode === DEADLINE_CODE || /^Unknown ref: /.test(String(ty?.error ?? '').trim())) return { reply: ty }
        return { stop: { code: 'secret_unreadable', error: messages.unconfirmed ?? SECRET_FRAME_INPUT_MSG } }
      }
      return /password/i.test(JSON.stringify(ty.data ?? '')) ? { stop: refuse } : null
    }
    return { stop: refuse }
  }
  const DEAD = Symbol('dead')
  // 확인이 마감 안에서만 돈다(M10-7 must 9): 마감까지 못 끝내면 엔진에 보내지 않고 마감 답으로 돌아온다
  const within = (dl, p) =>
    new Promise((resolve) => {
      const t = dl == null ? null : setTimeout(() => resolve(DEAD), Math.max(0, dl - Date.now()))
      t?.unref?.()
      p.then(
        (v) => (clearTimeout(t), resolve(v)),
        () => (clearTimeout(t), resolve({ stop: { code: 'secret_input', error: messages.secretInput ?? SECRET_FRAME_INPUT_MSG } })),
      )
    })
  const rawRun = (id, endpoint, args, o) => {
    const gate = () => (gateFor && !o?.cleanup ? gateFor(id, o?.user ?? args, !!o?.helper, o?.gctx) : null)
    const stop = gate()
    if (stop) return Promise.resolve(stopped(o, stop))
    const kind = !o?.helper && !o?.cleanup ? inputKind(args) : null
    if (!kind) return sendRaw(id, endpoint, args, o)
    return within(o?.deadline, verifyInput(id, endpoint, args, o, kind)).then((bad) => {
      if (bad === DEAD) return deadlineFail()
      if (bad?.reply) return bad.reply
      const again = bad?.stop ?? gate() // 확인하는 사이 생긴 사람 차례·대화 상자도 한 번 더 본다
      return again ? stopped(o, again) : sendRaw(id, endpoint, args, o)
    })
  }
  const sendRaw = (id, endpoint, args, o) => {
    const dl = o?.deadline
    let timeoutMs = o?.timeoutMs
    if (dl != null) {
      const left = dl - Date.now()
      if (left < MIN_LEFT_MS) return Promise.resolve(deadlineFail())
      timeoutMs = Math.min(timeoutMs ?? commandTimeout(args), left)
    }
    const asked = o?.timeoutMs ?? commandTimeout(args)
    const clipped = dl != null && timeoutMs < asked
    const job = Promise.resolve(engine.run(id, endpoint, args, o ? { cwd: o.cwd, timeoutMs } : o))
    if (!clipped) return job
    // 마감이 엔진 한도를 줄였으면: 엔진 뒤처리(송출 끄기 등)가 바쁜 데몬 뒤에 줄을 서 마감을 넘기지 않게, 마감 직후(CUT_GRACE_MS)에는 엔진 답을 기다리지 않고 마감 답을 낸다.
    // 남은 엔진 일은 뒤에서 끝나게 두되 그 탭 데몬은 닫는다(다음 명령이 줄을 서지 않게).
    let timer
    const cut = new Promise((resolve) => {
      timer = setTimeout(() => resolve(CUT), Math.max(0, dl - Date.now()) + CUT_GRACE_MS)
      timer.unref?.()
    })
    job.catch(() => {})
    return Promise.race([job, cut]).then((r) => {
      clearTimeout(timer)
      if (r === CUT) {
        Promise.resolve(engine.killDaemon?.(id)).catch(() => {})
        return deadlineFail()
      }
      // 엔진이 줄어든 한도에 걸려 끝났으면 엔진의 시간 초과 글이 아니라 마감 답으로 돌려준다
      if (r && r.success === false && (r.timedOut || dl - Date.now() < MIN_LEFT_MS)) return deadlineFail()
      return r
    })
  }
  // 이 명령의 칸 일 전용 엔진 호출: 기본 한도 IN 에 마감을 붙인다
  const jobOf = (o) => ({ user: o?.user, helper: o?.helper, hold: o?.hold, gctx: o?.gctx })
  const rawFor = (id, endpoint, dl, job = {}) => (a, oo) => rawRun(id, endpoint, a, { ...job, ...(oo ?? IN), deadline: dl })
  // 정리용: 주 칸으로 나오기(frame main)만 확인 없이 나간다. 칸으로 다시 들어가기는 같은 확인을 지난다.
  const rawCFor = (id, endpoint, dl, job) => {
    const f = rawFor(id, endpoint, dl, job)
    return (a, oo) => f(a, { ...(oo ?? IN), cleanup: a[0] === 'frame' && a[1] === 'main' && a.length === 2 })
  }
  const guard = async (p) => {
    const r = await p
    return r === LOCK_TIMEOUT ? deadlineFail() : r
  }
  const sharedRun = (id, endpoint, args, o) => {
    // 글자를 넣는 모든 명령(target·focus·find)은 같은 탭의 앞 일(공유로 엔진에 줄 선 것 포함)이 끝난 뒤에 대상을 확인해야 하므로 독점으로 지난다(M10-1-gen 에서 focus, M10-7 에서 전체).
    const mode = inputKind(args) && !o?.helper ? 'exclusive' : 'shared'
    return guard(
      stateOf(id).lock[mode](() => {
        // 마감은 자물쇠를 기다렸든 안 기다렸든 같다: 이미 지났으면 엔진에 보내지 않고, 남았으면 엔진 한도는 남은 시간 안(D-14)
        return rawRun(id, endpoint, args, o)
      }, o?.deadline),
    )
  }
  const genOf = (id) => tabs.docGenOf?.(id) ?? 0
  const dialogOf = (id) => tabs.dialogOf?.(id)

  // 칸 정보(이름·출처): 앱이 탭의 프레임 목록에서 읽는다(없으면 null)
  const headsOf = (id) => {
    try {
      return typeof tabs.frameHeadsOf === 'function' ? tabs.frameHeadsOf(id) : null
    } catch {
      return null
    }
  }

  // 수명 표지(M9-6 must 1): 칸 요소 줄의 ref(mark). 엔진의 ref 는 칸 요소가 있는 동안 그 요소를 따라가고(snapshot 을 다시 떠도, 칸에 들어갔다 나와도 같음; name 을 맞바꾸거나 칸 순서를 바꿔도 요소를 따라감)
  // 요소가 바뀌면 새 번호가 된다. 그래서 이름·src·몇째로 찾은 칸의 ref 가 기억해 둔 것과 같을 때만 그 칸이라고 본다. 이름·src 는 머리 줄 글에만 쓴다.
  // 칸 정체(M9-2 고침): 지금 칸 안의 칸 요소마다 쪽 차례로 name 속성(없으면 src 속성)을 엔진에서 읽는다. 앱의 프레임 목록(생성 순서)은 쪽 차례와 다를 수 있어 짝짓기에 쓰지 않는다.
  // 같은 정체가 여럿이면 그 가운데 몇째인지(nth)와 모두 몇인지(total)를 함께 기억한다. 못 읽은 칸은 null(누를 때 거절).
  const attrOf = async (call, ref, attr) => {
    try {
      const r = await call(['get', 'attr', '@' + ref, attr])
      if (!r?.success) return null
      const v = r.data?.value
      return typeof v === 'string' ? v : v == null ? '' : null
    } catch {
      return null
    }
  }
  async function identsOf(call, tops) {
    const raws = await Promise.all(
      tops.map(async (t) => {
        if (!t.ref) return null
        const name = await attrOf(call, t.ref, 'name')
        if (name === null) return null
        if (name !== '') return { name, key: 'n:' + name, mark: t.ref }
        const src = await attrOf(call, t.ref, 'src')
        return src === null ? null : { name, key: 's:' + src, mark: t.ref }
      }),
    )
    const seen = new Map()
    const total = new Map()
    for (const r of raws) if (r) total.set(r.key, (total.get(r.key) ?? 0) + 1)
    return raws.map((r) => {
      if (!r) return null
      const nth = seen.get(r.key) ?? 0
      seen.set(r.key, nth + 1)
      return { name: r.name, key: r.key, nth, total: total.get(r.key), mark: r.mark }
    })
  }
  // 앱 프레임 목록에서 이 칸(이름)에 맞는 항목: 하나뿐이면 그것, 여럿이면 출처가 모두 같을 때만 출처를 쓰고 안쪽 칸 목록은 쓰지 않는다
  const headFor = (heads, ident) => {
    if (!ident || !Array.isArray(heads)) return null
    const c = heads.filter((h) => String(h?.name ?? '') === ident.name)
    if (c.length === 1) return c[0]
    if (c.length > 1 && c.every((h) => h.origin === c[0].origin)) return { name: ident.name, origin: c[0].origin }
    return null
  }

  // 한 칸 안의 요소 기억: 칸 안 칸 덩이는 건너뛰고, 같은 (역할, 이름) 가운데 몇째인지(nth)와 모두 몇인지(total)를 센다
  function register(map, path, chain, snapArgs, lines) {
    const seen = new Map()
    const mine = []
    for (let i = 0; i < lines.length; ) {
      const l = lines[i]
      if (l.isIframe) {
        let end = i + 1
        while (end < lines.length && (lines[end].raw.trim() === '' || lines[end].indent > l.indent)) end++
        i = end
        continue
      }
      if (l.ref && l.role) {
        const key = `${l.role}\u0000${l.name ?? ''}`
        const nth = seen.get(key) ?? 0
        seen.set(key, nth + 1)
        mine.push({ ref: l.ref, role: l.role, name: l.name ?? '', nth, key })
      }
      i++
    }
    for (const m of mine) {
      const old = map.get(m.ref)
      // 같은 ref 가 다른 칸에도 보이면 어느 쪽인지 알 수 없다: 누를 때 거절하게 표시한다(엉뚱한 요소를 말없이 누르지 않는다)
      const clash = old && !sameArr(old.path, path)
      map.set(m.ref, { path, chain, role: m.role, name: m.name, nth: m.nth, total: seen.get(m.key), snapArgs, poison: !!clash || old?.poison === true || chain.some((c) => !c) })
    }
  }

  // 엔진에 칸·스냅숏을 시키는 짧은 도우미(독점 안에서만 쓴다)
  const snapText = (r) => (r?.success && typeof r.data?.snapshot === 'string' ? r.data.snapshot : null)

  // 맨 칸에서 ent 의 칸까지 칸 정체(이름·src)로 다시 찾아 들어가, 그 칸의 새 스냅숏 글을 돌려준다. 정체가 같은 칸 수가 달라졌거나 못 읽으면 들어가지 않는다.
  async function walkTo(raw, ent, snapArgs) {
    const snap = async () => {
      const r = await raw(snapArgs, IN)
      return { text: snapText(r), data: r?.data }
    }
    const fm = await raw(['frame', 'main'])
    if (!fm?.success) return { err: REFIND_MSG }
    let s = await snap()
    let lastFr = null
    for (let d = 0; s.text !== null && d < ent.path.length; d++) {
      const tops = topIframes(parseSnapshot(s.text))
      const want = ent.chain?.[d]
      if (!want) return { err: FRAME_CHANGED_MSG }
      const ids = await identsOf((a) => raw(a, IN), tops)
      const same = tops.filter((_, i) => ids[i]?.key === want.key)
      const hit = same.length === want.total ? same[want.nth] : null
      if (!hit?.ref) return { err: FRAME_CHANGED_MSG }
      if (!want.mark || hit.ref !== want.mark) return { err: FRAME_CHANGED_MSG } // 같은 이름·src 의 다른 칸 요소(맞바꿈·순서 바뀜): 누르지 않는다
      const fr = await raw(['frame', '@' + hit.ref])
      if (!fr?.success) return { err: REFIND_MSG }
      lastFr = fr
      s = await snap()
    }
    if (s.text === null) return { err: REFIND_MSG }
    return { text: s.text, data: s.data, frame: lastFr }
  }

  // 칸을 옮겨 다니는 한 번의 일(독점 안)에서 쓰는 도우미 모음. base 가 있으면 맨 칸이 아니라 base.ent 칸(정체로 찾음)에서부터 순서로 들어간다.
  function makeSession(id, endpoint, args, { base = null, frameRefs = {}, dl, job = {} } = {}) {
    const t0 = Date.now()
    const cur = { path: null, text: null }
    const budget = { enters: 0 }
    const raw = rawFor(id, endpoint, dl, job)
    const snap = async () => {
      const r = await raw(args, IN)
      if (r?.success && r.data?.refs) Object.assign(frameRefs, r.data.refs)
      return r
    }
    // 맨 칸(또는 base 칸)에서부터 path 의 칸까지 들어가 그 칸의 새 스냅숏 글을 돌려준다(못 하면 null)
    const walk = async (path) => {
      let text
      let d0 = 0
      if (base) {
        const w = await walkTo(raw, base.ent, args)
        if (w.err) return null
        text = w.text
        d0 = base.ent.path.length
        cur.path = base.ent.path
        cur.text = text
      } else {
        const fm = await raw(['frame', 'main'])
        if (!fm?.success) return null
        text = snapText(await snap())
        if (text === null) return null
        cur.path = []
        cur.text = text
      }
      for (let d = d0; d < path.length; d++) {
        const it = topIframes(parseSnapshot(text))[path[d]]
        if (!it?.ref) return null
        const fr = await raw(['frame', '@' + it.ref])
        if (!fr?.success) {
          cur.path = null
          return null
        }
        const r = await snap()
        text = snapText(r)
        if (text === null) {
          cur.path = null
          return null
        }
        cur.path = path.slice(0, d + 1)
        cur.text = text
      }
      return text
    }
    const enter = async (parentPath, parentText, ordinal) => {
      if (budget.enters >= cfg.maxEnter) return { error: '칸이 너무 많아 여기부터는 들어가지 않았습니다' }
      if (Date.now() - t0 > cfg.deadlineMs) return { error: '시간 한도로 들어가지 않았습니다' }
      if (dialogOf(id)) return { error: '대화 상자가 떠 있어 들어가지 않았습니다' }
      budget.enters++
      let text = parentText
      if (!(cur.path && sameArr(cur.path, parentPath) && cur.text === parentText)) {
        text = await walk(parentPath)
        if (text === null) return { error: '칸까지 다시 들어가지 못했습니다' }
      }
      const it = topIframes(parseSnapshot(text))[ordinal]
      if (!it?.ref) return { error: '칸을 찾지 못했습니다' }
      const fr = await raw(['frame', '@' + it.ref])
      if (!fr?.success) {
        cur.path = null
        return { error: '칸에 들어가지 못했습니다' }
      }
      const r = await snap()
      const t = snapText(r)
      if (t === null) {
        cur.path = null
        return { error: '칸 스냅숏을 뜨지 못했습니다' }
      }
      cur.path = [...parentPath, ordinal]
      cur.text = t
      return { text: t, name: fr.data?.frame }
    }
    return { cur, raw, snap, walk, enter, frameRefs }
  }

  // 독점 일을 끝낼 때: 주 칸으로 나온 뒤 에이전트가 골라 둔 칸 맥락을 되돌린다(칸 ref 로 고른 맥락은 정체로 다시 찾는다)
  // skipRestore: 마감이 지났으면 고른 칸을 다시 찾아 들어가지 않고 풀어 둔다(칸 안에 들어간 채 남지 않는 것이 먼저)
  async function back(st, raw, skipRestore = false) {
    await raw(['frame', 'main']).catch(() => null)
    if (skipRestore) {
      st.ctx = null
      st.ctxEnt = null
    } else if (st.ctxEnt) {
      const w = await walkTo(raw, st.ctxEnt, st.snapArgs).catch(() => ({ err: REFIND_MSG }))
      if (w.err) {
        await raw(['frame', 'main']).catch(() => null)
        st.ctx = null
        st.ctxEnt = null
      }
    } else if (st.ctx && !String(st.ctx[0]).startsWith('@')) await raw(['frame', ...st.ctx]).catch(() => null)
    else st.ctx = null
  }

  // ── 이은 snapshot ──
  async function stitch(id, endpoint, args, o, viewOn = false) {
    const st = stateOf(id)
    const dl = o?.deadline
    const rawC = rawCFor(id, endpoint, dl == null ? undefined : dl + CLEANUP_MS, jobOf(o))
    const r0 = await sharedRun(id, endpoint, args, o)
    if (r0?.mabCode === DEADLINE_CODE) return r0
    const text0 = snapText(r0)
    if (text0 === null) return r0
    const tops0 = topIframes(parseSnapshot(text0))
    const vi = await Promise.resolve(tabs.viewInfoOf?.(id)).catch(() => null) // 화면 안 판정(M10-3)과 loc= 계산(M10-4): 탭 디버거로 읽기만. 자르기는 viewOn 일 때만
    const strictNow = !!tabs.strictOf?.(id)
    if (tops0.length === 0) {
      st.map = null // 칸이 없는 쪽: 칸 이음 일은 하지 않는다(M10-3 뒤에는 화면 안만 자른 글)
      st.fmap = null
      return trimOnly(r0, text0, vi, viewOn, strictNow)
    }
    const gen = genOf(id)
    const lines0 = parseSnapshot(text0)
    const inlineOk = (lines, t) => t.end > t.i + 1 && !lines.slice(t.i + 1, t.end).some((l) => l.isIframe)
    const needEnter = tops0.some((t) => !inlineOk(lines0, t))
    const frameRefs = {}
    const map = new Map()
    const fmap = new Map()
    const snapArgs = args
    let mainData = r0.data
    let out
    if (!needEnter) {
      out = await expand({ id, endpoint, o, args, map, fmap, snapArgs, frameRefs, cut: viewOn, strict: strictNow, enter: null, call: (a) => sharedRun(id, endpoint, a, { ...IN, ...jobOf(o), deadline: dl }) }, [], [], text0, headsOf(id), vi)
      st.stale = false
    } else {
      out = await guard(st.lock.exclusive(async () => {
        const S = makeSession(id, endpoint, args, { frameRefs, dl, job: jobOf(o) })
        const { cur, raw, snap } = S
        // 기준 스냅숏은 독점 안에서 새로 뜬다(앞 단계와 이 사이에 쪽이 바뀌었을 수 있다)
        await raw(['frame', 'main'])
        const rb = await snap()
        const base = snapText(rb)
        if (base === null) return null
        mainData = rb.data
        cur.path = []
        cur.text = base
        let res
        try {
          res = await expand({ id, endpoint, o, args, map, fmap, snapArgs, frameRefs, cut: viewOn, strict: strictNow, enter: S.enter, call: (a) => raw(a, IN), maxDepth: cfg.maxDepth }, [], [], base, headsOf(id), vi)
        } catch (e) {
          await rawC(['frame', 'main']).catch(() => null)
          throw e
        }
        // 끝: 주 칸으로 돌아와 새로 떠서 바깥 요소 ref 를 다시 쓸 수 있게 한다(마감이 지났으면 나오기만 하고 실패로 돌려준다)
        if (expired(dl)) {
          await rawC(['frame', 'main']).catch(() => null)
          st.stale = true
          return deadlineFail()
        }
        await rawC(['frame', 'main']) // 나오기는 확인 없이(대화 상자·사람 차례가 걸려도 칸 안에 남지 않는다)
        const rf = await raw(args, IN)
        if (rf?.success && rf.data?.refs) Object.assign(frameRefs, rf.data.refs)
        if (rf?.success) mainData = { ...mainData, removedRefs: rf.data.removedRefs ?? mainData.removedRefs }
        st.stale = false
        return res
      }, dl))
      if (out && Array.isArray(out) && o?.hold?.stop) return failR(o.hold.stop.error, o.hold.stop.code) // 끝맺음에서 대화 상자·사람 차례에 걸렸다: 이은 글을 성공으로 내지 않는다
      if (out?.mabCode === DEADLINE_CODE) return out
      if (out === null) return expired(dl) ? deadlineFail() : r0 // 기준을 못 떴으면 엔진의 첫 답 그대로
    }
    st.map = map
    st.fmap = fmap
    st.gen = gen
    st.snapArgs = snapArgs
    const hint = viewOn ? moreHint(vi, { side: !!out.side }) : null
    const text = (hint ? [...out, hint] : out).join('\n')
    const refs = pruneRefs({ ...frameRefs, ...(mainData.refs ?? {}) }, viewOn && vi ? text : null)
    return { ...r0, data: { ...mainData, refs, snapshot: text } }
  }

  // 칸이 없는 쪽: 엔진 스냅숏에서 화면 밖 줄을 빼고 끝 안내를 붙인다(화면 안 정보를 못 읽거나 줄을 못 맞추면 엔진 답 그대로)
  function trimOnly(r0, text0, vi, viewOn, strict) {
    const lines = parseSnapshot(text0)
    const vk = viewOn ? viewKeep(lines, vi) : null
    const locs = locFor(lines, vi, { strict })
    if (!vk && locs.size === 0) return r0
    const out = lines.map((l, i) => (locs.has(i) ? withLoc(l.raw, locs.get(i)) : l.raw)).filter((_, i) => !vk || vk.keep[i])
    const hint = vk ? moreHint(vi, { side: vk.side }) : null
    const text = (hint ? [...out, hint] : out).join('\n')
    return { ...r0, data: { ...r0.data, refs: vk ? pruneRefs(r0.data?.refs, text) : r0.data?.refs, snapshot: text } }
  }

  // path 칸의 스냅숏 글 text 를 이은 줄들로 바꾼다. 칸 줄은 머리 줄 + 들여 쓴 안쪽으로.
  async function expand(c, path, chain, text, heads, vnode = null, cnts = []) {
    const lines = parseSnapshot(text)
    register(c.map, path, chain, c.snapArgs, lines)
    const tops = topIframes(lines)
    // 칸 안으로 들어가기 전(지금 칸의 ref 가 살아 있을 때)에 칸마다 정체를 읽는다
    // 화면 안만(M10-3): 이 칸 문서의 화면 밖 줄은 뺀다(칸 머리 줄이 화면 밖이면 그 칸은 들어가 읽지도 않는다)
    const vk = vnode && c.cut !== false ? viewKeep(lines, vnode) : null
    const keep = vk?.keep ?? null
    const locs = path.length === 0 && vnode ? locFor(lines, vnode, { strict: !!c.strict }) : null // 주 문서 줄에만(M10-4)
    const idents = tops.length ? await identsOf(c.call, tops) : []
    const byStart = new Map(tops.map((t, k) => [t.i, { t, k }]))
    const out = []
    for (let i = 0; i < lines.length; ) {
      const hit = byStart.get(i)
      if (!hit) {
        if (!keep || keep[i]) out.push(locs?.has(i) ? withLoc(lines[i].raw, locs.get(i)) : lines[i].raw)
        i++
        continue
      }
      const { t, k } = hit
      if (keep && !keep[t.i]) {
        i = t.end // 화면 밖 칸: 들어가 읽지 않고 뺀다
        continue
      }
      const ident = idents[k]
      const head = headFor(heads, ident)
      const sub = [...chain, ident]
      const block = lines.slice(t.i + 1, t.end)
      const kidView = vnode && Array.isArray(vnode.kids) && vnode.kids.length === tops.length ? vnode.kids[k] : null
      let inner
      let innerSide = false
      const complete = block.length > 0 && !block.some((l) => l.isIframe)
      let name = ident?.name ?? head?.name ?? ''
      if (complete) {
        const base = Math.min(...block.filter((l) => l.raw.trim()).map((l) => l.indent))
        inner = block.filter((l) => l.raw.trim()).map((l) => l.raw.slice(base))
        register(c.map, [...path, k], sub, c.snapArgs, parseSnapshot(inner.join('\n')))
        const ik = kidView && c.cut !== false ? viewKeep(parseSnapshot(inner.join('\n')), kidView) : null // 칸 안 줄도 그 칸의 화면 안만
        if (ik) inner = inner.filter((_, x) => ik.keep[x])
        innerSide = !!ik?.side
      } else if (c.enter && path.length < (c.maxDepth ?? 6)) {
        const e = await c.enter(path, text, k)
        if (e.error) inner = [`- (칸 안을 읽지 못함: ${e.error})`]
        else {
          if (!name && e.name) name = e.name
          inner = await expand(c, [...path, k], sub, e.text, head?.kids, kidView, [...cnts, tops.length])
          innerSide = !!inner.side
        }
      } else inner = ['- (칸 안을 읽지 못함: 너무 깊거나 칸이 너무 많습니다)']
      if (kidView && c.cut !== false && !inner.some((l) => l.includes('칸 안을 읽지 못함'))) {
        const fh = moreHint(kidView, { frame: true, side: innerSide })
        if (fh) inner.push(fh)
      }
      if (t.ref && c.fmap) {
        const op = [...path, k]
        const old = c.fmap.get(t.ref)
        c.fmap.set(t.ref, { path: op, chain: sub, cnts: [...cnts, tops.length], ref: t.ref, name, origin: head?.origin, poison: (old && !sameArr(old.path, op)) || old?.poison === true || sub.some((x) => !x) })
      }
      out.push(headerLine(t.indent, { name, origin: head?.origin, ref: t.ref }, clip))
      for (const l of inner) out.push(l.trim() ? ' '.repeat(t.indent + 2) + l : l)
      i = t.end
    }
    out.side = !!vk?.side // 이 칸 문서에서 가로로 화면 밖이라 뺀 줄이 있었나(끝 안내용)
    return out
  }

  // ── 칸 안 ref 누르기 ──
  const refIndex = (args) => {
    for (let i = 1; i < args.length; i++) if (ELEMENT_REF.test(args[i])) return i
    return -1
  }

  async function lazyRun(id, endpoint, args, o, ent, at) {
    const st = stateOf(id)
    const dl = o?.deadline
    const rawC = rawCFor(id, endpoint, dl == null ? undefined : dl + CLEANUP_MS, jobOf(o))
    return guard(st.lock.exclusive(async () => {
      const raw = rawFor(id, endpoint, dl, jobOf(o))
      const fail = (error, code) => ({ success: false, data: null, error, ...(code ? { mabCode: code } : {}) })
      if (genOf(id) !== st.gen) return fail(DOC_CHANGED_MSG)
      if (ent.poison) return fail(REFIND_MSG)
      try {
        const w = await walkTo(raw, ent, ent.snapArgs ?? ['snapshot'])
        if (w.err) return expired(dl) ? deadlineFail() : fail(w.err)
        const text = w.text
        // 그 칸 자기 줄들 가운데 같은 역할·이름이 정확히 같은 수이고 몇째 것이 있어야 한다
        const lines = parseSnapshot(text)
        const mine = []
        for (let i = 0; i < lines.length; ) {
          if (lines[i].isIframe) {
            let end = i + 1
            while (end < lines.length && (lines[end].raw.trim() === '' || lines[end].indent > lines[i].indent)) end++
            i = end
            continue
          }
          if (lines[i].ref && lines[i].role === ent.role && (lines[i].name ?? '') === ent.name) mine.push(lines[i].ref)
          i++
        }
        if (mine.length !== ent.total || !mine[ent.nth]) return fail(REFIND_MSG)
        // 같은 이름 요소가 여럿이면 순서(몇째)만으로는 같은 요소라고 할 수 없다(DOM 순서만 바뀌어도 몇째가 다른 요소를 가리킨다):
        // 엔진 ref 는 요소를 따라가므로, 앞 snapshot 에서 고른 ref 가 그대로 그 자리에 있을 때만 누른다. 아니면 아무것도 누르지 않는다.
        if (ent.total > 1 && mine[ent.nth] !== args[at].slice(1)) return fail(REFIND_MSG)
        const next = args.slice()
        next[at] = '@' + mine[ent.nth]
        if (inputKind(next) === 'target') {
          // 글자를 넣는 순간 대상이 비밀번호 칸이 아님을 확인한다. 확인 못 하면 보내지 않는다.
          let ty
          try {
            ty = await raw(['get', 'attr', next[at], 'type'])
          } catch {
            ty = null
          }
          if (!ty?.success) return fail(messages.unconfirmed ?? SECRET_FRAME_INPUT_MSG, 'secret_unreadable')
          if (/password/i.test(JSON.stringify(ty.data ?? ''))) return fail(messages.secretInput ?? SECRET_FRAME_INPUT_MSG, 'secret_input')
        }
        // 칸을 도는 사이 사람에게 넘겼거나 대화 상자가 떴거나 쪽이 바뀌었으면 보내지 않는다(엔진 직전 마지막 확인)
        if (genOf(id) !== st.gen) return fail(DOC_CHANGED_MSG)
        const r = await raw(next, o)
        st.stale = true // 이 일로 엔진의 ref 표가 바뀌었다: 바깥 요소 ref 도 이제는 기억으로 찾는다
        return !r?.success && expired(dl) ? deadlineFail() : r
      } finally {
        await back(st, rawC, expired(dl))
        st.stale = true
      }
    }, dl))
  }

  // ── 칸만 보기 / 칸 고르기 ──
  const failR = (error, code) => ({ success: false, data: null, error, ...(code ? { mabCode: code } : {}) })
  const headsFor = (id, chain) => {
    let heads = headsOf(id)
    for (const ident of chain) {
      const h = headFor(heads, ident)
      if (!h) return null
      heads = h.kids
    }
    return heads
  }

  // 칸 문서의 화면 정보(M10-7 must 2): 맨 문서의 viewInfoOf 에서 칸 쪽 차례(path)로 kids 를 따라 내려간다. 칸 쪽 iframe 수가 snapshot 때와 다르면 짝을 못 믿으니 null(자르지 않음).
  const viewOfEnt = (vi, ent) => {
    let v = vi
    const cn = ent?.cnts
    if (!v || !Array.isArray(cn) || cn.length !== ent.path.length) return null
    for (let d = 0; d < ent.path.length; d++) {
      if (!Array.isArray(v.kids) || v.kids.length !== cn[d]) return null
      v = v.kids[ent.path[d]]
      if (!v) return null
    }
    return v
  }
  // `frame @eN` 으로 칸을 고른 뒤 엔진이 뜬 snapshot 도 그 칸의 화면 안만 남긴다(칸 쪽 읽기 실패·못 맞춤이면 엔진 답 그대로)
  async function trimCtx(id, r, ent) {
    if (!r?.success || typeof r.data?.snapshot !== 'string') return r
    const vi = await Promise.resolve(tabs.viewInfoOf?.(id)).catch(() => null)
    const vnode = viewOfEnt(vi, ent)
    const lines = parseSnapshot(r.data.snapshot)
    const vk = vnode ? viewKeep(lines, vnode) : null
    if (!vk) return r
    const out = lines.filter((_, i) => vk.keep[i]).map((l) => l.raw)
    const hint = moreHint(vnode, { frame: true, side: vk.side })
    const text = (hint ? [...out, hint] : out).join('\n')
    return { ...r, data: { ...r.data, refs: pruneRefs(r.data.refs, text), snapshot: text } }
  }

  // snapshot --frame @eN: 칸 머리 줄의 ref 가 가리키는 칸의 글만(그 안 칸은 들여 이어 붙임). 엔진 snapshot 에는 이 옵션이 없어 앱이 칸 정체로 찾아 들어가 떠 온다.
  async function frameView(id, endpoint, tok, rest, o, fullPage = false) {
    const st = stateOf(id)
    const dl = o?.deadline
    const rawC = rawCFor(id, endpoint, dl == null ? undefined : dl + CLEANUP_MS, jobOf(o))
    const ent = st.fmap?.get(tok.replace(/^@/, ''))
    if (!ent || ent.poison) return failR(FRAME_UNKNOWN_MSG)
    return guard(st.lock.exclusive(async () => {
      if (genOf(id) !== st.gen) return failR(DOC_CHANGED_MSG)
      const S = makeSession(id, endpoint, rest, { base: { ent }, dl, job: jobOf(o) })
      try {
        const w = await walkTo(S.raw, ent, rest)
        if (w.err) return expired(dl) ? deadlineFail() : failR(w.err)
        S.cur.path = ent.path
        S.cur.text = w.text
        const map = new Map()
        const fmap = new Map()
        const c = { id, endpoint, args: rest, map, fmap, snapArgs: rest, frameRefs: S.frameRefs, enter: S.enter, call: (a) => S.raw(a, IN), maxDepth: cfg.maxDepth }
        // 화면 안만(M10-7 must 2): 칸 문서 화면 정보를 읽어 이 칸의 화면 밖 줄을 뺀다(--full 이면 자르지 않는다)
        const vi = fullPage ? null : await Promise.resolve(tabs.viewInfoOf?.(id)).catch(() => null)
        const vnode = viewOfEnt(vi, ent)
        const inner = await expand(c, ent.path, ent.chain, w.text, headsFor(id, ent.chain), vnode, ent.cnts ?? [])
        if (expired(dl)) return deadlineFail()
        const fh = vnode && !inner.some((l) => l.includes('칸 안을 읽지 못함')) ? moreHint(vnode, { frame: true, side: inner.side }) : null
        const out = [headerLine(0, { name: ent.name, origin: ent.origin, ref: tok.replace(/^@/, '') }, clip), ...inner.map((l) => (l.trim() ? '  ' + l : l)), ...(fh ? ['  ' + fh] : [])]
        st.map = new Map([...(st.map ?? []), ...map])
        st.fmap = new Map([...(st.fmap ?? []), ...fmap])
        const text = out.join('\n')
        const refs0 = { ...S.frameRefs, ...(w.data?.refs ?? {}) }
        return { success: true, data: { ...(w.data ?? {}), refs: vnode ? pruneRefs(refs0, text) : refs0, snapshot: text } }
      } finally {
        await back(st, rawC, expired(dl))
        st.stale = true
      }
    }, dl))
  }

  // frame @eN: 칸 머리 줄의 ref 로 칸을 고른다. 엔진의 ref 표는 마지막 스냅숏 것이라 그대로 보내면 다른 칸을 고를 수 있어, 앱이 칸 정체로 찾아 들어가 골라 둔다.
  async function frameSelect(id, endpoint, tok, ent, o) {
    const st = stateOf(id)
    const dl = o?.deadline
    const rawC = rawCFor(id, endpoint, dl == null ? undefined : dl + CLEANUP_MS, jobOf(o))
    if (ent.poison) return failR(FRAME_UNKNOWN_MSG)
    return guard(st.lock.exclusive(async () => {
      if (genOf(id) !== st.gen) return failR(DOC_CHANGED_MSG)
      const raw = rawFor(id, endpoint, dl, jobOf(o))
      const w = await walkTo(raw, ent, st.snapArgs)
      if (w.err) {
        await rawC(['frame', 'main']).catch(() => null)
        st.ctx = null
        st.ctxEnt = null
        return expired(dl) ? deadlineFail() : failR(w.err)
      }
      st.ctx = [tok]
      st.ctxEnt = ent
      st.stale = true
      return w.frame ?? { success: true, data: { frame: ent.name } }
    }, dl))
  }

  // 이 탭의 snapshot 답에 나온 ref 번호를 기억한다(낡은 ref 와 모르는 ref 를 가르는 데만 쓴다). 쪽이 바뀌어도 지우지 않는다(탭을 닫을 때까지).
  const noteSeen = (st, data) => {
    if (!data || typeof data !== 'object') return
    for (const k of Object.keys(data.refs && typeof data.refs === 'object' ? data.refs : {})) st.seen.add(k)
    if (typeof data.snapshot === 'string') for (const m of data.snapshot.matchAll(/\bref=(e\d+)\b/g)) st.seen.add(m[1])
    if (st.seen.size > 20000) st.seen.delete(st.seen.values().next().value)
  }
  // 엔진이 "Unknown ref: eN" 으로 거절한 ref 동작만 한국어 안내로 바꾼다(그 밖의 엔진 오류 글은 그대로)
  async function run(id, endpoint, args, o0) {
    const o = { ...(o0 ?? {}), hold: {} }
    let r = await runInner(id, endpoint, args, o)
    // 엔진에 보내기 직전 확인(rawRun)에 걸려 일이 실패로 끝났으면 그 거절 꼴로 답한다(칸을 돌다 걸려도 human_turn·dialog_open 그대로)
    if (o.hold.stop && r && r.success === false) r = { success: false, data: null, error: o.hold.stop.error, mabCode: o.hold.stop.code }
    if (r?.success) noteSeen(stateOf(id), r.data)
    const unk = r && r.success === false && typeof r.error === 'string' ? /^Unknown ref: @?(e\d+)\s*$/.exec(r.error.trim()) : null
    if (unk && args.slice(1).some((a) => ELEMENT_REF.test(a))) {
      return { ...r, error: stateOf(id).seen.has(unk[1]) ? STALE_REF_MSG : UNKNOWN_REF_MSG('@' + unk[1]) }
    }
    return r
  }

  async function runInner(id, endpoint, args, o) {
    const st = stateOf(id)
    const cmd = args[0]
    // M10-3: 앱의 `snapshot --full` 은 "쪽 전체"(엔진의 --full 은 --delta 기준 새로 잡기라 --delta 와 함께 올 때만 엔진 뜻 그대로 넘긴다)
    let fullPage = false
    if (cmd === 'snapshot') {
      const deltaOn = args.some((a, i) => i > 0 && (a === '--delta' || String(a).startsWith('--delta=')))
      if (!deltaOn && args.includes('--full')) {
        fullPage = true
        args = args.filter((a, i) => i === 0 || a !== '--full')
      }
    }
    if (cmd === 'frame') {
      const ent = typeof args[1] === 'string' && ELEMENT_REF.test(args[1]) && st.fmap ? st.fmap.get(args[1].slice(1)) : null
      if (ent) return frameSelect(id, endpoint, args[1], ent, o)
      const r = await sharedRun(id, endpoint, args, o)
      if (r?.success) {
        st.ctx = args[1] && args[1] !== 'main' ? args.slice(1) : null
        st.ctxEnt = null
      }
      return r
    }
    if (NAV_CMDS.has(cmd)) {
      const r = await sharedRun(id, endpoint, args, o)
      st.map = null
      st.fmap = null
      st.ctx = null
      st.ctxEnt = null
      st.stale = false
      return r
    }
    if (cmd === 'snapshot') {
      const fi = args.findIndex((a, i) => i > 0 && (a === '--frame' || String(a).startsWith('--frame=')))
      if (fi > 0) {
        const eq = String(args[fi]).startsWith('--frame=')
        const tok = String(eq ? args[fi].slice(8) : (args[fi + 1] ?? ''))
        if (!/^@?e\d+$/.test(tok)) return failR('--frame 에는 칸 머리 줄(- frame …)의 ref(@eN)만 쓸 수 있습니다. mab --tab <id> snapshot 으로 보고 고르세요')
        const rest = args.filter((_, i) => i !== fi && (eq || i !== fi + 1))
        return frameView(id, endpoint, tok.startsWith('@') ? tok : '@' + tok, rest, o, fullPage)
      }
    }
    const at = st.map ? refIndex(args) : -1
    if (at >= 0) {
      const ent = st.map.get(args[at].slice(1))
      // 에이전트가 `frame @ref` 로 직접 칸에 들어가 있으면 그 칸 안 일은 엔진에 그대로(앱이 칸을 옮기지 않는다)
      const rawCtx = st.ctx && st.ctx[0]?.startsWith('@')
      if (ent && !rawCtx && (ent.path.length > 0 || st.stale)) return lazyRun(id, endpoint, args, o, ent, at)
    }
    if (cmd === 'snapshot') {
      const sel = args.some((a, i) => i > 0 && (a === '-s' || a === '--selector' || a.startsWith('--selector=') || a === '--delta' || a === '--frame'))
      if (!sel && !st.ctx) return stitch(id, endpoint, args, o, !fullPage)
      const ctxEnt = !sel && !fullPage ? st.ctxEnt : null // `frame @eN` 으로 고른 칸이면 그 칸의 화면 안만(M10-7 must 2)
      st.map = null
      if (ctxEnt) return trimCtx(id, await sharedRun(id, endpoint, args, o), ctxEnt)
    }
    return sharedRun(id, endpoint, args, o)
  }

  return {
    run,
    // 탭 독점 자물쇠 안에서 fn 을 돈다(글 넣기 한 자리). 자물쇠를 못 얻고 마감이 지나면 마감 답({ success:false, mabCode, error })
    exclusive: (id, fn, dl) => guard(stateOf(id).lock.exclusive(fn, dl)),
    // 독점을 ms 동안만 기다려 본다. 못 얻으면 fn 을 돌지 않고 { lockBusy: true }(대화 상자가 뜬 채 멈춘 앞 일이 자물쇠를 쥐고 있는 경우를 위해: 그 일은 이 대화 상자가 풀려야 끝난다)
    tryExclusive: async (id, fn, ms) => {
      const r = await stateOf(id).lock.exclusive(fn, Date.now() + ms)
      return r === LOCK_TIMEOUT ? { lockBusy: true } : r
    },
    // commands 가 쓰는 엔진 겉껍질: 모든 엔진 명령이 이 탭의 공유 자물쇠를 지난다(칸 옮기기와 섞이지 않게)
    engine: { run, killDaemon: (...a) => engine.killDaemon?.(...a) },
    forget(id) {
      states.delete(id)
    },
    // `frame @eN` 으로 고른 칸(앱이 정체로 기억한 것). 이름·번호로 고른 칸이나 고르지 않았으면 null
    ctxEntOf: (id) => states.get(id)?.ctxEnt ?? null,
    // 시험·보고용
    stateOf,
  }
}
