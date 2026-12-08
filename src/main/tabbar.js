// 탭 줄 화면: 탭 목록을 그리고, 누르면 그 탭을 보이고, × 면 닫는다. 글은 textContent 로만 넣는다(페이지 제목이 HTML 이어도 안전).
const root = document.getElementById('tabs')
const band = document.getElementById('band')
let bandTab = null
document.getElementById('done').addEventListener('click', () => bandTab && window.mabTabs.humanDone(bandTab, false))
document.getElementById('pass').addEventListener('click', () => bandTab && window.mabTabs.humanDone(bandTab, true))
window.mabTabs.onTabs((tabs) => {
  // 지금 탭이 사람 차례일 때만 띠를 보인다
  const turn = tabs.find((t) => t.active && t.humanTurn)
  bandTab = turn?.id ?? null
  band.classList.toggle('show', !!turn)
  band.querySelector('.msg').textContent = turn ? (turn.humanTurn.note || '사람 차례 — 로그인 후 다 했음') : ''
  root.replaceChildren(
    ...tabs.map((t) => {
      const el = document.createElement('div')
      el.className = `tab${t.active ? ' on' : ''}${t.humanTurn ? ' human' : ''}`
      el.title = `${t.id} ${t.url}`
      const id = Object.assign(document.createElement('span'), { className: 'id', textContent: t.id })
      const title = Object.assign(document.createElement('span'), { className: 'title', textContent: t.title || t.url || '새 탭' })
      el.append(id, title)
      const who = t.owner || (t.openedBy === 'human' ? '사람' : '알 수 없음')
      if (who) el.append(Object.assign(document.createElement('span'), { className: 'owner', textContent: who }))
      const x = Object.assign(document.createElement('button'), { className: 'x', textContent: '×', title: '탭 닫기' })
      x.addEventListener('click', (e) => {
        e.stopPropagation()
        window.mabTabs.close(t.id)
      })
      el.append(x)
      el.addEventListener('click', () => window.mabTabs.activate(t.id))
      return el
    })
  )
})
