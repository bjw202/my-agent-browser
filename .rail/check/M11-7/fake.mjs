// M11-7 시험 공용(시험 파일 아님): 가짜 탭·가짜 엔진으로 createHandler 를 돌린다. 앱·운영체제 창은 쓰지 않는다.
import { createHandler } from '../../../src/main/commands.mjs'

export const ENDPOINT = `ws://127.0.0.1:49271/${'e'.repeat(64)}`
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// over: 가짜 탭 함수 덮어쓰기, engineFn: (args, log) => 엔진 답(기본 성공)
export function makeFake(over = {}, engineFn = null) {
  const log = [] // 엔진 호출 [args…]
  const tabs = {
    get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, takeReceipt: () => ({}),
    urlOf: () => 'http://127.0.0.1:9/x', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [],
    ...over,
  }
  const engine = { run: async (_id, _ep, args) => (log.push(args), engineFn ? engineFn(args, log) : { success: true, data: { ok: 1 } }), killDaemon: async () => {} }
  const handle = createHandler({ tabs, engine, settleMs: 0 })
  return { handle, log, tabs, run: (args, cwd = '/tmp') => handle({ op: 'run', tab: 't1', args, cwd }) }
}
export const engineOf = (log, cmd) => log.filter((a) => a[0] === cmd)
