// M2-3 확인의 재현(.rail/check/M2-3/ 에서 복사). // 걸어 두지 않은 내려받기가 끝나기 전에 `download` 를 걸면, 그 옛 내려받기가 끝나며 새 약속을 엉뚱하게 푼다.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { attachDownloads } from '../src/main/downloads.mjs'

function fakeItem(name) {
  const it = new EventEmitter()
  it.getFilename = () => name
  it.setSavePath = (p) => (it.savePath = p)
  it.getReceivedBytes = () => 7
  it.cancel = () => {}
  return it
}

test('먼저 시작한 안 건 내려받기가 늦게 끝나도 나중에 건 download 의 답이 되면 안 된다', () => {
  const session = new EventEmitter()
  const wc = {}
  const tab = { pendingDownload: null, downloads: [] }
  attachDownloads(session, { tabOfContents: (w) => (w === wc ? tab : null) }, '/tmp/mab-m23-dl')
  const old = fakeItem('old.png')
  session.emit('will-download', {}, old, wc) // 걸어 둔 것 없음 → 앱 내려받기 폴더로
  assert.match(old.savePath, /mab-m23-dl\/old\.png$/)
  const resolved = []
  tab.pendingDownload = { path: '/want/new.png', resolve: (r) => resolved.push(r) } // 그 뒤에 download 가 걸림
  old.emit('done', {}, 'completed') // 옛 것이 이제 끝남
  assert.deepEqual(resolved, [], '옛 내려받기가 새 약속을 풀었다')
  assert.equal(tab.pendingDownload?.path, '/want/new.png', '새 약속이 사라졌다')
  assert.equal(tab.downloads.length, 1, '옛 내려받기는 영수증 목록으로 가야 한다')
})
