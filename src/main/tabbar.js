// 탭 줄 화면: 탭 목록을 그리고, 누르면 그 탭을 보이고, × 면 닫는다. 글은 textContent 로만 넣는다(페이지 제목이 HTML 이어도 안전).
const root = document.getElementById('tabs')
const band = document.getElementById('band')
let bandTab = null
document.getElementById('done').addEventListener('click', () => bandTab && window.mabTabs.humanDone(bandTab, false))
document.getElementById('pass').addEventListener('click', () => bandTab && window.mabTabs.humanDone(bandTab, true))
// 기본 인증 입력(M6-4): 이 칸은 앱 화면(탭 줄)에만 있다. 넣으면 칸을 비우고 글자는 앱으로만 보낸다.
const userEl = document.getElementById('mab-basic-user')
const passEl = document.getElementById('mab-basic-pass')
const clearFields = () => { userEl.value = ''; passEl.value = '' }
const submitAuth = () => {
  if (!bandTab) return
  const u = userEl.value
  const p = passEl.value
  clearFields()
  window.mabTabs.basicAuth(bandTab, u, p)
}
document.getElementById('auth-go').addEventListener('click', submitAuth)
document.getElementById('auth-cancel').addEventListener('click', () => { clearFields(); bandTab && window.mabTabs.basicAuthCancel(bandTab) })
for (const el of [userEl, passEl]) el.addEventListener('keydown', (e) => e.key === 'Enter' && submitAuth())
const authText = (a) => `기본 인증 필요 — ${a.origin}${a.realm ? ` (${a.realm})` : ''}`
window.mabTabs.onTabs((tabs) => {
  // 지금 탭이 사람 차례일 때만 띠를 보인다
  const turn = tabs.find((t) => t.active && t.humanTurn)
  if (turn?.id !== bandTab) clearFields()
  bandTab = turn?.id ?? null
  const auth = turn?.humanTurn.auth
  band.classList.toggle('show', !!turn)
  band.classList.toggle('authing', !!auth)
  if (!auth) clearFields()
  band.querySelector('.msg').textContent = turn ? (turn.humanTurn.note || (auth ? authText(auth) : (turn.humanTurn.reason === 'handoff' ? '사람 차례 — 할 일을 마친 뒤 다 했음' : '사람 차례 — 로그인 후 다 했음'))) : ''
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
      // D-18: 로그인한 탭 표시(엄격 모드 — 이 탭에서는 읽기·동작 명령만 됨)
      if (t.strict) el.append(Object.assign(document.createElement('span'), { className: 'strict', textContent: '로그인한 탭', title: '로그인한 탭: 읽기(snapshot·get text)와 동작 명령만 됩니다' }))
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
// 동작 설명(M12-3): 앱 창 탭 줄 위에 잠깐(4초) 덧그린다. 글은 textContent 로만, 쪽 DOM 과 상관없다. 그렸다고 앱에 알려 시험 모드 상태로 남긴다.
const labelEl = document.getElementById('label')
let labelTimer = null
window.mabTabs.onLabel(({ id, text }) => {
  labelEl.textContent = `${id} · ${text}`
  labelEl.classList.add('show')
  clearTimeout(labelTimer)
  labelTimer = setTimeout(() => labelEl.classList.remove('show'), 4000)
  window.mabTabs.labelShown(id, labelEl.textContent)
})
