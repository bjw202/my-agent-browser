// 내려받기(D-08 A): 엔진은 다리 연결에서 내려받기를 거절하므로 앱이 Electron 의 will-download 신호로 받는다.
// 탭들이 기본 세션을 같이 쓰므로 신호를 보낸 webContents 로 어느 탭 것인지 가린다(남의 탭 영수증에 섞이지 않게).
import fs from 'node:fs'
import path from 'node:path'

// 저장 경로 고르기: `download` 로 걸어 둔 경로가 있으면 그것, 없으면 앱 내려받기 폴더에 겹치지 않는 이름.
export function chooseSavePath(tab, filename, dir, exists = fs.existsSync) {
  if (tab?.pendingDownload?.path) return tab.pendingDownload.path
  const safe = path.basename(String(filename || 'download')).replace(/^\.+/, '_') || 'download'
  const ext = path.extname(safe)
  const stem = safe.slice(0, safe.length - ext.length)
  let p = path.join(dir, safe)
  for (let i = 1; exists(p); i++) p = path.join(dir, `${stem} (${i})${ext}`)
  return p
}

// 끝난 내려받기를 그 탭에 적고, 걸어 둔 기다림을 푼다.
export function finishDownload(tab, rec) {
  const pending = tab.pendingDownload
  tab.pendingDownload = null
  if (pending) pending.resolve(rec)
  else tab.downloads.push(rec)
}

export function attachDownloads(session, tabs, dir) {
  session.on('will-download', (_e, item, wc) => {
    const tab = tabs.tabOfContents(wc)
    if (!tab) return item.cancel() // 탭 줄 같은 앱 화면이나 닫힌 탭: 받지 않는다
    const savePath = chooseSavePath(tab, item.getFilename(), dir)
    fs.mkdirSync(path.dirname(savePath), { recursive: true })
    item.setSavePath(savePath)
    item.once('done', (_ev, state) => {
      const size = state === 'completed' && fs.existsSync(savePath) ? fs.statSync(savePath).size : item.getReceivedBytes()
      finishDownload(tab, { file: item.getFilename(), path: savePath, size, state })
    })
  })
}
