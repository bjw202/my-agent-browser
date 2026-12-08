// 작업 공간(D-09 A): 한 가지 일을 위해 에이전트가 여는 탭 묶음(id s1 같은). 탭 id 는 앱 전체의 t# 그대로 쓴다.
// 탭 주인: openedBy 가 'agent'(에이전트가 열거나 새 창으로 생김) 또는 'human'(사람이 열었거나 돌려받은 탭).
// 사람 탭은 작업 공간에 받아 쓰기(adopt) 전에는 닫지 않는다. 끝내기(finish)는 남길 탭을 사람에게 돌려주고 나머지 에이전트 탭을 닫는다.
// 운영체제를 모르는 층이다: tabs 의 create·close·get·list·assign 만 쓴다.

export const HUMAN_TAB = (id) => `탭 ${id} 는 사람 탭입니다(사람이 열었거나 돌려준 탭). 쓰려면 먼저 mab tab adopt ${id} --space <작업 공간>`

export class Spaces {
  #next = 1
  #spaces = new Map()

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
    const tab = await this.tabs.create({ url, owner: label, space: id, openedBy: 'agent', activate: true })
    return { space: id, name: label, tab: tab.id }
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
    if (tab.space && tab.space !== spaceId) return { error: `탭 ${tabId} 는 다른 작업 공간(${tab.space}) 것입니다` }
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
    const seen = new Set()
    for (let t; (t = this.tabsOf(spaceId).find((x) => !seen.has(x.id))); ) {
      seen.add(t.id)
      if (keep.includes(t.id)) {
        this.release(t.id)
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
