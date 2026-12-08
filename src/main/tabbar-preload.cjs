// 탭 줄 화면에 세 가지만 연다: 탭 목록 받기, 탭 고르기, 탭 닫기.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mabTabs', {
  onTabs: (cb) => ipcRenderer.on('mab:tabs', (_e, tabs) => cb(tabs)),
  activate: (id) => ipcRenderer.send('mab:activate', String(id)),
  close: (id) => ipcRenderer.send('mab:close', String(id))
})
