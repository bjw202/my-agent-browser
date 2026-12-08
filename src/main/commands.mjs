// mab 요청을 탭 관리(tabs)와 엔진(engine)으로 나눠 보낸다. 요청 꼴: { op, tab, args, url, session, cwd }.
// 결과 꼴: { ok: true, data } | { ok: false, error, code? }

const NO_TAB_HINT = '열린 탭 보기: mab tab list'
// D-03(A): 탭을 적지 않은 명령은 거절한다. "지금 탭"으로 보내면 여러 에이전트가 서로의 탭을 읽는다(판정 보고에서 관찰).
export const NEED_TAB = `어느 탭인지 --tab <id>로 적으세요 (${NO_TAB_HINT})`

// 엔진에 넘기지 않는 옵션: 세션 이름·연결 대상·브라우저 띄우기를 바꾸면 이 탭이 아닌 곳에 붙거나,
// 이 앱이 닫지 못하는 데몬이 생기거나, 주인의 Chrome 을 건드릴 수 있다(M0-4 리뷰).
const BLOCKED_OPTIONS = new Set([
  '--session', '--namespace', '--cdp', '--cdp-headers', '--auto-connect', '--no-auto-connect', '--profile', '--state',
  '--headed', '--executable-path', '--extension', '--args', '--init-script', '--enable', '--allow-file-access',
  '-p', '--provider', '--device', '--engine', '--config', '--capture', '--proxy', '--proxy-bypass',
])
// 엔진에 넘기지 않는 명령: 조종 주소를 돌려주거나(get cdp-url), 다른 브라우저에 붙거나(connect), 토큰 없는 포트를 연다(stream, dashboard).
const BLOCKED_COMMANDS = new Set(['connect', 'stream', 'dashboard', 'session', 'install', 'upgrade', 'mcp'])
// 엔진의 tab 명령은 엔진 안의 번호(늘 t1 처럼 보임)를 돌려줘, 에이전트가 mab 탭 id 로 착각하면 남의 탭으로 간다(M1-3 리뷰).

export function blockedReason(args) {
  if (args[0] === 'tab') return '탭은 mab tab list / create / close / show 로 다루세요 (엔진의 tab 명령은 쓰지 않습니다)'
  if (BLOCKED_COMMANDS.has(args[0])) return `mab 에서는 쓰지 않는 명령입니다: ${args[0]}`
  if (args[0] === 'get' && args[1] === 'cdp-url') return '조종 주소는 mab 밖으로 내보내지 않습니다'
  const bad = args.find((a) => BLOCKED_OPTIONS.has(a.split('=')[0]))
  if (bad) return `mab 에서는 쓰지 않는 엔진 옵션입니다: ${bad.split('=')[0]} (탭은 --tab 을 명령 앞에 적으세요)`
  return null
}

// 답에 다리 주소의 토큰이 섞여 나오면 가린다(엔진이 오류 글에 주소를 넣는 경우까지).
export function redact(value, endpoint) {
  const token = endpoint && new URL(endpoint).pathname.replace(/^\//, '')
  if (!token) return value
  return JSON.parse(JSON.stringify(value ?? null).split(token).join('<가림>'))
}

export function createHandler({ tabs, engine }) {
  const tabOrError = (id) => {
    const tab = id && tabs.get(id)
    return tab ? null : { ok: false, code: 'no_tab', error: `탭 ${id} 가 없습니다 (${NO_TAB_HINT})` }
  }
  return async function handle(req) {
    const op = req?.op
    if (op === 'tab-list') return { ok: true, data: { tabs: tabs.list() } }
    if (op === 'tab-create') {
      const url = typeof req.url === 'string' && req.url ? req.url : 'about:blank'
      const info = await tabs.create({ url, owner: typeof req.session === 'string' && req.session ? req.session : null, activate: true })
      return { ok: true, data: info }
    }
    if (op === 'tab-close' || op === 'tab-show') {
      if (typeof req.tab !== 'string' || !req.tab.trim()) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(req.tab)
      if (miss) return miss
      if (op === 'tab-show') return { ok: true, data: { shown: tabs.activate(req.tab), tab: req.tab } }
      await tabs.close(req.tab) // 데몬 close 는 tabs.beforeClose 에서 기다려 끝낸다(사람이 × 로 닫을 때도 같은 길)
      return { ok: true, data: { closed: req.tab } }
    }
    if (op === 'run') {
      if (!Array.isArray(req.args) || req.args.length === 0 || req.args.some((a) => typeof a !== 'string'))
        return { ok: false, code: 'usage', error: '명령이 비었습니다 (예: mab --tab t1 get title)' }
      const blocked = blockedReason(req.args)
      if (blocked) return { ok: false, code: 'usage', error: blocked }
      const id = typeof req.tab === 'string' ? req.tab.trim() : ''
      if (!id) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(id)
      if (miss) return miss
      if (!tabs.endpointOf(id)) return { ok: false, code: 'not_ready', error: `탭 ${id} 가 아직 열리는 중입니다. 조금 뒤 다시 하세요`, tab: id }
      const endpoint = tabs.endpointOf(id)
      const r = await engine.run(id, endpoint, req.args, { cwd: req.cwd })
      if (r.data && typeof r.data === 'object') delete r.data.lifecycle // 엔진 내부 사정(주소도 들어 있다): 내보내지 않는다
      return r.success ? { ok: true, data: redact(r.data, endpoint), tab: id } : { ok: false, error: redact(r.error, endpoint), tab: id }
    }
    return { ok: false, code: 'usage', error: `모르는 요청입니다: ${op}` }
  }
}
