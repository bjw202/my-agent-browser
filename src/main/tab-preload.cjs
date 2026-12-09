// 탭 쪽에 미리 읽히는 스크립트(M11-4, G5). Electron 에는 window.prompt() 가 없어 던진다("prompt() is not supported").
// 이 스크립트가 쪽의 prompt 를 대신해, 앱(tabs.mjs)에 동기로 묻고 에이전트의 `dialog accept <글>` 답이 올 때까지 쪽을 멈춘다.
// 비밀번호·쪽 값은 읽지 않는다. 앱으로 가는 것은 쪽이 넘긴 문구·기본값뿐이다.
const { contextBridge, ipcRenderer, webFrame } = require('electron')

const text = (v) => (v === undefined ? '' : String(v)).slice(0, 100000) // 메모리·IPC 보호용 큰 한도. 보이는 글 자르기는 앱이 관문으로 가린 뒤에 한다(M11-7 must 4)
const KEY = '__mabAsk' + Math.random().toString(36).slice(2)
contextBridge.exposeInMainWorld(KEY, (message, defaultValue) => {
  const r = ipcRenderer.sendSync('mab:prompt', text(message), text(defaultValue))
  return typeof r === 'string' ? r : null
})
// 쪽 글자보다 먼저 돈다. 다리 함수는 쓰자마자 지우려 하지만 contextBridge 로 노출한 속성은 delete 가 안 되어(조용히 실패) 이름(__mabAsk<무작위>)이 쪽 window 에 남는다.
// 한계: 쪽 스크립트가 window 이름을 열거해 이 함수를 찾아 부르면 prompt() 와 같은 일을 할 수 있다. 해로움은 쪽이 prompt() 를 직접 부르는 것과 같다(ipcRenderer 는 쪽에 노출되지 않음).
// 이름을 숨기려면 prompt 를 격리 세계에서 정의해야 하는데 쪽의 window.prompt 는 메인 세계에만 있어 그럴 수 없다.
webFrame.executeJavaScript(`(() => {
  const ask = window[${JSON.stringify(KEY)}]
  const prompt = function prompt(message, defaultValue) { return ask(message === undefined ? '' : message, defaultValue === undefined ? '' : defaultValue) }
  Object.defineProperty(window, 'prompt', { value: prompt, configurable: true, writable: true, enumerable: true })
})()`)
