// 탭 줄 화면에 여섯 가지만 연다: 탭 목록 받기, 탭 고르기, 탭 닫기, 사람 차례 끝내기(다 했음·그대로 넘기기), 기본 인증 넣기·취소.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mabTabs', {
  onTabs: (cb) => ipcRenderer.on('mab:tabs', (_e, tabs) => cb(tabs)),
  activate: (id) => ipcRenderer.send('mab:activate', String(id)),
  close: (id) => ipcRenderer.send('mab:close', String(id)),
  basicAuth: (id, u, p) => ipcRenderer.send('mab:basic-auth', String(id), String(u), String(p)),
  basicAuthCancel: (id) => ipcRenderer.send('mab:basic-auth-cancel', String(id)),
  humanDone: (id, force) => ipcRenderer.send('mab:human-done', String(id), force === true)
})
