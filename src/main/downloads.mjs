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

// 끝난 내려받기를 적는다. claimed 는 그 내려받기가 시작될 때 집어 간 약속(없으면 null)이다.
// 끝날 때의 pendingDownload 를 보면, 먼저 시작한 안 건 내려받기가 나중에 건 약속을 가로챈다(M2-3 확인).
export function finishDownload(tab, rec, claimed = tab.pendingDownload) {
  if (claimed && tab.pendingDownload === claimed) tab.pendingDownload = null
  if (claimed) claimed.resolve(rec)
  else tab.downloads.push(rec)
}

export function attachDownloads(session, tabs, dir) {
  const taken = new Set()
  session.on('will-download', (_e, item, wc) => {
    const tab = tabs.tabOfContents(wc)
    if (!tab) return item.cancel() // 탭 줄 같은 앱 화면이나 닫힌 탭: 받지 않는다
    // 걸어 둔 약속은 시작될 때 집어 간다: 이 내려받기 하나만 그 약속을 푼다.
    const claimed = tab.pendingDownload ?? null
    tab.pendingDownload = null
    const savePath = claimed?.path ?? chooseSavePath(null, item.getFilename(), dir, (p) => fs.existsSync(p) || taken.has(p))
    try {
      fs.mkdirSync(path.dirname(savePath), { recursive: true })
    } catch (e) {
      // 저장 폴더를 못 만들면(위 경로가 파일 등) 신호 처리기 밖으로 던지지 말고 곧바로 실패로 답한다(Codex 리뷰)
      item.cancel()
      return finishDownload(tab, { file: item.getFilename(), path: savePath, size: 0, state: 'failed', error: `저장 폴더를 만들 수 없습니다 (${e.code ?? e.message})` }, claimed)
    }
    taken.add(savePath) // 같은 이름 두 개가 동시에 시작돼도 서로 덮지 않게
    item.setSavePath(savePath)
    item.once('done', (_ev, state) => {
      taken.delete(savePath)
      const size = state === 'completed' && fs.existsSync(savePath) ? fs.statSync(savePath).size : item.getReceivedBytes()
      finishDownload(tab, { file: item.getFilename(), path: savePath, size, state }, claimed)
    })
  })
}
