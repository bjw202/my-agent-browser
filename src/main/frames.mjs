// 칸 잇기(M9-2, D-15 A): `snapshot` 한 번에 모든 칸(frameset·iframe, 칸 안 칸, 다른 출처 칸)의 글과 누를 곳을 보여 주고,
// 거기서 고른 `@eN` 을 바로 누르게 한다. 운영체제를 모르는 층이다(엔진 실행·탭 정보는 받아 쓴다).
//
// 길 하나: 앱이 칸마다 엔진 스냅숏을 떠서 칸 머리 줄 아래 들여 이어 붙인다. 이은 글은 엔진 답의 data.snapshot 한 글이고,
// 그 답은 commands 의 마지막 출력 관문(maskPolicy)을 한 번 지난다 — 이 모듈은 출력 길을 따로 만들지 않는다.
// 엔진은 새 snapshot 을 뜨면 앞 ref 를 지우므로(removedRefs), 칸 안 ref 는 "어느 칸(칸 순서 사슬)의 어떤 요소(역할·이름·몇째)" 인지를
// 기억했다가 누를 때 그 칸으로 들어가 새 ref 로 바꿔 누르고 나온다. 못 찾거나 모호하면 누르지 않고 다시 snapshot 하라는 한 줄 실패.
// 칸 옮기기(`frame`)는 탭마다 한 번에 하나만: 칸 옮기기 일은 그 탭의 독점, 보통 명령은 공유(읽기·쓰기 자물쇠).
// 이 모듈이 부르는 엔진 명령은 frame·snapshot·get attr·사용자의 동작 명령뿐이다(eval 같은 막힌 일은 쓰지 않는다).

const ELEMENT_REF = /^@e\d+$/
const REF_IN_LINE = /\bref=(e\d+)\b/
const NAV_CMDS = new Set(['open', 'navigate', 'goto', 'back', 'forward', 'reload', 'pushstate'])

export const STITCH_DEFAULTS = { deadlineMs: 20_000, maxEnter: 60, maxDepth: 6 }
export const REFIND_MSG = '칸 안에서 이 요소를 다시 찾지 못했거나 같은 요소가 여럿이라 고를 수 없어 누르지 않았습니다. mab --tab <id> snapshot 으로 다시 보고 고르세요'
export const FRAME_CHANGED_MSG = '칸 구성이 바뀌어 앞 snapshot 의 칸 안 ref 가 어느 칸 것인지 확인하지 못해 누르지 않았습니다. mab --tab <id> snapshot 으로 다시 보고 고르세요'
export const DOC_CHANGED_MSG = '쪽이 바뀌어 앞 snapshot 의 칸 안 ref 를 쓸 수 없습니다. mab --tab <id> snapshot 으로 다시 보고 고르세요'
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

const sameArr = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
const clean = (s, n) => String(s ?? '').replace(/["\r\n]+/g, ' ').trim().slice(0, n)

// 칸 머리 줄: `- frame "이름" (출처) [ref=eN]:`
export function headerLine(indent, { name, origin, ref }) {
  const parts = ['- frame']
  const n = clean(name, 60)
  if (n) parts.push(`"${n}"`)
  const o = clean(origin, 80)
  if (o) parts.push(`(${o})`)
  if (ref) parts.push(`[ref=${ref}]`)
  return `${' '.repeat(indent)}${parts.join(' ')}:`
}

// ── 탭마다 읽기·쓰기 자물쇠 ──
// 보통 엔진 명령은 공유(서로 겹쳐도 됨), 칸을 옮겨 가며 도는 일은 독점. 차례는 들어온 순서(독점이 기다리면 뒤 공유도 기다린다).
function makeLock() {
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
  const take = (exclusive, fn) =>
    new Promise((resolve, reject) => {
      q.push({
        exclusive,
        go: () =>
          Promise.resolve()
            .then(fn)
            .then(resolve, reject)
            .finally(() => {
              if (exclusive) writer = false
              else readers--
              pump()
            }),
      })
      pump()
    })
  return { shared: (fn) => take(false, fn), exclusive: (fn) => take(true, fn) }
}

// inputKind(args): 글자를 넣는 명령인지 가르는 commands 의 판정(넣는 순간 확인 M9-5 와 같은 기준). messages: 거절 글(commands 의 것).
export function createFrameLink({ engine, tabs = {}, opts = {}, inputKind = () => null, messages = {} }) {
  const cfg = { ...STITCH_DEFAULTS, ...opts }
  const IN = { timeoutMs: 10_000 } // 앱이 칸을 옮기며 하는 일 하나의 시간 한도(D-14: 60초 넘게 멈춘 명령 없음)
  const states = new Map()
  const stateOf = (id) => {
    let s = states.get(id)
    if (!s) states.set(id, (s = { lock: makeLock(), map: null, gen: 0, snapArgs: ['snapshot'], ctx: null, stale: false }))
    return s
  }
  // 엔진에 보낼 옵션에서 앱 안 표지(recheck)는 뗀다
  const rawRun = (id, endpoint, args, o) => engine.run(id, endpoint, args, o && 'recheck' in o ? { cwd: o.cwd, timeoutMs: o.timeoutMs } : o)
  const sharedRun = (id, endpoint, args, o) => stateOf(id).lock.shared(() => rawRun(id, endpoint, args, o))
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
        if (name !== '') return { name, key: 'n:' + name }
        const src = await attrOf(call, t.ref, 'src')
        return src === null ? null : { name, key: 's:' + src }
      }),
    )
    const seen = new Map()
    const total = new Map()
    for (const r of raws) if (r) total.set(r.key, (total.get(r.key) ?? 0) + 1)
    return raws.map((r) => {
      if (!r) return null
      const nth = seen.get(r.key) ?? 0
      seen.set(r.key, nth + 1)
      return { name: r.name, key: r.key, nth, total: total.get(r.key) }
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

  // ── 이은 snapshot ──
  async function stitch(id, endpoint, args, o) {
    const st = stateOf(id)
    const r0 = await sharedRun(id, endpoint, args, o)
    const text0 = snapText(r0)
    if (text0 === null) return r0
    const tops0 = topIframes(parseSnapshot(text0))
    if (tops0.length === 0) {
      st.map = null // 칸이 없는 쪽: 엔진 답 그대로(글도 시간도 같다)
      return r0
    }
    const gen = genOf(id)
    const lines0 = parseSnapshot(text0)
    const inlineOk = (lines, t) => t.end > t.i + 1 && !lines.slice(t.i + 1, t.end).some((l) => l.isIframe)
    const needEnter = tops0.some((t) => !inlineOk(lines0, t))
    const frameRefs = {}
    const map = new Map()
    const snapArgs = args
    let mainData = r0.data
    let out
    if (!needEnter) {
      out = await expand({ id, endpoint, o, args, map, snapArgs, frameRefs, enter: null, call: (a) => sharedRun(id, endpoint, a, IN) }, [], [], text0, headsOf(id))
      st.stale = false
    } else {
      out = await st.lock.exclusive(async () => {
        const t0 = Date.now()
        const cur = { path: null, text: null }
        const budget = { enters: 0 }
        const raw = (a, oo) => rawRun(id, endpoint, a, oo ?? IN)
        const snap = async () => {
          const r = await raw(args, IN)
          if (r?.success && r.data?.refs) Object.assign(frameRefs, r.data.refs)
          return r
        }
        // 맨 칸에서부터 path 의 칸까지 들어가 그 칸의 새 스냅숏 글을 돌려준다(못 하면 null)
        const walk = async (path) => {
          const fm = await raw(['frame', 'main'])
          if (!fm?.success) return null
          let text = snapText(await snap())
          if (text === null) return null
          cur.path = []
          cur.text = text
          for (let d = 0; d < path.length; d++) {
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
        // 기준 스냅숏은 독점 안에서 새로 뜬다(앞 단계와 이 사이에 쪽이 바뀌었을 수 있다)
        await raw(['frame', 'main'])
        const rb = await snap()
        const base = snapText(rb)
        if (base === null) return null
        mainData = rb.data
        cur.path = []
        cur.text = base
        const res = await expand({ id, endpoint, o, args, map, snapArgs, frameRefs, enter, call: (a) => raw(a, IN), maxDepth: cfg.maxDepth }, [], [], base, headsOf(id))
        // 끝: 주 칸으로 돌아와 새로 떠서 바깥 요소 ref 를 다시 쓸 수 있게 한다
        await raw(['frame', 'main'])
        const rf = await raw(args, IN)
        if (rf?.success && rf.data?.refs) Object.assign(frameRefs, rf.data.refs)
        if (rf?.success) mainData = { ...mainData, removedRefs: rf.data.removedRefs ?? mainData.removedRefs }
        st.stale = false
        return res
      })
      if (out === null) return r0 // 기준을 못 떴으면 엔진의 첫 답 그대로
    }
    st.map = map
    st.gen = gen
    st.snapArgs = snapArgs
    const refs = { ...frameRefs, ...(mainData.refs ?? {}) }
    return { ...r0, data: { ...mainData, refs, snapshot: out.join('\n') } }
  }

  // path 칸의 스냅숏 글 text 를 이은 줄들로 바꾼다. 칸 줄은 머리 줄 + 들여 쓴 안쪽으로.
  async function expand(c, path, chain, text, heads) {
    const lines = parseSnapshot(text)
    register(c.map, path, chain, c.snapArgs, lines)
    const tops = topIframes(lines)
    // 칸 안으로 들어가기 전(지금 칸의 ref 가 살아 있을 때)에 칸마다 정체를 읽는다
    const idents = tops.length ? await identsOf(c.call, tops) : []
    const byStart = new Map(tops.map((t, k) => [t.i, { t, k }]))
    const out = []
    for (let i = 0; i < lines.length; ) {
      const hit = byStart.get(i)
      if (!hit) {
        out.push(lines[i].raw)
        i++
        continue
      }
      const { t, k } = hit
      const ident = idents[k]
      const head = headFor(heads, ident)
      const sub = [...chain, ident]
      const block = lines.slice(t.i + 1, t.end)
      let inner
      const complete = block.length > 0 && !block.some((l) => l.isIframe)
      let name = ident?.name ?? head?.name ?? ''
      if (complete) {
        const base = Math.min(...block.filter((l) => l.raw.trim()).map((l) => l.indent))
        inner = block.filter((l) => l.raw.trim()).map((l) => l.raw.slice(base))
        register(c.map, [...path, k], sub, c.snapArgs, parseSnapshot(inner.join('\n')))
      } else if (c.enter && path.length < (c.maxDepth ?? 6)) {
        const e = await c.enter(path, text, k)
        if (e.error) inner = [`- (칸 안을 읽지 못함: ${e.error})`]
        else {
          if (!name && e.name) name = e.name
          inner = await expand(c, [...path, k], sub, e.text, head?.kids)
        }
      } else inner = ['- (칸 안을 읽지 못함: 너무 깊거나 칸이 너무 많습니다)']
      out.push(headerLine(t.indent, { name, origin: head?.origin, ref: t.ref }))
      for (const l of inner) out.push(l.trim() ? ' '.repeat(t.indent + 2) + l : l)
      i = t.end
    }
    return out
  }

  // ── 칸 안 ref 누르기 ──
  const refIndex = (args) => {
    for (let i = 1; i < args.length; i++) if (ELEMENT_REF.test(args[i])) return i
    return -1
  }

  async function lazyRun(id, endpoint, args, o, ent, at) {
    const st = stateOf(id)
    return st.lock.exclusive(async () => {
      const raw = (a, oo) => rawRun(id, endpoint, a, oo ?? IN)
      const fail = (error, code) => ({ success: false, data: null, error, ...(code ? { mabCode: code } : {}) })
      if (genOf(id) !== st.gen) return fail(DOC_CHANGED_MSG)
      const ctx = st.ctx
      const snap = async () => snapText(await raw(ent.snapArgs ?? ['snapshot'], IN))
      if (ent.poison) return fail(REFIND_MSG)
      let text = null
      const back = async () => {
        await raw(['frame', 'main']).catch(() => null)
        if (ctx) await raw(['frame', ...ctx]).catch(() => null)
      }
      try {
        const fm = await raw(['frame', 'main'])
        if (!fm?.success) return fail(REFIND_MSG)
        text = await snap()
        for (let d = 0; text !== null && d < ent.path.length; d++) {
          // 몇째 칸이 아니라 정체(이름·src)로 칸을 다시 찾는다. 정체가 같은 칸 수가 달라졌거나 못 읽으면 누르지 않는다
          const tops = topIframes(parseSnapshot(text))
          const want = ent.chain?.[d]
          if (!want) return fail(FRAME_CHANGED_MSG)
          const ids = await identsOf((a) => raw(a, IN), tops)
          const same = tops.filter((_, i) => ids[i]?.key === want.key)
          const hit = same.length === want.total ? same[want.nth] : null
          const it = hit
          if (!it?.ref) return fail(FRAME_CHANGED_MSG)
          const fr = await raw(['frame', '@' + it.ref])
          if (!fr?.success) return fail(REFIND_MSG)
          text = await snap()
        }
        if (text === null) return fail(REFIND_MSG)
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
        const stop = o?.recheck?.()
        if (stop) return { success: false, data: null, error: stop.error, mabCode: stop.code }
        if (genOf(id) !== st.gen) return fail(DOC_CHANGED_MSG)
        const r = await raw(next, o)
        st.stale = true // 이 일로 엔진의 ref 표가 바뀌었다: 바깥 요소 ref 도 이제는 기억으로 찾는다
        return r
      } finally {
        await back()
        st.stale = true
      }
    })
  }

  async function run(id, endpoint, args, o) {
    const st = stateOf(id)
    const cmd = args[0]
    if (cmd === 'frame') {
      const r = await sharedRun(id, endpoint, args, o)
      if (r?.success) st.ctx = args[1] && args[1] !== 'main' ? args.slice(1) : null
      return r
    }
    if (NAV_CMDS.has(cmd)) {
      const r = await sharedRun(id, endpoint, args, o)
      st.map = null
      st.ctx = null
      st.stale = false
      return r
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
      if (!sel && !st.ctx) return stitch(id, endpoint, args, o)
      st.map = null
    }
    return sharedRun(id, endpoint, args, o)
  }

  return {
    run,
    // commands 가 쓰는 엔진 겉껍질: 모든 엔진 명령이 이 탭의 공유 자물쇠를 지난다(칸 옮기기와 섞이지 않게)
    engine: { run, killDaemon: (...a) => engine.killDaemon?.(...a) },
    forget(id) {
      states.delete(id)
    },
    // 시험·보고용
    stateOf,
  }
}
