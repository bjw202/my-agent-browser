// 작업 공간(D-09 A): 한 가지 일을 위해 에이전트가 여는 탭 묶음(id s1 같은). 탭 id 는 앱 전체의 t# 그대로 쓴다.
// 탭 주인: openedBy 가 'agent'(에이전트가 열거나 새 창으로 생김) 또는 'human'(사람이 열었거나 돌려받은 탭).
// 사람 탭은 작업 공간에 받아 쓰기(adopt) 전에는 닫지 않는다. 끝내기(finish)는 남길 탭을 사람에게 돌려주고 나머지 에이전트 탭을 닫는다.
// 운영체제를 모르는 층이다: tabs 의 create·close·get·list·assign 만 쓴다.

export const HUMAN_TAB = (id) => `탭 ${id} 는 사람 탭입니다(사람이 열었거나 돌려준 탭). 쓰려면 먼저 mab tab adopt ${id} --space <작업 공간>`

// M12-2: 작업 공간 탭 수 한도(기본 10, 환경 변수 MAB_SPACE_MAX_TABS)와 주인 없음 판정(마지막 활동에서 MAB_SPACE_IDLE_MS, 기본 15분). 부를 때마다 읽는다(시험이 바꿈).
export const DEFAULT_SPACE_MAX_TABS = 10
export const DEFAULT_SPACE_IDLE_MS = 15 * 60_000
const warned = new Set()
// 잘못된 값(0·음수·글자)이면 기본값으로 돌아가고 같은 값은 한 번만 경고 한 줄(앱 기록)
const posInt = (v, d, name) => {
  if (v === undefined || v === '') return d
  const n = Number(v)
  if (Number.isInteger(n) && n >= 1) return n
  if (name && !warned.has(`${name}=${v}`)) { warned.add(`${name}=${v}`); console.warn(`[mab] ${name} 값이 올바르지 않아 기본값 ${d} 를 씁니다(1 이상의 정수여야 함)`) }
  return d
}
export const spaceMaxTabs = (env = process.env) => posInt(env.MAB_SPACE_MAX_TABS, DEFAULT_SPACE_MAX_TABS, 'MAB_SPACE_MAX_TABS')
export const spaceIdleMs = (env = process.env) => posInt(env.MAB_SPACE_IDLE_MS, DEFAULT_SPACE_IDLE_MS, 'MAB_SPACE_IDLE_MS')

export class Spaces {
  #next = 1
  #spaces = new Map()
  #last = new Map() // 작업 공간 id → 마지막 활동 시각
  #busy = new Map() // 작업 공간 id → 지금 돌고 있는 명령 수
  #waiting = new Set() // 사람 차례·대화 상자를 기다리는 것으로 마지막에 본 작업 공간 id
  #agentMade = new Set() // 남긴 뒤 되찾은 에이전트 탭 id: 다시 finish --keep 해도 표지를 단다(M12-8 리뷰 must 9). openedBy 는 사람으로 둔다.
  #left = new Map() // 탭 id → 끝낸 작업 공간 id(finish --keep 으로 남긴 에이전트 탭의 표지)

  constructor(tabs) {
    this.tabs = tabs
  }

  get(id) {
    return this.#spaces.get(id) ?? null
  }

  // 새 작업 공간은 탭 하나를 가지고 시작한다(그 탭을 goto 로 쓰고, 더 필요할 때만 newTab).
  async create({ name, url = 'about:blank' } = {}) {
    const id = `s${this.#next++}`
    const label = typeof name === 'string' && name.trim() ? name.trim().slice(0, 40) : id
    this.#spaces.set(id, { id, name: label })
    this.#last.set(id, Date.now())
    let tab
    try {
      tab = await this.tabs.create({ url, owner: label, space: id, openedBy: 'agent', activate: true })
    } catch (e) {
      // 첫 탭을 못 열면 빈 작업 공간을 남기지 않는다(M12-6-fix3)
      this.#spaces.delete(id)
      this.#last.delete(id)
      throw e
    }
    return { space: id, name: label, tab: tab.id }
  }

  // 사람 차례(humanTurn)나 대화 상자(dialog)가 열린 탭이 있으면 사람을 기다리는 살아 있는 작업 공간이다.
  // 기다림이 풀린 것을 처음 본 때를 마지막 활동으로 해 조용한 시간을 다시 센다. 읽기만 한다(tabs 가 주는 목록 필드).
  #observe(id, now = Date.now()) {
    const waiting = this.tabsOf(id).some((t) => t.humanTurn || t.dialog)
    if (waiting) this.#waiting.add(id)
    else if (this.#waiting.delete(id)) this.#last.set(id, now)
    return waiting
  }

  // 그 작업 공간에 닿는 명령이 시작되면 부르고, 끝나면 돌려준 함수를 부른다. 도는 동안은 늘 살아 있다.
  begin(id) {
    if (!this.#spaces.has(id)) return () => {}
    this.#observe(id)
    this.#last.set(id, Date.now())
    this.#busy.set(id, (this.#busy.get(id) ?? 0) + 1)
    let done = false
    return () => {
      if (done) return
      done = true
      this.#busy.set(id, Math.max(0, (this.#busy.get(id) ?? 1) - 1))
      this.#last.set(id, Date.now())
    }
  }

  abandoned(id, now = Date.now()) {
    if (!this.#spaces.has(id)) return false
    if (this.#observe(id, now)) return false
    // 마지막 활동: 명령·조회 시각과, 탭이 알리는 사람 차례·대화 상자가 닫힌 시각(waitEndedAt) 중 늦은 것(M12-8 리뷰 must 3)
    const last = Math.max(this.#last.get(id) ?? 0, ...this.tabsOf(id).map((t) => (typeof t.waitEndedAt === 'number' ? t.waitEndedAt : 0)), this.tabs.lastWaitEndedOf?.(id) ?? 0) // 닫힌 탭의 값은 탭 관리자가 공간별로 남긴다(M12 감사 must 1)
    return !(this.#busy.get(id) > 0) && now - last >= spaceIdleMs()
  }

  // 닫을 만한 탭(에이전트가 연 것만, 사람 탭은 넣지 않는다)
  closeCandidates(id) {
    return this.tabsOf(id).filter((t) => t.openedBy !== 'human' || this.#agentMade.has(t.id)) // 끝냄에서 되찾은 에이전트 탭도 포함(M12 감사 must 8)
  }

  // 탭을 더 만들거나 받을 자리: 한도에 닿으면 { limit, count }
  full(id, adding = 1) {
    const limit = spaceMaxTabs()
    const count = this.tabsOf(id).length
    return count + adding > limit ? { limit, count } : null
  }

  // 되찾을 수 있는 탭: 끝낸 작업 공간에서 남긴 탭, 주인 없는 작업 공간의 에이전트 탭. 사람이 연 탭은 없다.
  reclaimable(now = Date.now()) {
    const all = this.tabs.list()
    const out = []
    for (const [tab, from] of [...this.#left]) {
      const t = all.find((x) => x.id === tab)
      if (!t || t.space || t.openedBy !== 'human') this.#left.delete(tab)
      else out.push({ tab, title: t.title ?? '', url: t.url ?? '', space: from, reason: '끝냄' })
    }
    for (const sp of this.#spaces.values()) {
      if (!this.abandoned(sp.id, now)) continue
      for (const t of this.closeCandidates(sp.id)) out.push({ tab: t.id, title: t.title ?? '', url: t.url ?? '', space: sp.id, reason: '주인 없음' })
    }
    return out
  }

  // ids: 탭 id 나 작업 공간 id(그 작업 공간의 되찾을 탭 전부). 받을 곳(into)은 살아 있는 내 작업 공간.
  reclaim(ids, intoId) {
    const into = this.#spaces.get(intoId)
    if (!into) return { error: `작업 공간 ${intoId} 가 없습니다 (mab space create 로 내 작업 공간을 만드세요)` }
    const can = this.reclaimable()
    const picked = []
    const sources = new Set()
    for (const id of ids) {
      const hit = this.#spaces.has(id) ? can.filter((c) => c.space === id && c.reason === '주인 없음') : can.filter((c) => c.tab === id)
      if (!hit.length) {
        return { code: 'not_reclaimable', error: `${id} 는 되찾을 수 없습니다(주인이 있는 작업 공간·사람이 연 탭·없는 id). 되찾을 수 있는 것: mab space reclaim, 받기: mab space reclaim <탭 또는 작업 공간> --into ${intoId}` }
      }
      for (const h of hit) if (!picked.some((p) => p.tab === h.tab)) picked.push(h)
    }
    if (picked.some((p) => p.space === intoId)) return { code: 'usage', error: `${intoId} 는 받을 작업 공간 자신입니다. 되찾을 곳은 다른 작업 공간입니다 (mab space reclaim)` }
    const full = this.full(intoId, picked.length)
    if (full) return { code: 'tab_limit', error: `작업 공간 ${intoId} 는 탭 ${full.count}개이고 한도가 ${full.limit}개라 ${picked.length}개를 더 받을 수 없습니다`, space: intoId }
    for (const p of picked) {
      // 끝냄에서 되찾은 탭은 에이전트 탭으로 되돌려 다시 finish --keep 해도 표지가 달린다(M12-8 리뷰 must 9)
      if (p.reason === '끝냄') this.#agentMade.add(p.tab)
      this.tabs.assign(p.tab, { space: intoId, owner: into.name, opener: null }) // 열린 사람 차례·엄격 표지·대화 상자는 탭에 있어 그대로 이어진다
      this.#left.delete(p.tab)
      if (p.reason === '주인 없음') sources.add(p.space)
    }
    // 옛 작업 공간에 에이전트 탭이 남지 않으면 끝낸 것으로 치운다(받아 쓴 사람 탭은 닫지 않고 돌려준다)
    for (const s of sources) {
      if (this.closeCandidates(s).length) continue
      for (const t of this.tabsOf(s)) this.release(t.id)
      this.#spaces.delete(s)
      this.#waiting.delete(s)
    }
    this.#last.set(intoId, Date.now())
    return { into: intoId, tabs: picked.map((p) => p.tab) }
  }

  tabsOf(id) {
    return this.tabs.list().filter((t) => t.space === id)
  }

  list() {
    return [...this.#spaces.values()].map((s) => ({ ...s, tabs: this.tabsOf(s.id).map((t) => t.id) }))
  }

  // 사람 탭은 작업 공간에 들어 있지 않으면 닫지 않는다.
  closable(tab) {
    return !(tab.openedBy === 'human' && !tab.space)
  }

  adopt(tabId, spaceId) {
    const sp = this.#spaces.get(spaceId)
    if (!sp) return { error: `작업 공간 ${spaceId} 가 없습니다 (mab space list)` }
    const tab = this.tabs.list().find((t) => t.id === tabId)
    if (!tab) return { error: `탭 ${tabId} 가 없습니다` }
    if (tab.space && tab.space !== spaceId) return { error: `탭 ${tabId} 는 다른 작업 공간(${tab.space}) 것입니다. 그 작업 공간 주인이 끊겼다면 mab space reclaim` }
    const full = tab.space === spaceId ? null : this.full(spaceId)
    if (full) return { code: 'tab_limit', error: `작업 공간 ${spaceId} 는 탭 ${full.count}개이고 한도가 ${full.limit}개라 더 받을 수 없습니다`, space: spaceId }
    if (this.#left.delete(tabId)) this.#agentMade.add(tabId)
    this.tabs.assign(tabId, { space: spaceId, owner: sp.name, opener: null }) // 받아 쓴 탭은 누가 열었든 finish 때 사람에게 돌려준다(M3-5 리뷰)
    return { tab: tabId, space: spaceId }
  }

  // 닫지 않고 사람에게 돌려준다.
  release(tabId) {
    const tab = this.tabs.list().find((t) => t.id === tabId)
    if (!tab) return { error: `탭 ${tabId} 가 없습니다` }
    this.tabs.assign(tabId, { space: null, owner: null, openedBy: 'human', opener: null })
    return { tab: tabId, released: true }
  }

  // 남길 탭(keep)은 사람에게 돌려주고, 나머지 에이전트 탭은 닫고, 받아 쓴 사람 탭은 닫지 않고 돌려준다.
  async finish(spaceId, keep = []) {
    const sp = this.#spaces.get(spaceId)
    if (!sp) return { error: `작업 공간 ${spaceId} 가 없습니다 (mab space list)` }
    const mine = this.tabsOf(spaceId)
    const unknown = keep.filter((k) => !mine.some((t) => t.id === k))
    const human = unknown.find((k) => { const t = this.tabs.list().find((x) => x.id === k); return t && !this.closable(t) })
    if (human) return { error: HUMAN_TAB(human) }
    if (unknown.length) return { error: `남길 탭 ${unknown.join(', ')} 는 작업 공간 ${spaceId} 의 탭이 아닙니다 (지금 탭: ${mine.map((t) => t.id).join(', ') || '없음'})` }
    const closed = []
    const kept = []
    const returned = []
    // 닫기를 기다리는 동안 받아 쓰기·새 탭이 이 작업 공간에 들어오지 못하게 먼저 지우고, 탭마다 지금 상태를 다시 본다
    // (예전 목록으로 돌면 그사이 release 된 탭도 닫고, 그사이 생긴 탭은 주인 없는 작업 공간 탭으로 남는다, Codex 리뷰).
    this.#spaces.delete(spaceId)
    this.#last.delete(spaceId)
    this.#busy.delete(spaceId)
    this.#waiting.delete(spaceId)
    const seen = new Set()
    for (let t; (t = this.tabsOf(spaceId).find((x) => !seen.has(x.id))); ) {
      seen.add(t.id)
      if (keep.includes(t.id)) {
        const agentTab = t.openedBy !== 'human' || this.#agentMade.has(t.id) // 받아 쓴 사람 탭은 원래 사람 것이라 되찾기 표지를 달지 않는다
        this.release(t.id)
        if (agentTab) this.#left.set(t.id, spaceId)
        this.#agentMade.delete(t.id)
        kept.push(t.id)
      } else if (t.openedBy === 'human' && !t.opener) { // 받아 쓴 사람 탭만 돌려준다(그 탭이 연 새 창은 작업 공간 것, M3-1 확인)
        this.release(t.id)
        returned.push(t.id)
      } else {
        await this.tabs.close(t.id)
        closed.push(t.id)
      }
    }
    return { space: spaceId, closed, kept, ...(returned.length ? { returned } : {}) }
  }
}
