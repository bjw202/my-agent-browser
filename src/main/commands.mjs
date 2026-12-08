// mab 요청을 탭 관리(tabs)와 엔진(engine)으로 나눠 보낸다. 요청 꼴: { op, tab, args, url, session, cwd }.
// 결과 꼴: { ok: true, data } | { ok: false, error, code? }

const NO_TAB_HINT = '열린 탭 보기: mab tab list'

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
      const miss = tabOrError(req.tab)
      if (miss) return miss
      if (op === 'tab-show') return { ok: true, data: { shown: tabs.activate(req.tab), tab: req.tab } }
      await tabs.close(req.tab) // 데몬 close 는 tabs.beforeClose 에서 기다려 끝낸다(사람이 × 로 닫을 때도 같은 길)
      return { ok: true, data: { closed: req.tab } }
    }
    if (op === 'run') {
      if (!Array.isArray(req.args) || req.args.length === 0 || req.args.some((a) => typeof a !== 'string'))
        return { ok: false, code: 'usage', error: '명령이 비었습니다 (예: mab --tab t1 get title)' }
      // M0: 탭을 적지 않으면 지금 탭. (M1 에서 거절로 바뀐다: D-03)
      const id = req.tab || tabs.activeId
      if (!id) return { ok: false, code: 'no_tab', error: `열린 탭이 없습니다 (mab tab create --url <주소>)` }
      const miss = tabOrError(id)
      if (miss) return miss
      if (!tabs.endpointOf(id)) return { ok: false, code: 'not_ready', error: `탭 ${id} 가 아직 열리는 중입니다. 조금 뒤 다시 하세요`, tab: id }
      const r = await engine.run(id, tabs.endpointOf(id), req.args, { cwd: req.cwd })
      if (r.data && typeof r.data === 'object') delete r.data.lifecycle // 엔진 내부 사정: 에이전트 문맥만 늘린다
      return r.success ? { ok: true, data: r.data, tab: id } : { ok: false, error: r.error, tab: id }
    }
    return { ok: false, code: 'usage', error: `모르는 요청입니다: ${op}` }
  }
}
