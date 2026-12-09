// (tests/m9-6-* 용 사본) M9-6-check 공용 가짜 탭·엔진(시험 파일 아님). tests/m9-2-frame-link.test.mjs 의 가짜 엔진 꼴을 본떴다.
// 진짜 엔진의 알려진 사실: 새 snapshot 은 앞 ref 를 지움, `frame @ref` 는 지금 칸 안의 칸 줄 ref 로만 들어감, 칸 요소의 name·src 는 get attr 로 읽힘.
// 보탠 것: delay 를 시험이 바꿀 수 있음(state.delay), 엔진 호출 옵션 timeoutMs 보다 오래 걸리면 실패로 돌려줌(진짜 엔진 한도 흉내).
import { createHandler } from '../src/main/commands.mjs'

export const EP = `ws://127.0.0.1:49230/${'d'.repeat(64)}`
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const item = (role, name, extra = {}) => ({ role, name, ...extra })
export const frame = (name, origin, items, kids = [], extra = {}) => ({ name, origin, items, kids, ...extra })
export const heads = (f) => f.kids.map((k) => ({ name: k.name, origin: k.origin, kids: heads(k) }))

export function makeEngine(page, state = { delay: 1 }) {
  let ctx = []
  const refIds = new Map()
  let next = 1
  const idOf = (o) => (refIds.has(o) ? refIds.get(o) : (refIds.set(o, 'e' + next++), refIds.get(o)))
  let valid = new Map()
  const log = [] // { args, ctx, at }
  const clicks = []
  const fills = []
  const frameAt = (path) => path.reduce((f, k) => f.kids[k], page)
  const cur = () => frameAt(ctx)
  const run = async (_id, _ep, args, o) => {
    const at = Date.now()
    const cap = o?.timeoutMs ?? 30_000
    const d = typeof state.delay === 'function' ? state.delay(args) : state.delay
    if (d > cap) { await sleep(cap); return { success: false, error: 'timeout', timedOut: true } }
    await sleep(d)
    log.push({ args, ctx: ctx.join('/'), at, cap })
    const cmd = args[0]
    if (cmd === 'frame') {
      if (args[1] === 'main') { ctx = []; return { success: true, data: { frame: 'main' } } }
      const el = valid.get(String(args[1]).replace(/^@/, ''))
      if (!el || el.kind !== 'frame') return { success: false, error: `Unknown ref: ${args[1]}` }
      ctx = [...ctx, el.index]
      return { success: true, data: { frame: el.frame.name } }
    }
    if (cmd === 'snapshot') {
      valid = new Map()
      const lines = []
      const f = cur()
      for (const it of f.items) {
        const ref = idOf(it)
        valid.set(ref, { kind: 'item', it })
        lines.push(`- ${it.role} "${it.name}" [ref=${ref}]`)
      }
      f.kids.forEach((k, index) => {
        const ref = idOf(k)
        valid.set(ref, { kind: 'frame', frame: k, index })
        lines.push(`- Iframe [ref=${ref}]`)
        if (k.inline && !k.kids.length) for (const it of k.items) {
          const r = idOf(it)
          valid.set(r, { kind: 'item', it })
          lines.push(`  - ${it.role} "${it.name}" [ref=${r}]`)
        }
      })
      return { success: true, data: { origin: 'http://x/', refs: {}, removedRefs: [], snapshot: lines.join('\n') } }
    }
    const refArg = args.find((a, i) => i > 0 && /^@e\d+$/.test(a))
    if (refArg) {
      const e = valid.get(refArg.slice(1))
      if (e?.kind === 'frame' && cmd === 'get' && args[1] === 'attr') return { success: true, data: { value: args[3] === 'name' ? (e.frame.name ?? '') : (e.frame.src ?? '') } }
      if (!e || e.kind !== 'item') return { success: false, error: `Unknown ref: ${refArg}` }
      if (cmd === 'click') return clicks.push(e.it.uid ?? e.it.name), { success: true, data: { clicked: refArg } }
      if (cmd === 'fill') return fills.push([e.it.name, args[2]]), { success: true, data: { filled: refArg } }
      if (cmd === 'get' && args[1] === 'attr') return { success: true, data: { value: e.it.type ?? 'text' } }
    }
    if (cmd === 'click') return clicks.push(args[1]), { success: true, data: { clicked: args[1] } }
    if (cmd === 'fill') return fills.push([args[1], args[2]]), { success: true, data: { filled: args[1] } }
    if (cmd === 'get' && args[1] === 'text') return { success: true, data: { text: 'ok' } }
    return { success: true, data: {} }
  }
  return { run, log, clicks, fills, ctxNow: () => ctx.join('/') }
}

export function setup(page, extraTabs = {}, state, handlerOpts = {}) {
  const eng = makeEngine(page, state)
  const tabs = {
    get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', docGenOf: () => 1,
    frameHeadsOf: () => heads(page),
    ...extraTabs,
  }
  const h = createHandler({ tabs, engine: { run: eng.run }, settleMs: 0, ...handlerOpts })
  const run = (args, tab = 't1') => h({ op: 'run', tab, args })
  return { eng, h, run }
}
export const refsOf = (snap, label) => [...snap.matchAll(new RegExp(`"${label}" \\[ref=(e\\d+)\\]`, 'g'))].map((m) => m[1])
