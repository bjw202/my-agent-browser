// M12-8 a-* 시험 공용(시험 파일 아님): 진짜 Spaces + 가짜 탭 + 가짜 엔진으로 createHandler 를 돌린다. 앱·운영체제 창 없음.
import { createHandler } from '../../../src/main/commands.mjs'
import { Spaces } from '../../../src/main/spaces.mjs'

export const ENDPOINT = `ws://127.0.0.1:49281/${'f'.repeat(64)}`
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const ZERO = { count: 0, focused: false, values: [], frames: false }

// over: 가짜 탭 함수 덮어쓰기(world 를 인자로 받는 함수 가능), engineFn: (args, log) => 엔진 답
export function world({ over = {}, engineFn = null } = {}) {
  const raw = new Map(); let n = 1
  const log = []; const labels = []
  const tabs = {
    async create({ url, owner = null, space = null, openedBy = 'agent', title = '' }) { const t = { id: `t${n++}`, url, title, owner, space, openedBy }; raw.set(t.id, t); return { ...t } },
    async close(id) { return raw.delete(id) },
    list: () => [...raw.values()].map((t) => ({ ...t })),
    get: (id) => raw.get(id) ?? null,
    assign(id, f) { Object.assign(raw.get(id), f); return true },
    endpointOf: () => ENDPOINT, dialogOf: () => null, takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/x', isLoading: () => false, commitCountOf: () => 0,
    cookieValuesOf: async () => [], allCookieValues: async () => [], emit: (ev, p) => { if (ev === 'label') labels.push(p) },
    raw,
  }
  const w = { tabs, raw, log, labels }
  Object.assign(tabs, typeof over === 'function' ? over(w) : over)
  const engine = { run: async (_id, _ep, args) => (log.push(args), engineFn ? engineFn(args, log, w) : { success: true, data: { ok: 1 } }), killDaemon: async () => {} }
  const spaces = new Spaces(tabs)
  w.spaces = spaces
  w.h = createHandler({ tabs, engine, spaces, settleMs: 0 })
  w.count = (cmd, sub) => log.filter((a) => a[0] === cmd && (sub === undefined || a[1] === sub)).length
  return w
}
