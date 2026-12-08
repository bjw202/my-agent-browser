// 앱 시작점: 창 하나, 위에 탭 줄, 아래에 지금 탭. 조종 길은 탭마다 다리(tabs.mjs)뿐이고,
// 앱 전체를 여는 원격 디버깅 포트 스위치는 쓰지 않는다(판정 보고 위험 2).
import { app, BaseWindow, ipcMain, WebContentsView } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_NAME } from './paths.mjs'
import { TAB_BAR_HEIGHT, TabManager } from './tabs.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
app.setName(APP_NAME)
// 사이트가 보는 브라우저 신원에서 Electron·앱 이름을 빼고 평범한 크롬처럼 보이게 한다.
app.userAgentFallback = app.userAgentFallback.replace(/\s(?:Electron|my-agent-browser)\/\S+/g, '')

if (!app.requestSingleInstanceLock()) app.quit()

export async function startApp() {
  await app.whenReady()
  const win = new BaseWindow({ width: 1200, height: 800, title: 'my-agent-browser', titleBarStyle: 'hiddenInset' })
  const bar = new WebContentsView({ webPreferences: { preload: path.join(here, 'tabbar-preload.cjs'), sandbox: true, contextIsolation: true } })
  win.contentView.addChildView(bar)
  const placeBar = () => bar.setBounds({ x: 0, y: 0, width: win.getContentBounds().width, height: TAB_BAR_HEIGHT })
  placeBar()
  win.on('resize', placeBar)
  await bar.webContents.loadFile(path.join(here, 'tabbar.html'))

  const tabs = new TabManager(win)
  tabs.on('changed', (list) => {
    if (!bar.webContents.isDestroyed()) bar.webContents.send('mab:tabs', list)
  })
  ipcMain.on('mab:activate', (e, id) => e.sender === bar.webContents && tabs.activate(id))
  ipcMain.on('mab:close', (e, id) => e.sender === bar.webContents && void tabs.close(id))
  win.on('closed', () => app.quit())
  return { win, tabs }
}

if (process.env.MAB_NO_AUTOSTART !== '1') {
  startApp()
    .then(({ tabs }) => tabs.create({ url: 'about:blank' }))
    .catch((e) => {
      console.error('[mab] 시작 실패:', e)
      app.quit()
    })
}
app.on('window-all-closed', () => app.quit())
