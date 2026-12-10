// 앱 시작점: 창 하나, 위에 탭 줄, 아래에 지금 탭. 조종 길은 탭마다 다리(tabs.mjs)뿐이고,
// 앱 전체를 여는 원격 디버깅 포트 스위치는 쓰지 않는다(판정 보고 위험 2).
import { app, BaseWindow, ipcMain, Notification, safeStorage, session, WebContentsView } from 'electron'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAppHandler, humanTurnText } from './commands.mjs'
import { attachDownloads } from './downloads.mjs'
import { Engine } from './engine.mjs'
import { createLoginKeep, createLoginSites } from './login-keep.mjs'
import { APP_NAME, createEngineRunDir, electronUserDataDir, engineRunDirFile, engineSocketDirChecked, isDefaultAppHome, loginKeepFile, loginSitesFile, isTestProfile, mabHome, needsMockKeychain, readEngineRunDir, socketPath, writeEngineRunDir } from './paths.mjs'
import { startServer } from './server.mjs'
import { TabManager } from './tabs.mjs'

// 사람 차례 알림(창 앞으로·운영체제 알림·독 튕기기)은 이 함수들로만 한다. MAB_QUIET=1 이면 하지 않는다(시험·확인이 주인 화면을 건드리지 않게).
// 조용함 = MAB_QUIET=1 또는 시험 모드(MAB_TEST_MODE=1): 시험·확인이 주인의 키보드 포커스를 뺏지 않게 창을 앞으로 올리지도 알리지도 않는다.
export const isQuiet = (env = process.env) => env.MAB_QUIET === '1' || env.MAB_TEST_MODE === '1'
export function humanTurnNotifier({ win, quiet = isQuiet(), log = (m) => console.log(`[mab] ${m}`), bounce = () => app.dock?.bounce('critical'), notify = (o) => new Notification(o), supported = () => Notification.isSupported(), front = () => (win.show(), win.focus(), app.focus({ steal: true })) } = {}) {
  return (id, turn) => {
    if (quiet) return
    try {
      front()
    } catch {}
    const fallback = (why) => {
      log(`사람 차례 알림을 못 띄웠습니다(${why}): 탭 ${id}`) // 로그인 표·쿠키 값 없음(탭 id 만)
      try {
        bounce()
      } catch {}
    }
    try {
      if (!supported()) return fallback('지원 안 함')
      const n = notify({ title: '사람 차례', body: humanTurnText(id, turn) })
      n.once?.('failed', () => fallback('실패'))
      n.show()
    } catch {
      fallback('오류')
    }
  }
}

const here = path.dirname(fileURLToPath(import.meta.url))
app.setName(APP_NAME)
// 시험·확인 작업자가 MAB_HOME 을 따로 주면 Electron 자료 폴더도 따로 써서, 주인의 앱과 동시에 떠도 "한 번에 하나" 잠금에 걸리지 않는다.
{
  const userData = electronUserDataDir()
  if (userData) app.setPath('userData', userData)
}
// 사이트가 보는 브라우저 신원에서 Electron·앱 이름을 빼고 평범한 크롬처럼 보이게 한다.
// 사이트 호환용일 뿐이다. 자동화 표시(navigator.webdriver 등)를 숨기는 데는 쓰지 않는다.
app.userAgentFallback = app.userAgentFallback.replace(/\s(?:Electron|my-agent-browser)\/\S+/g, '')
// 창이 가려지거나 숨어도 탭이 계속 그리고 입력을 받게 한다(가려진 창에서 진짜 누르기가 먹지 않던 일, M0-3 확인).
// 숨은 탭 타이머가 1분에 한 번으로 줄어드는 것도 끈다(Orca configure-process.ts 와 같은 기능 이름).
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-features', 'IntensiveWakeUpThrottling')
// 시험·조용한 모드는 키체인 창이 뜨지 않게 흉내 키체인을 쓴다(app ready 전에 켜야 한다).
const mockKeychain = needsMockKeychain()
if (mockKeychain) app.commandLine.appendSwitch('use-mock-keychain')

export const labelShown = { last: null }
export async function startApp() {
  await app.whenReady()
  // 조용하면 숨긴 채 만들어 포커스를 가져가지 않는 showInactive 로만 보인다(앞 앱이 그대로 앞에 남는다)
  const quiet = isQuiet()
  const win = new BaseWindow({ width: 1200, height: 800, title: 'my-agent-browser', titleBarStyle: 'hiddenInset', show: !quiet })
  if (quiet) win.showInactive()
  const bar = new WebContentsView({ webPreferences: { preload: path.join(here, 'tabbar-preload.cjs'), sandbox: true, contextIsolation: true } })
  win.contentView.addChildView(bar)
  const tabs = new TabManager(win)
  const placeBar = () => bar.setBounds({ x: 0, y: 0, width: win.getContentBounds().width, height: tabs.barHeight() })
  placeBar()
  win.on('resize', placeBar)
  tabs.on('layout', placeBar)
  tabs.on('human-turn', humanTurnNotifier({ win }))
  await bar.webContents.loadFile(path.join(here, 'tabbar.html'))
  tabs.on('changed', (list) => {
    if (!bar.webContents.isDestroyed()) bar.webContents.send('mab:tabs', list)
  })
  ipcMain.on('mab:activate', (e, id) => e.sender === bar.webContents && tabs.activate(id))
  // 띠의 "다 했음"(force=false)·"그대로 넘기기"(force=true): 탭 줄 화면에서만 받는다
  ipcMain.on('mab:human-done', (e, id, force) => e.sender === bar.webContents && void tabs.humanDone(String(id), { force: force === true }))
  // 기본 인증 글자(M6-4): 탭 줄 화면에서만 받아 잡아 둔 콜백으로만 넘긴다. 어디에도 적지 않는다.
  tabs.setBar(bar.webContents)
  // 동작 설명(M12-3): commands 가 관문을 지난 글을 알리면 탭 줄 화면에만 덧그린다(창을 앞으로 올리지 않음, 쪽에는 가지 않음). 그렸다는 알림은 시험 모드 상태용.
  tabs.on('label', (l) => {
    if (!bar.webContents.isDestroyed()) bar.webContents.send('mab:label', { id: String(l.id), text: String(l.text) })
  })
  ipcMain.on('mab:label-shown', (e, id, text) => {
    if (e.sender === bar.webContents) labelShown.last = { tab: String(id).slice(0, 16), text: String(text).slice(0, 200), at: Date.now() }
  })
  ipcMain.on('mab:basic-auth', (e, id, u, p) => e.sender === bar.webContents && tabs.basicAuthSubmit(String(id), String(u).slice(0, 512), String(p).slice(0, 512)))
  ipcMain.on('mab:basic-auth-cancel', (e, id) => e.sender === bar.webContents && tabs.basicAuthCancel(String(id)))
  ipcMain.on('mab:close', (e, id) => e.sender === bar.webContents && void tabs.close(id))
  win.on('closed', () => app.quit())
  return { win, tabs }
}

// 엔진과 소켓 서버를 붙인다: 지난번 데몬 정리 → 서버 열기. 탭이 닫히면(명령이든 × 든) 그 탭 데몬도 닫는다.
export async function startService(tabs, env = process.env) {
  const base = engineSocketDirChecked(env) // 바탕 폴더 판정은 이 한 자리: 안전하지 않으면 던져서 엔진·sweep 없이 끝낸다
  const home = mabHome(env)
  let swept = 0
  // 지난 실행이 남긴 실행 폴더: 기록이 맞을 때만 그 폴더 하나를 sweep 하고 지운다(이름으로 형제 폴더를 훑지 않는다)
  let prev = null
  try { prev = readEngineRunDir(env) } catch { /* 기록 없음·안 맞음: 손대지 않는다 */ }
  if (prev) {
    swept += (await new Engine({ home, socketDir: prev, runId: randomBytes(3).toString('hex') }).sweep()).length
    fs.rmSync(prev, { recursive: true, force: true })
  }
  // 옛 판이 바탕 바로 아래 남긴 데몬: 기본 앱 자리(주인 앱)만 바탕을 한 번 sweep 한다. 임시 앱은 바탕을 훑지 않는다.
  if (isDefaultAppHome(env)) swept += (await new Engine({ home, socketDir: base, runId: randomBytes(3).toString('hex') }).sweep()).length
  // 이번 실행 폴더: 바탕 아래 새로 만들고 기록한다. 엔진에는 이 폴더만 넘긴다.
  const run = createEngineRunDir(base)
  writeEngineRunDir(env, run)
  const engine = new Engine({ home, socketDir: run.dir, runId: randomBytes(3).toString('hex') })
  if (swept) console.log(`[mab] 지난번 데몬 ${swept}개를 닫았습니다`)
  tabs.beforeClose = (id, endpoint) => engine.close(id, endpoint)
  // 로그인 유지: 첫 탭 전에 남긴 세션 쿠키를 되살리고, 쿠키가 바뀌면 잠깐 모아 다시 남긴다(갑자기 죽어도 남게).
  const cookies = session.defaultSession.cookies
  const loginSites = createLoginSites({ file: loginSitesFile(env), log: (m) => console.log(`[mab] ${tabs.scrub(m)}`) })
  tabs.setLoginSites?.(loginSites)
  const loginKeep = createLoginKeep({
    sites: loginSites,
    cookies,
    crypto: {
      available: () => safeStorage.isEncryptionAvailable(),
      encrypt: (s) => safeStorage.encryptString(s),
      decrypt: (b) => safeStorage.decryptString(b),
    },
    file: loginKeepFile(env),
    log: (m) => console.log(`[mab] ${tabs.scrub(m)}`),
  })
  await loginKeep.restore()
  cookies.on('changed', () => loginKeep.schedule())
  attachDownloads(session.defaultSession, tabs, path.join(mabHome(env), 'downloads'))
  if (mockKeychain) console.log('[mab] 키체인: 흉내')
  else if (env.MAB_TEST_MODE === '1' || env.MAB_QUIET === '1') console.log('[mab] 키체인: 진짜(기본 앱 자리라 표지를 따르지 않음)')
  const testMode = isTestProfile(env)
  if (env.MAB_TEST_MODE === '1' && !testMode) console.log('[mab] 시험 모드를 켜지 않음: 기본 앱 자리')
  const server = await startServer(createAppHandler({ tabs, engine, loginKeep, testMode, labelShown: () => labelShown.last }), { socketPath: socketPath(env) })
  const closeAll = async () => {
    await loginKeep.flush().catch(() => {}) // 끄기 전에 로그인부터 남긴다
    await Promise.all(tabs.list().map((t) => engine.close(t.id, tabs.endpointOf(t.id))))
    await engine.sweep() // 탭 밖에서 생긴 데몬까지(이 실행 폴더 것만)
    // 데몬 흔적(.pid·.sock)이 없을 때만 실행 폴더와 기록을 지운다. 남았으면 다음 시작이 치우도록 둔다(지우면 남은 데몬을 셀 곳이 사라진다).
    try {
      const left = fs.readdirSync(run.dir).filter((n) => n.endsWith('.pid') || n.endsWith('.sock'))
      const st = fs.lstatSync(run.dir)
      if (left.length) console.log(`[mab] 데몬 흔적 ${left.length}개가 남아 실행 폴더를 두고 갑니다`)
      else if (st.dev === run.dev && st.ino === run.ino) {
        fs.rmSync(run.dir, { recursive: true, force: true })
        fs.rmSync(engineRunDirFile(env), { force: true })
      }
    } catch { /* 폴더가 이미 없음 */ }
    await server.close()
    tabs.beforeClose = null // 정리 뒤 창이 닫히며 탭이 정리될 때 데몬을 다시 띄우지 않게
  }
  return { engine, server, closeAll, loginKeep }
}

if (process.env.MAB_NO_AUTOSTART !== '1') {
  if (!app.requestSingleInstanceLock()) {
    console.error('[mab] 이미 떠 있습니다')
    app.quit()
  } else {
    let service = null
    startApp()
      .then(async ({ tabs }) => {
        service = await startService(tabs)
        await tabs.create({ url: 'about:blank', openedBy: 'human' }) // 앱이 사람에게 여는 첫 탭
        console.log(`[mab] 준비됨. 소켓: ${socketPath()}`)
      })
      .catch((e) => {
        if (e?.code === 'engine_dir_unsafe') console.error('[mab] 시작 실패: 엔진 소켓 폴더가 안전하지 않습니다 [engine_dir_unsafe]')
        else console.error('[mab] 시작 실패:', e instanceof Error ? e.name : typeof e) // 예외 원문은 값·주소가 섞일 수 있어 내지 않는다(M7-13 must 8)
        app.quit()
      })
    // 끝날 때 이 앱이 띄운 데몬을 모두 닫는다.
    let quitting = false
    // 터미널·프로세스 관리자가 보낸 끄기 신호도 사람이 창을 닫은 것처럼 정리 길(before-quit)로 끈다.
    const onSignal = () => app.quit()
    for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, onSignal)
    // 정리가 도는 동안 온 끄기 요청(신호를 또 받거나 창을 또 닫음)은 막고, 정리가 끝난 뒤 한 번만 끈다.
    let done = false
    const CLEAN_LIMIT_MS = 10000
    app.on('before-quit', (e) => {
      if (done || !service) return
      e.preventDefault()
      if (quitting) return
      quitting = true
      // 끄기 신호를 받은 크로미움은 자기 처리기를 떼고 기본 동작(즉시 죽음)으로 돌아간다. 정리가 도는 동안 둘째 신호가 와도 죽지 않게 우리 처리기를 다시 건다.
      for (const sig of ['SIGTERM', 'SIGINT']) {
        process.off(sig, onSignal)
        process.on(sig, onSignal)
      }
      let timer
      const limit = new Promise((resolve) => {
        timer = setTimeout(() => {
          console.log('[mab] 정리가 오래 걸려 그대로 끕니다')
          resolve()
        }, CLEAN_LIMIT_MS)
      })
      Promise.race([service.closeAll().catch(() => {}), limit]).finally(() => {
        clearTimeout(timer)
        done = true
        app.quit()
      })
    })
  }
}
app.on('window-all-closed', () => app.quit())
