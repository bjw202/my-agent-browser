// 탭 관리: 탭 하나 = WebContentsView 하나 + 그 탭만 조종하는 다리(CdpWsProxy) 하나.
// 다리 주소(토큰 포함)는 이 파일 밖으로 내보내지 않고 engine 이 환경 변수로만 쓴다.
import { EventEmitter } from 'node:events'
import { WebContentsView } from 'electron'
import { CdpWsProxy } from '../vendor/orca/cdp-ws-proxy.mjs'

export const TAB_BAR_HEIGHT = 36

export class TabManager extends EventEmitter {
  #win
  #tabs = new Map()
  #next = 1
  activeId = null
  // 탭을 닫기 전에 기다릴 일(엔진 데몬 닫기). main 이 채운다. (id, 다리 주소) => Promise
  beforeClose = null

  constructor(win) {
    super()
    this.#win = win
    win.on('resize', () => this.layout())
  }

  // 새 탭을 만들고 주소를 연 뒤(적재 끝까지 기다림) 다리를 붙인다. owner 는 탭을 만든 세션 이름(사람이면 null).
  async create({ url = 'about:blank', owner = null, activate = true } = {}) {
    const id = `t${this.#next++}`
    const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } })
    const tab = { id, view, owner, proxy: null, endpoint: null }
    this.#tabs.set(id, tab)
    const wc = view.webContents
    // 새 창 열기는 막고 같은 탭에서 연다(에이전트가 모르는 탭이 생기지 않게).
    wc.setWindowOpenHandler(({ url: next }) => {
      void wc.loadURL(next).catch(() => {})
      return { action: 'deny' }
    })
    for (const ev of ['page-title-updated', 'did-navigate', 'did-navigate-in-page']) wc.on(ev, () => this.#changed())
    this.#win.contentView.addChildView(view)
    if (activate || !this.activeId) this.activeId = id
    this.layout()
    try {
      await wc.loadURL(url)
    } catch (e) {
      // 주소를 못 열어도(이동 취소 등) 탭과 다리는 남긴다. 에이전트가 다시 open 할 수 있다.
      tab.loadError = String(e?.message ?? e)
    }
    if (!this.#tabs.has(id)) throw new Error(`탭 ${id} 가 여는 도중 닫혔습니다`)
    tab.proxy = new CdpWsProxy(wc)
    tab.endpoint = await tab.proxy.start()
    this.#changed()
    return this.info(tab)
  }

  info(tab) {
    const wc = tab.view.webContents
    const dead = wc.isDestroyed()
    return { id: tab.id, title: dead ? '' : wc.getTitle(), url: dead ? '' : wc.getURL(), active: tab.id === this.activeId, owner: tab.owner }
  }

  list() {
    return [...this.#tabs.values()].map((t) => this.info(t))
  }

  get(id) {
    return this.#tabs.get(id) ?? null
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

  async close(id) {
    const tab = this.#tabs.get(id)
    if (!tab) return false
    this.#tabs.delete(id)
    // 다리를 닫기 전에 엔진 데몬을 닫고 끝날 때까지 기다린다(mab tab close 가 돌아온 뒤 데몬이 남지 않게)
    await Promise.resolve(this.beforeClose?.(id, tab.endpoint)).catch(() => {})
    await tab.proxy?.stop().catch(() => {})
    this.#win.contentView.removeChildView(tab.view)
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close()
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
    for (const t of this.#tabs.values()) t.view.setBounds({ x: 0, y: TAB_BAR_HEIGHT, width, height: Math.max(0, height - TAB_BAR_HEIGHT) })
    const top = this.#tabs.get(this.activeId)
    if (top) this.#win.contentView.addChildView(top.view) // 이미 있는 뷰를 다시 더하면 맨 위로 옮겨진다
  }

  #changed() {
    this.emit('changed', this.list())
  }
}
