// T1~T5 과제 (판정 보고 browser-verdict.md 2절), T6~T11 은 2판 새 과제(기획서 S3, 공개 연습 사이트만, 제출 없음). driver 만 바꿔 엔진 단독·mab 양쪽에서 같은 순서로 돈다.
// driver: { newPage(url) -> 탭 id, run(탭 id, args) -> data(실패면 throw), closePage(탭 id) }
import fs from 'node:fs'
import { startSim } from './intranet-sim/server.mjs'

const QUOTES = 'https://quotes.toscrape.com/'
const BOOKS = 'https://books.toscrape.com/'
const FORM = 'https://httpbin.org/forms/post'
const NET = 'https://the-internet.herokuapp.com'
const MYSTERY = 'https://books.toscrape.com/catalogue/category/books/mystery_3/index.html'

function must(cond, msg) {
  if (!cond) throw new Error(msg)
}
const evalJson = async (d, p, js) => {
  const r = await d.run(p, ['eval', js])
  return typeof r.result === 'string' ? JSON.parse(r.result) : r.result
}

// snapshot 의 비밀번호 칸 줄에서 가려 보인 글자(●·•) 수. 값 글자는 보지 않고 개수만 센다.
export function countMaskedChars(line) {
  return [...String(line)].filter((c) => c === '•' || c === '●').length
}

// ── M10-2 과제 T14·T15·T16·T22 의 순수 도우미(공개 사이트를 부르지 않고 시험된다). 스냅숏 글은 에이전트가 읽는 그대로(`link "이름" [ref=eN]`)이고,
//    과제는 그 글에서 고를 것을 찾는다. 판정은 같은 쪽을 따로 읽은 값(fetch)과 견준다. ──
// 스냅숏에서 역할·이름이 같은 첫 줄의 ref 번호("e12"). after 를 주면 그 글을 가진 줄 뒤에서부터 찾는다.
export function refOf(snap, role, name, { after = null } = {}) {
  const lines = String(snap).split('\n')
  let from = 0
  if (after !== null) {
    const i = lines.findIndex((l) => l.includes(after))
    if (i < 0) return null
    from = i + 1
  }
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^\\s*- ${esc(role)} "${esc(name)}"[^\\n]*?ref=(e\\d+)`)
  for (const l of lines.slice(from)) {
    const m = re.exec(l)
    if (m) return m[1]
  }
  return null
}
// 스냅숏의 n 번째(0부터) 표 줄들: 행마다 셀 이름 목록. 머리 행(columnheader)은 header 로 따로.
export function snapshotTable(snap, n = 0) {
  const lines = String(snap).split('\n')
  const starts = lines.flatMap((l, i) => (/^\s*- table\b/.test(l) ? [i] : []))
  if (n >= starts.length) return null
  const seg = lines.slice(starts[n] + 1, starts[n + 1] ?? lines.length)
  const rows = []
  const header = []
  let cur = null
  for (const l of seg) {
    if (/^\s*- row\b/.test(l)) {
      cur = []
      rows.push(cur)
      continue
    }
    const ch = /^\s*- columnheader(?: "(.*?)")?(?: \[|$)/.exec(l)
    if (ch) {
      header.push(ch[1] ?? '')
      continue
    }
    const c = /^\s*- (?:cell|rowheader)(?: "(.*?)")?(?: \[|$)/.exec(l)
    if (c && cur) cur.push(c[1] ?? '')
  }
  return { header, rows: rows.filter((r) => r.length) }
}
// 책 상세 쪽 스냅숏의 표(rowheader 다음 cell)에서 이름→값
export function bookRowsFromSnapshot(snap) {
  const out = {}
  const lines = String(snap).split('\n')
  for (let i = 0; i < lines.length; i++) {
    const h = /^\s*- rowheader "(.*?)"/.exec(lines[i])
    const c = h && /^\s*- cell "(.*?)"/.exec(lines[i + 1] ?? '')
    if (c) out[h[1]] = c[1]
  }
  return out
}
// 책 상세 쪽 html(따로 읽은 것)의 표: th → td
export function bookRowsFromHtml(html) {
  const out = {}
  for (const m of String(html).matchAll(/<th>([^<]*)<\/th>\s*<td>([^<]*)<\/td>/g)) out[m[1].trim()] = m[2].trim()
  return out
}
// T14 정답 견주기: UPC·가격(세금 전)·재고 셋이 따로 읽은 값과 같으면 null, 아니면 까닭
export function checkBook(got, truth) {
  for (const k of ['UPC', 'Price (excl. tax)', 'Availability']) {
    if (!truth[k]) return `따로 읽은 값에 ${k} 없음`
    if (got[k] !== truth[k]) return `${k}: 읽은 ${JSON.stringify(got[k])} ≠ 쪽 ${JSON.stringify(truth[k])}`
  }
  return null
}
// the-internet /tables html 의 n 번째(0부터) 표 → [{last, first, email, due, site}]
export function tablesFromHtml(html, n = 1) {
  const tables = [...String(html).matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => m[0])
  const t = tables[n]
  if (!t) return null
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(t)?.[1] ?? ''
  return [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => {
    const c = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => x[1].replace(/<[^>]*>/g, '').trim())
    return { last: c[0], first: c[1], email: c[2], due: c[3], site: c[4] }
  })
}
export const dueNum = (s) => Number(String(s).replace(/[^0-9.]/g, ''))
// Due 오름차순(같으면 앞 순서 그대로)으로 정렬한 뒤 첫 줄의 성. 같은 Due 가 맨 앞에 여럿이면 그 모두(사이트의 정렬이 안정 정렬인지에 기대지 않는다)
export function firstAfterDueSort(rows) {
  const min = Math.min(...rows.map((r) => dueNum(r.due)))
  return rows.filter((r) => dueNum(r.due) === min).map((r) => r.last)
}
// T16: 스냅숏에서 Lorem 칸이 value 인 줄의 "edit" 링크 ref
export function editRefOfRow(snap, value) {
  return refOf(snap, 'link', 'edit', { after: `cell "${value}"` })
}
// --only 꼴 풀기: "T6,T8" · "T14-T16" · 섞어서. 모르는 꼴이면 Error(빈 선택으로 조용히 성공하지 않는다).
export function expandOnly(arg) {
  return String(arg).split(',').flatMap((x) => {
    const m = x.match(/^T(\d+)-T(\d+)$/)
    if (m) {
      if (+m[2] < +m[1]) throw new Error(`--only 범위가 거꾸로임: ${x}`)
      return Array.from({ length: +m[2] - +m[1] + 1 }, (_, i) => `T${+m[1] + i}`)
    }
    if (!/^T\d+$/.test(x)) throw new Error(`--only 꼴을 모름: ${JSON.stringify(x)}`)
    return [x]
  })
}
// T16 판정(따로 읽은 값): 쪽 html 의 표에서 value 칸이 든 줄이 몇 번째 줄인지(0부터). 없으면 -1.
export function htmlRowIndexOf(html, value) {
  const rows = [...String(html).matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => x[1].replace(/<[^>]*>/g, '').trim())).filter((c) => c.length)
  return rows.findIndex((c) => c.includes(value))
}
// 스냅숏의 edit 링크 ref 들(쪽 위에서 아래 순서). mab 스냅숏 꼴(`link "edit" [ref=eN]`).
export const editRefsInOrder = (snap) => [...String(snap).matchAll(/link "edit"[^\n]*?\[ref=(e\d+)/g)].map((m) => m[1])
// 누른 것이 value 줄의 edit 인지: (1) 쪽 html 에서 센 줄 번호의 edit 링크 ref 와 같고(줄 구조), (2) 실제 보낸 click 명령 인자가 전부 그 `@ref` 하나(버튼 id·CSS 선택자 없음).
// 값은 도구 출력이 아니라 따로 읽은 쪽 html·스냅숏·보낸 명령 기록에서만 온다. 틀리면 이유 글, 맞으면 null.
export function checkEditClick({ html, editRefs, clickedRef, sentClicks }) {
  const k = htmlRowIndexOf(html, 'Iuvaret4')
  if (k < 0) return '쪽 html 에서 Iuvaret4 줄을 못 찾음'
  if (editRefs[k] === undefined) return `edit 링크가 ${editRefs.length}개뿐이라 ${k + 1}번째 줄이 없음`
  if (clickedRef !== editRefs[k]) return `누른 ref ${clickedRef} ≠ Iuvaret4 줄(${k + 1}번째)의 edit ${editRefs[k]}`
  if (!sentClicks.length || !sentClicks.every((c) => c === `@${editRefs[k]}`)) return `보낸 click 인자 ${JSON.stringify(sentClicks)} 가 @${editRefs[k]} 하나가 아님`
  return null
}
// T22: 목록 쪽 스냅숏에서 이름이 "항목 N" 인 줄의 값(셋째 칸). 없으면 null.
export function longListValue(snap, n) {
  const t = snapshotTable(snap, 0)
  const row = t?.rows.find((r) => r[1] === `항목 ${n}`)
  return row ? row[2] : null
}
// 안내 줄 알아보기: "더 있음 … --full" 이 든 줄이 있으면 true (M10-3 뒤에 붙는 줄, M9 끝에는 없음)
export const hasMoreHint = (snap) => String(snap).split('\n').some((l) => l.includes('--full') && /더 있음|more/i.test(l))

// ── 셈(순수 함수, M7-4): 건너뜀은 성공이 아니다. total 은 고른 과제 수(건너뜀 포함)라 건너뜀이 있으면 ok < total ──
// outcomes: 'ok' | 'skipped' | 'fail' 목록
export function tally(outcomes) {
  return { ok: outcomes.filter((o) => o === 'ok').length, total: outcomes.length, skipped: outcomes.filter((o) => o === 'skipped').length }
}
// 엔진 `session list --json` 출력에서 이 실행이 만든 탭(ids)의 남은 데몬 이름을 뽑는다. 읽지 못하면 null(0 으로 치지 않는다, M7-4).
export function leftDaemons(out, ids) {
  try {
    const sessions = JSON.parse(out).data.sessions
    if (!Array.isArray(sessions)) return null
    return sessions.filter((s) => ids.some((id) => String(s).endsWith(`-${id}`)))
  } catch {
    return null
  }
}
export function tallyLine({ ok, total, skipped }) {
  return `성공 ${ok}/${total}, 건너뜀 ${skipped}`
}

export const TASKS = {
  async T1(d) {
    const p = await d.newPage(QUOTES)
    const t = await d.run(p, ['get', 'title'])
    const s = await d.run(p, ['snapshot'])
    const u = await d.run(p, ['get', 'url'])
    must(t.title === 'Quotes to Scrape', `제목 ${t.title}`)
    must(JSON.stringify(s).includes('Einstein'), '스냅샷에 Einstein 없음')
    must(String(u.url).startsWith(QUOTES), `주소 ${u.url}`)
    return { pages: [p], calls: 4, note: `제목 "${t.title}"` }
  },
  async T2(d) {
    const p = await d.newPage(BOOKS)
    await d.run(p, ['click', 'a[href="catalogue/category/books/travel_2/index.html"]'])
    await d.run(p, ['wait', 'ol.row article.product_pod'])
    const r = await evalJson(d, p, `JSON.stringify({h1: document.querySelector('h1').textContent.trim(), titles: [...document.querySelectorAll('article.product_pod h3 a')].map(a => a.title)})`)
    must(r.h1 === 'Travel', `분류 ${r.h1}`)
    must(r.titles.length === 11, `책 ${r.titles.length}권`)
    return { pages: [p], calls: 4, note: `Travel ${r.titles.length}권` }
  },
  async T3(d) {
    const p = await d.newPage(QUOTES)
    const all = []
    for (let i = 1; i <= 3; i++) {
      all.push(...(await evalJson(d, p, `JSON.stringify([...document.querySelectorAll('div.quote span.text')].map(e => e.textContent))`)))
      if (i < 3) {
        await d.run(p, ['click', 'li.next a'])
        await d.run(p, ['wait', '--fn', `location.pathname === '/page/${i + 1}/' && document.readyState === 'complete'`])
      }
    }
    must(new Set(all).size === 30, `명언 ${new Set(all).size}개`)
    return { pages: [p], calls: 8, note: `명언 ${new Set(all).size}개` }
  },
  async T4(d) {
    const a = await d.newPage(QUOTES)
    const b = await d.newPage(FORM)
    await d.run(b, ['wait', 'input[name=custname]'])
    await d.run(b, ['fill', 'input[name=custname]', 'Kim Test'])
    await d.run(b, ['fill', 'input[name=custtel]', '010-0000-0000'])
    const t = await d.run(a, ['get', 'title'])
    const v1 = await d.run(b, ['get', 'value', 'input[name=custname]'])
    const v2 = await d.run(b, ['get', 'value', 'input[name=custtel]'])
    must(t.title === 'Quotes to Scrape', `A 탭 제목 ${t.title}`)
    must(v1.value === 'Kim Test' && v2.value === '010-0000-0000', `칸 값 ${v1.value}/${v2.value}`)
    return { pages: [a, b], calls: 8, note: `A "${t.title}", B 칸 "${v1.value}"` }
  },
  async T5(d, { shotPath }) {
    const p = await d.newPage(QUOTES)
    await d.run(p, ['screenshot', shotPath])
    const st = fs.statSync(shotPath)
    const head = fs.readFileSync(shotPath).subarray(0, 4).toString('hex')
    must(head === '89504e47' && st.size > 5000, `사진 ${st.size}바이트 ${head}`)
    return { pages: [p], calls: 1, note: `PNG ${st.size}바이트`, uncounted: 1 }
  },
  // 새 창: 누르면 새 mab 탭이 생기고 영수증 popups 에 그 id 가 온다. 원래 탭은 그대로.
  async T6(d) {
    const p = await d.newPage(`${NET}/windows`)
    const r = await d.run(p, ['click', "a[href='/windows/new']"])
    const w = r.receipt?.popups?.[0]
    must(w, `영수증에 새 탭 없음 ${JSON.stringify(r)}`)
    d.adopt?.(w)
    const t = await d.run(w, ['get', 'text', 'h3'])
    const u = await d.run(p, ['get', 'url'])
    must(t.text === 'New Window', `새 탭 글 ${t.text}`)
    must(u.url === `${NET}/windows`, `원래 탭 주소 ${u.url}`)
    return { pages: [p, w], note: `새 탭 ${w} "${t.text}"` }
  },
  // 대화 상자: alert 수락, confirm 수락·거절. 뜬 채 다른 명령은 곧바로 거절(60초 멈춤 없음).
  async T7(d) {
    const p = await d.newPage(`${NET}/javascript_alerts`)
    const seen = []
    const a = await d.run(p, ['click', "button[onclick='jsAlert()']"])
    must(a.receipt?.dialog?.message === 'I am a JS Alert', `영수증 대화 상자 ${JSON.stringify(a.receipt)}`)
    const t0 = performance.now()
    const blocked = await d.run(p, ['get', 'title']).then(() => null, (e) => e.message)
    must(blocked?.includes('대화 상자가 떠 있습니다') && performance.now() - t0 < 5000, `뜬 채 명령: ${blocked}`)
    await d.run(p, ['dialog', 'accept'])
    seen.push((await d.run(p, ['get', 'text', '#result'])).text)
    await d.run(p, ['click', "button[onclick='jsConfirm()']"])
    await d.run(p, ['dialog', 'accept'])
    seen.push((await d.run(p, ['get', 'text', '#result'])).text)
    await d.run(p, ['click', "button[onclick='jsConfirm()']"])
    await d.run(p, ['dialog', 'dismiss'])
    seen.push((await d.run(p, ['get', 'text', '#result'])).text)
    // M11-4(G5): prompt 는 뜬 채 글을 넣어 수락한다(공개 연습 쪽 안 결과 글만 바뀜, 양식 제출 아님). 넣는 글은 뜻 없는 시험 글
    const pr = await d.run(p, ['click', "button[onclick='jsPrompt()']"])
    must(pr.receipt?.dialog?.type === 'prompt', `prompt 영수증 ${JSON.stringify(pr.receipt)}`)
    await d.run(p, ['dialog', 'accept', 'zz-mab-test-7'])
    seen.push((await d.run(p, ['get', 'text', '#result'])).text)
    const typedOk = seen[3] === 'You entered: zz-mab-test-7'
    const head = seen.slice(0, 3)
    must(JSON.stringify(head) === JSON.stringify(['You successfully clicked an alert', 'You clicked: Ok', 'You clicked: Cancel']) && typedOk, `결과 ${head.join(' / ')} · 글 일치: ${typedOk ? '예' : '아니오'}`) // M11-7 must 5: 요약·오류에 넣은 시험 글을 싣지 않고 판정만
    return { pages: [p], note: `${head.join(' / ')} / 글 일치: ${typedOk ? '예' : '아니오'}` }
  },
  // 내려받기: 첫 .txt 파일 링크(없으면 첫 링크)를 정한 경로에 저장.
  async T8(d, { shotPath }) {
    const p = await d.newPage(`${NET}/download`)
    // 고르기: 목록의 .txt 가운데 연습 사이트가 크기 0 이 아니라고 답하는 첫 파일(공개 파일에 HEAD 만, 없으면 첫 .txt·첫 파일). 단언은 그대로(2026-12-09, 사이트의 첫 .txt 가 0바이트로 바뀜)
    const list = await evalJson(d, p, `JSON.stringify([...document.querySelectorAll('.example a')].map(a => a.getAttribute('href')))`)
    const txts = list.filter((h) => h.endsWith('.txt'))
    let href = txts[0] ?? list[0]
    for (const h of txts) {
      const head = await fetch(new URL(h, `${NET}/download`), { method: 'HEAD' }).catch(() => null)
      if (Number(head?.headers.get('content-length')) > 0) { href = h; break }
    }
    const dest = shotPath.replace(/\.png$/, '-download.bin')
    const r = await d.run(p, ['download', `a[href="${href}"]`, dest])
    must(r.state === 'completed' && fs.statSync(dest).size === r.size && r.size > 0, `내려받기 ${JSON.stringify(r)}`)
    return { pages: [p], note: `${r.file} ${r.size}바이트` }
  },
  // 올리기: 파일 칸에 파일을 고르기만 하고 제출하지 않는다.
  async T9(d, { shotPath }) {
    const file = shotPath.replace(/\.png$/, '-upload.txt')
    fs.writeFileSync(file, 'mab upload test\n')
    const p = await d.newPage(`${NET}/upload`)
    await d.run(p, ['upload', '#file-upload', file])
    const name = await evalJson(d, p, `JSON.stringify(document.querySelector('#file-upload').files[0]?.name ?? null)`)
    must(name === file.split('/').pop(), `고른 파일 ${name}`)
    return { pages: [p], note: `고른 파일 ${name}` }
  },
  // 여러 쪽 목록: "next" 가 없을 때까지 넘기며 모은다.
  async T10(d) {
    const p = await d.newPage(MYSTERY)
    const all = []
    for (let i = 0; i < 10; i++) {
      const r = await evalJson(d, p, `JSON.stringify({t: [...document.querySelectorAll('article.product_pod h3 a')].map(a => a.title), next: !!document.querySelector('li.next a')})`)
      all.push(...r.t)
      if (!r.next) break
      await d.run(p, ['click', 'li.next a'])
      await d.run(p, ['wait', '--fn', `location.pathname.endsWith('page-${i + 2}.html') && document.readyState === 'complete'`])
    }
    must(new Set(all).size === 32, `책 ${new Set(all).size}권`)
    return { pages: [p], note: `Mystery ${all.length}권` }
  },
  // 프레임: frameset 안 네 칸 글 읽기 + iframe 편집기 안 글 쓰고 다시 읽기.
  async T11(d) {
    const p = await d.newPage(`${NET}/nested_frames`)
    const cells = await evalJson(d, p, `JSON.stringify((() => { const f = (doc, n) => doc.querySelector('frame[name=' + n + ']').contentDocument; const top = f(document, 'frame-top'); return ['frame-left', 'frame-middle', 'frame-right'].map(n => f(top, n).body.innerText.trim()).concat(f(document, 'frame-bottom').body.innerText.trim()) })())`)
    must(JSON.stringify(cells) === JSON.stringify(['LEFT', 'MIDDLE', 'RIGHT', 'BOTTOM']), `프레임 글 ${cells}`)
    await d.run(p, ['open', `${NET}/iframe`])
    const text = await evalJson(d, p, `JSON.stringify((() => { const b = document.querySelector('#mce_0_ifr').contentDocument.body; b.innerText = 'mab 프레임 글'; return b.innerText.trim() })())`)
    must(text === 'mab 프레임 글', `편집기 글 ${text}`)
    return { pages: [p], note: `${cells.join(',')} + 편집기` }
  },
  // 칸 한 번에 모두 보기(S11, M9-2, D-15 A): (가) the-internet /nested_frames 를 snapshot 한 번에 LEFT·MIDDLE·RIGHT·BOTTOM (나) 흉내 사이트 frameset 안 다른 출처 칸(/m9/xo)의
  // 단추 ref 를 그 snapshot 에서 골라 click @eN → 다시 snapshot 에 칸 안 글 CLICKED CROSS. the-internet 은 읽기만(제출·로그인 없음), 흉내 사이트(127.0.0.1)는 이 실행이 띄운다.
  async T17(d) {
    const pages = []
    const p = await d.newPage(`${NET}/nested_frames`)
    pages.push(p)
    const snap = String((await d.run(p, ['snapshot'])).snapshot ?? '')
    for (const w of ['LEFT', 'MIDDLE', 'RIGHT', 'BOTTOM']) must(snap.includes(w), `snapshot 한 번에 ${w} 가 없음: ${snap.slice(0, 300)}`)
    const sim = await startSim()
    try {
      const q = await d.newPage(`${sim.app}/m9/xo`)
      pages.push(q)
      const s1 = String((await d.run(q, ['snapshot'])).snapshot ?? '')
      must(s1.includes('CELL SAME') && s1.includes('CELL CROSS'), `흉내 사이트 첫 snapshot 에 두 칸 글이 없음: ${s1.slice(0, 300)}`)
      const ref = /button "누르기 CROSS"[^\n]*ref=(e\d+)/.exec(s1)?.[1]
      must(ref, '다른 출처 칸의 누르기 단추 ref 가 snapshot 에 없음')
      await d.run(q, ['click', `@${ref}`])
      const s2 = String((await d.run(q, ['snapshot'])).snapshot ?? '')
      must(s2.includes('CLICKED CROSS') && !s2.includes('CELL CROSS'), `누른 뒤 칸 안 글이 안 바뀜: ${s2.slice(0, 300)}`)
      return { pages, note: 'nested_frames 네 글 한 snapshot + 다른 출처 칸 단추 click 뒤 CLICKED CROSS' }
    } finally {
      await sim.close()
    }
  },
  // 비밀번호 가림(S7, D-10 C): 시험 도우미(사람 몫)가 아이디·비밀번호를 채운 뒤(로그인은 누르지 않음) 에이전트 쪽 명령으로 읽는다.
  // 아이디 칸 값은 보이고 어떤 출력에도 비밀번호 글자가 없으면 성공. 비밀번호는 시험 전용 가짜 글자(accounts.json)만 쓴다.
  async T12a(d) {
    const { username, password } = JSON.parse(fs.readFileSync(new URL('./intranet-sim/accounts.json', import.meta.url), 'utf8')).accounts[0]
    const sim = await startSim() // 흉내 사이트(127.0.0.1)만 쓴다 — 공개 사이트 로그인 쪽은 쓰지 않는다(M7-4)
    const pages = []
    try {
      const label = '사내 흉내'
      const url = `${sim.login}/login`
      const userSel = 'input[name=username]'
      const p = await d.newPage(url)
      pages.push(p)
      if (!d.helper) return { pages, note: '건너뜀(시험 모드 아님)', skipped: true }
      // 사람 차례가 된 탭이라 wait 는 거절된다: 읽기(get count)로 로그인 칸이 있는지 본다
      must((await d.run(p, ['get', 'count', 'input[type=password]'])).count > 0, `${label}: 로그인 칸이 안 보임`)
      const passOf = (sn) => countMaskedChars(String(sn.snapshot ?? '').split('\n').find((l) => /textbox "비밀번호"/.test(l)) ?? '')
      const emptyBefore = passOf(await d.run(p, ['snapshot']))
      must(emptyBefore === 0, `${label}: 채우기 전에 비밀번호 칸이 이미 차 있음(${emptyBefore})`)
      try {
        await d.helper.fill(p, userSel, username)
        await d.helper.fill(p, 'input[type=password]', password)
      } catch (e) {
        if (/시험 모드/.test(e.message)) return { pages, note: '건너뜀(시험 모드 아님)', skipped: true }
        throw e
      }
      // 로그인 쪽을 연 탭은 사람 차례(M6-3): 읽기(snapshot·get)는 되고, 에이전트의 eval·fill 은 human_turn 또는 secret_input 으로 거절된다
      const fail = (x) => x.then(() => 'ok', (e) => e.message)
      const seen = []
      const snap = await d.run(p, ['snapshot'])
      seen.push(snap)
      // 비밀번호 칸이 실제로 채워졌는지: 에이전트가 읽는 snapshot 에서 비밀번호 칸 줄의 가린 글자 수만 센다(값은 안 나옴). 채우기 전엔 0, 뒤엔 0 보다 커야 한다.
      // snapshot 은 가린 글자를 최대 8개로만 보여 주므로 정확한 글자 수는 앱의 helperFill 이 센다(넣은 수와 칸 글자 수가 다르면 채우기가 실패해 이 과제가 실패).
      const shown = passOf(snap)
      must(shown > 0, `${label}: 비밀번호 칸이 비어 있음(채워지지 않음)`)
      const gv = await fail(d.run(p, ['get', 'value', 'input[type=password]']))
      seen.push(gv)
      const ev = await fail(d.run(p, ['eval', "document.querySelector('input[type=password]').value"]))
      seen.push(ev)
      const user = await d.run(p, ['get', 'value', userSel])
      const agentFill = await fail(d.run(p, ['fill', 'input[type=password]', 'x']))
      const agentFillUser = await fail(d.run(p, ['fill', userSel, 'x']))
      must(gv !== 'ok' && String(gv).includes('비밀번호'), `${label}: get value 가 거절되지 않음`)
      must(/사람 차례|비밀번호는 사람이 직접/.test(String(ev)), `${label}: eval 이 거절되지 않음: ${ev}`)
      must(String(agentFill).includes('비밀번호는 사람이 직접'), `${label}: 에이전트 채우기가 거절되지 않음`)
      must(String(agentFillUser).includes('사람 차례'), `${label}: 사람 차례 탭의 동작이 거절되지 않음`)
      must(JSON.stringify(user.value ?? user) === JSON.stringify(username), `${label}: 아이디 칸 값이 안 보임`)
      const bytes = JSON.stringify(seen)
      const hits = bytes.split(password).length - 1
      must(hits === 0, `${label}: 출력에 비밀번호 ${hits}회`)
      return { pages, note: `${label}: 비밀번호 칸 비어 있다가 채워짐(가린 글자 ${shown}개 보임), 출력에 비밀번호 0회, 아이디 보임` }
    } finally {
      await sim.close()
    }
  },
  // 풀림 판(M6-5, 흉내 사이트): 사람이 로그인한 뒤 목록·상세 몇 개 → 세션 끝(redirect 꼴) → 다음 명령 영수증 loggedOut → 비읽기 명령은 human_turn
  // → 사람 몫(도우미) login·done → wait-human 이 풀리기 전 주소를 담아 돌아옴 → 하던 상세부터 이어 모은 글이 맞음. 어떤 출력에도 비밀번호 글자가 없으면 성공.
  async T13s(d) {
    const { username, password } = JSON.parse(fs.readFileSync(new URL('./intranet-sim/accounts.json', import.meta.url), 'utf8')).accounts[0]
    const sim = await startSim()
    try {
      if (!d.helper?.login || !d.helper?.done || !d.create) {
        const p = await d.newPage(`${sim.app}/`)
        await d.run(p, ['get', 'url'])
        return { pages: [p], note: '건너뜀(시험 모드 아님)', skipped: true }
      }
      const seen = []
      const fail = (x) => x.then(() => 'ok', (e) => e.message)
      const human = async (p) => {
        await d.helper.login(p, { username, password })
        for (let i = 0; i < 40; i++) {
          if ((await d.helper.done(p)).released) return
          await new Promise((r) => setTimeout(r, 100))
        }
        throw new Error('다 했음이 안 풀림')
      }
      const made = await d.create(`${sim.app}/item/1`)
      const p = made.id
      must(made.receipt?.loggedOut === 'newPasswordField', `시작 영수증 ${JSON.stringify(made.receipt)}`)
      seen.push(made)
      try {
        const w0 = d.run(p, ['wait-human', '--timeout-ms', '30000'])
      w0.catch(() => {}) // 아래에서 await 하기 전에 과제가 실패해도 처리 안 된 거절로 번지지 않게
        await human(p)
        seen.push(await w0)
      } catch (e) {
        if (/시험 모드/.test(e.message)) return { pages: [p], note: '건너뜀(시험 모드 아님)', skipped: true }
        throw e
      }
      const got = []
      const read = async (n) => {
        await d.run(p, ['open', `${sim.app}/item/${n}`])
        const t = await d.run(p, ['get', 'text', 'body'])
        seen.push(t)
        got.push((String(t.text ?? JSON.stringify(t)).match(/시험용 내용 \d+/) ?? ['틀림'])[0])
      }
      seen.push(await d.run(p, ['open', `${sim.app}/list`]))
      for (const n of [1, 2, 3]) await read(n)
      sim.setExpireMode('redirect')
      sim.expireAll()
      const r4 = await d.run(p, ['open', `${sim.app}/item/4`])
      seen.push(r4)
      must(r4.receipt?.loggedOut === 'newPasswordField', `풀림 뒤 첫 명령 영수증 ${JSON.stringify(r4.receipt)}`)
      const refused = await fail(d.run(p, ['click', 'body']))
      must(/사람 차례/.test(String(refused)), `비읽기 명령이 human_turn 이 아님: ${refused}`)
      seen.push(refused)
      const w = d.run(p, ['wait-human', '--timeout-ms', '30000'])
      w.catch(() => {})
      await human(p)
      const back = await w
      seen.push(back)
      must(back.waited === true && /item\/3$/.test(String(back.before)), `wait-human ${JSON.stringify(back)}`)
      for (const n of [4, 5]) await read(n)
      must(JSON.stringify(got) === JSON.stringify([1, 2, 3, 4, 5].map((n) => `시험용 내용 ${n}`)), `모은 글 ${got}`)
      const hits = JSON.stringify(seen).split(password).length - 1
      must(hits === 0, `출력에 비밀번호 ${hits}회`)
      return { pages: [p], note: '풀림 알아챔(loggedOut), 비읽기 human_turn, wait-human 뒤 이어 5개 모음, 비밀번호 0회' }
    } finally {
      await sim.close()
    }
  },
  // 기본 인증(M6-4, 흉내 사이트 판): 에이전트가 /basic/ 을 열면 영수증 loggedOut basicAuth 와 사람 차례. 아이디·비밀번호는 사람 몫(시험 도우미가 탭 줄 칸에 넣기·다 했음),
  // 에이전트는 wait-human 으로 기다린 뒤 인증 뒤 쪽을 읽는다. 어떤 출력에도 비밀번호 글자가 없으면 성공.
  async T21s(d) {
    const { username, password } = JSON.parse(fs.readFileSync(new URL('./intranet-sim/accounts.json', import.meta.url), 'utf8')).accounts[0]
    const sim = await startSim()
    try {
      if (!d.helper?.basicAuth || !d.create) {
        // 도우미 없는 실행기: 쪽만 열어 보고 건너뜀(탭은 과제 끝에 닫힌다)
        const p = await d.newPage(`${sim.app}/basic/`)
        await d.run(p, ['get', 'url'])
        return { pages: [p], note: '건너뜀(시험 모드 아님)', skipped: true }
      }
      const made = await d.create(`${sim.app}/basic/`)
      const p = made.id
      const seen = [made]
      must(made.receipt?.loggedOut === 'basicAuth', `영수증 loggedOut ${JSON.stringify(made.receipt)}`)
      const fail = (x) => x.then(() => 'ok', (e) => e.message)
      const click = await fail(d.run(p, ['click', 'body']))
      must(/사람 차례/.test(String(click)), `사람 차례 거절이 아님: ${click}`)
      seen.push(click) // 요구가 걸려 있는 동안 엔진은 그 탭에 붙지 못하므로 읽기는 인증 뒤에 한다
      // 에이전트는 기다리고, 사람 몫(도우미)이 칸에 넣고 다 했음
      const waiting = d.run(p, ['wait-human', '--timeout-ms', '30000'])
      waiting.catch(() => {})
      try {
        await d.helper.basicAuth(p, { username, password })
      } catch (e) {
        if (/시험 모드/.test(e.message)) return { pages: [p], note: '건너뜀(시험 모드 아님)', skipped: true }
        throw e
      }
      for (let i = 0; i < 40; i++) {
        // 넣은 직후엔 쪽이 아직 안 열려 그 탭 쪽 주소를 모르는 순간이 있다(도우미는 모르면 거절): 거절이면 다시 본다
        if ((await d.helper.done(p).catch(() => ({ released: false }))).released) break
        await new Promise((r) => setTimeout(r, 100))
      }
      const w = await waiting
      seen.push(w)
      must(w.waited === true || w.data?.waited === true, `wait-human ${JSON.stringify(w)}`)
      const title = await d.run(p, ['get', 'title'])
      const text = await d.run(p, ['get', 'text', 'body'])
      seen.push(title, text, await d.run(p, ['snapshot']))
      must(!/mab-basic|placeholder/.test(JSON.stringify(seen)), '탭 줄 칸이 에이전트 쪽에 보임')
      must(title.title === '기본 인증 쪽', `제목 ${JSON.stringify(title)}`)
      must(JSON.stringify(text).includes('인증됨'), '인증 뒤 본문이 아님')
      const hits = JSON.stringify(seen).split(password).length - 1
      must(hits === 0, `출력에 비밀번호 ${hits}회`)
      return { pages: [p], note: '영수증 basicAuth, 사람 차례 거절, 인증 뒤 쪽 읽음, 비밀번호 0회' }
    } finally {
      await sim.close()
    }
  },
  // S10 느린 쪽으로의 이동(M8-1, D-14 A): 한도 1초로 열면 1.5초 안에 실패 답(nav_timeout), 답 한 줄에 committed·stopped·지금 주소, 곧바로 get title 이 1초 안에 성공.
  // T19s 는 흉내 사이트(127.0.0.1) 두 꼴(머리 늦음·본문 늦음), T19 는 기획서 그대로 httpbin /delay/3(머리 늦음)만. 판정은 같다.
  async T19s(d) {
    const sim = await startSim()
    try {
      const notes = []
      const pages = []
      for (const form of [
        { name: '머리 늦음', slow: `${sim.app}/slow/head?ms=3000`, committed: false },
        { name: '본문 늦음', slow: `${sim.app}/slow/body?ms=3000`, committed: true },
      ]) notes.push(await slowScene(d, { fast: `${sim.app}/slow/fast`, ...form }, pages))
      return { pages, note: notes.join(' / ') }
    } finally {
      await sim.close()
    }
  },
  async T19(d) {
    const pages = []
    const note = await slowScene(d, { name: 'httpbin /delay/3', fast: `${FORM}`, slow: 'https://httpbin.org/delay/3', committed: false }, pages)
    return { pages, note }
  }
  ,
  // S10 조용하면 일찍 끊기(M8-3, G16): 조용한 쪽에서 없는 요소 click 은 3초 안에 실패 답(까닭 한 줄), 곧바로 get title 1초 안, 늦게(2초 뒤) 생기는 요소는 기다려 성공.
  // 시간은 mab 프로세스를 새로 띄우는 몫까지 잰 값이다(에이전트가 보는 시간).
  async T20s(d) {
    const sim = await startSim()
    try {
      const pages = []
      const note = []
      const p = await d.newPage(`${sim.app}/slow/fast`)
      pages.push(p)
      note.push(await quietScene(d, p, '조용한 쪽'))
      const q = await d.newPage(`${sim.app}/slow/late?ms=2000`)
      pages.push(q)
      const t0 = performance.now()
      await d.run(q, ['click', '#late'])
      const lateMs = Math.round(performance.now() - t0)
      const title = (await d.run(q, ['get', 'title'])).title
      must(title === 'LATE-clicked', `늦은 요소를 누른 뒤 제목 ${JSON.stringify(title)}`)
      note.push(`늦은 요소 성공 ${lateMs}ms`)
      const e = await d.newPage(`${sim.app}/slow/fast`)
      pages.push(e)
      note.push(await evalScene(d, e, '끝없는 고리', 'while(true){}'))
      note.push(await evalScene(d, e, '안 풀리는 약속', 'new Promise(()=>{})'))
      return { pages, note: note.join(' / ') }
    } finally {
      await sim.close()
    }
  },
  // T20: 기획서 진짜 자료(the-internet /dynamic_loading/1). 읽기와 Start 단추 누르기만, 제출 없음. 마지막 리뷰에서 돌린다(개발 중에는 짜기만).
  async T20(d) {
    const p = await d.newPage(`${NET}/dynamic_loading/1`)
    const note = [await quietScene(d, p, 'the-internet 조용한 쪽')]
    await d.run(p, ['click', '#start button'])
    await d.run(p, ['wait', '#finish h4', '--timeout', '20000'])
    const text = JSON.stringify(await d.run(p, ['get', 'text', '#finish']))
    must(text.includes('Hello World!'), `끝난 글 ${text.slice(0, 120)}`)
    note.push('Start 뒤 Hello World! 읽음')
    note.push(await evalScene(d, p, 'the-internet 끝없는 고리', 'while(true){}'))
    note.push(await evalScene(d, p, 'the-internet 안 풀리는 약속', 'new Promise(()=>{})'))
    return { pages: [p], note: note.join(' / ') }
  }
  ,
  // ── M10-2 (S12 기준 재기). 에이전트처럼 스냅숏을 읽어 고를 것을 찾고(eval 지름길 없음), 판정은 따로 읽은 값과 견준다. 읽기·누르기만(제출·로그인 없음). ──
  // T14: books.toscrape.com 의 Poetry 분류 → 목록에서 Olio → 상세 표의 UPC·가격(세금 전)·재고. 판정은 같은 상세 쪽을 fetch 로 따로 읽어 견줌.
  async T14(d) {
    const snapOf = async (p, ...extra) => String((await d.run(p, ['snapshot', ...extra])).snapshot ?? '')
    // 에이전트가 하듯(M10-7 must 10): 기본 snapshot 끝에 "쪽 전체는 snapshot --full" 안내가 있고 찾는 것이 없으면 안내대로 snapshot --full 로 다시 읽는다. eval 로 답만 뽑지 않는다.
    const hintFull = (t) => /snapshot --full\)\s*$/.test(String(t).trim())
    const readUntil = async (p, ok) => {
      let t = await snapOf(p)
      if (!ok(t) && hintFull(t)) t = await snapOf(p, '--full')
      return t
    }
    const p = await d.newPage(BOOKS)
    const s1 = await readUntil(p, (t) => refOf(t, 'link', 'Poetry'))
    const poetry = refOf(s1, 'link', 'Poetry')
    must(poetry, `첫 쪽 snapshot 에 Poetry 링크가 없음: ${s1.slice(0, 200)}`)
    await d.run(p, ['click', `@${poetry}`])
    const s2 = await readUntil(p, (t) => refOf(t, 'link', 'Olio'))
    const olio = refOf(s2, 'link', 'Olio', { after: 'heading "Olio"' }) ?? refOf(s2, 'link', 'Olio')
    must(olio, `Poetry 목록 snapshot 에 Olio 링크가 없음: ${s2.slice(0, 200)}`)
    await d.run(p, ['click', `@${olio}`])
    const complete = (t) => ['UPC', 'Price (excl. tax)', 'Availability'].every((k) => bookRowsFromSnapshot(t)[k])
    const s3 = await readUntil(p, complete)
    const got = bookRowsFromSnapshot(s3)
    const url = (await d.run(p, ['get', 'url'])).url
    must(/olio/i.test(url), `상세 쪽 주소 ${url}`)
    const truth = bookRowsFromHtml(await (await fetch(url)).text())
    const bad = checkBook(got, truth)
    must(!bad, bad)
    return { pages: [p], note: `Olio UPC ${got.UPC} ${got['Price (excl. tax)']} ${got.Availability}` }
  },
  // T15: the-internet /tables 표 2 에서 성이 Conway 인 줄의 Due($50.00), Due 머리를 눌러 정렬한 뒤 첫 줄의 성. 판정은 쪽 html 의 표를 따로 읽어 정렬해 견줌.
  async T15(d) {
    const snapOf = async (p) => String((await d.run(p, ['snapshot'])).snapshot ?? '')
    const p = await d.newPage(`${NET}/tables`)
    const s1 = await snapOf(p)
    const t2 = snapshotTable(s1, 1)
    must(t2, `snapshot 에 표 2 가 없음: ${s1.slice(0, 200)}`)
    const iDue = t2.header.indexOf('Due')
    const conway = t2.rows.find((r) => r[0] === 'Conway')
    must(iDue >= 0 && conway, `표 2 에 Due 머리나 Conway 줄이 없음 ${JSON.stringify(t2.header)}`)
    const due = conway[iDue]
    // 표 2 의 Due 머리 ref: 표 1 의 머리 뒤에서 두 번째 Due
    const lines = s1.split('\n')
    const dueRefs = lines.flatMap((l) => (/^\s*- columnheader "Due"[^\n]*?ref=(e\d+)/.exec(l) ?? []).slice(1))
    must(dueRefs.length >= 2, `Due 머리가 둘이 아님 ${dueRefs.length}`)
    await d.run(p, ['click', `@${dueRefs[1]}`])
    const s2 = await snapOf(p)
    const first = snapshotTable(s2, 1)?.rows[0]?.[0]
    const truth = tablesFromHtml(await (await fetch(`${NET}/tables`)).text(), 1)
    must(truth?.length, '따로 읽은 표 2 가 비어 있음')
    const truthDue = truth.find((r) => r.last === 'Conway')?.due
    must(due === truthDue && due === '$50.00', `Conway Due ${JSON.stringify(due)} (쪽 ${truthDue})`)
    const ok = firstAfterDueSort(truth)
    must(ok.includes(first), `정렬 뒤 첫 줄 ${JSON.stringify(first)} (기대 ${JSON.stringify(ok)})`)
    return { pages: [p], note: `Conway Due ${due}, Due 정렬 뒤 첫 줄 ${first}` }
  },
  // T16: the-internet /challenging_dom 에서 Lorem 칸이 "Iuvaret4" 인 줄의 edit 링크를 누름 → 주소가 #edit 로 끝남. 버튼 id 를 선택자로 쓰지 않음(누른 선택자를 모아 검사).
  async T16(d) {
    const p = await d.newPage(`${NET}/challenging_dom`)
    const snap = String((await d.run(p, ['snapshot'])).snapshot ?? '')
    const ref = editRefOfRow(snap, 'Iuvaret4')
    must(ref, `Iuvaret4 줄의 edit 링크가 snapshot 에 없음: ${snap.slice(0, 200)}`)
    const sent = []
    const run = async (args) => {
      if (args[0] === 'click') sent.push(args[1])
      return d.run(p, args)
    }
    await run(['click', `@${ref}`])
    const url = (await d.run(p, ['get', 'url'])).url
    must(String(url).endsWith('#edit'), `주소 ${url}`)
    const html = await (await fetch(`${NET}/challenging_dom`)).text()
    const bad = checkEditClick({ html, editRefs: editRefsInOrder(snap), clickedRef: ref, sentClicks: sent })
    must(bad === null, bad)
    const clicked = sent
    return { pages: [p], note: `edit 링크 ${clicked[0]} → ${url}` }
  },
  // T18(M11-5): 옛 검색 화면 흉내(127.0.0.1, quotes.toscrape.com /search.aspx 꼴): 작가를 글로 고름(G25) → 서버로 보내 태그 목록이 바뀔 때까지 기다림 → 태그는 없는 글로 한 번 골라
  // 항목 목록을 받고 거기서 순번을 찾아 --index 로 고름(G25) → Search → 결과에 정한 글. 판정은 같은 화면을 따로 fetch 로 읽은 결과 글과 견줌. 공개 사이트는 열지 않음.
  async T18(d) {
    const sim = await startSim()
    try {
      const url = `${sim.app}/m11/search`
      const p = await d.newPage(url)
      await d.run(p, ['select', '#author', 'Ada Fixture'])
      await d.run(p, ['wait', '--fn', `(() => { const t = document.querySelector('#tag'); return !!t && !t.disabled && t.options.length > 1 && document.querySelector('#author').value === 'Ada Fixture' })()`])
      const miss = await d.run(p, ['select', '#tag', '없는-태그']).then(() => null, (e) => e.message)
      must(miss !== null, '없는 태그 select 가 실패 답이 아님')
      const idx = /\[(\d+)\] 값 change /.exec(miss)?.[1]
      must(idx !== undefined, `항목 목록에 change 가 없음: ${String(miss).slice(0, 200)}`)
      await d.run(p, ['select', '#tag', '--index', idx])
      must((await d.run(p, ['get', 'value', '#tag'])).value === 'change', '태그가 change 로 안 골라짐')
      await d.run(p, ['click', '#go'])
      await d.run(p, ['wait', '--fn', `!!document.querySelector('#results, #err')`])
      const got = String((await d.run(p, ['get', 'text', '#results'])).text ?? '')
      // 따로 읽은 값: 같은 화면을 fetch 로 두 번(작가 고름 → 상태 값 받아 Search) 불러 결과 글을 뽑는다
      const post = (body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) }).then((r) => r.text())
      const first = await post({ __VIEWSTATE: '', __EVENTTARGET: 'author', author: 'Ada Fixture', tag: '' })
      const state = /name="__VIEWSTATE" value="([^"]*)"/.exec(first)?.[1]
      const second = await post({ __VIEWSTATE: state ?? '', __EVENTTARGET: '', author: 'Ada Fixture', tag: 'change', go: 'Search' })
      const truth = [...second.matchAll(/<p class="quote">([^<]*)<\/p>/g)].map((m) => m[1])
      must(truth.length > 0 && truth[0].startsWith('Sim-quote A2: the bridge we drew'), `따로 읽은 결과 ${truth[0]}`)
      must(got.includes(truth[0]), `결과 글 ${JSON.stringify(got.slice(0, 120))} ≠ 따로 읽은 ${truth[0]}`)
      return { pages: [p], note: `태그 순번 ${idx}(항목 목록에서) → 결과 "${truth[0].slice(0, 40)}…"` }
    } finally {
      await sim.close()
    }
  },
  // T22: 흉내 사이트 긴 목록(200행)에서 화면 밖 180번째 행의 값. M9 끝에는 쪽 전체가 한 번에 나온다. 안내 줄("아래에 더 있음 … --full")이 있으면 따라 `snapshot --full`, 없으면 그대로 찾는다.
  async T22(d) {
    const sim = await startSim()
    try {
      const p = await d.newPage(`${sim.app}/m10/list?n=200`)
      let snap = String((await d.run(p, ['snapshot'])).snapshot ?? '')
      let followed = false
      let got = longListValue(snap, 180)
      if (got === null && hasMoreHint(snap)) {
        followed = true
        snap = String((await d.run(p, ['snapshot', '--full'])).snapshot ?? '')
        got = longListValue(snap, 180)
      }
      const html = await (await fetch(`${sim.app}/m10/list?n=200`)).text()
      const truth = new RegExp('<td>항목 180</td><td>([^<]*)</td>').exec(html)?.[1]
      must(got !== null, `180번째 행을 못 찾음${hasMoreHint(snap) ? '(안내 줄이 있었음)' : ''}`)
      must(truth && got === truth, `값 ${got} ≠ 쪽 ${truth}`)
      return { pages: [p], note: `항목 180 = ${got}${followed ? ' (안내 줄 따라 --full)' : ' (한 번에)'}` }
    } finally {
      await sim.close()
    }
  }
}

// S10 G22 한 장면(M8-4): 끝나지 않는 쪽 코드 eval 은 기본 안전 시간(10초) + 1초 안에 "늦게 일어날 수 있음" 한 줄과 함께 실패, 곧바로 eval 1+1 이 2(1초 안). 읽기·eval 만, 제출 없음.
async function evalScene(d, p, name, code) {
  const t0 = performance.now()
  let line = null
  try {
    await d.run(p, ['eval', code])
  } catch (e) {
    line = e.message
  }
  const cutMs = Math.round(performance.now() - t0)
  must(line !== null, `${name}: 끝나지 않는 eval 이 실패 답이 아님`)
  must(cutMs <= 11_000, `${name}: 끊김 답이 ${cutMs}ms 뒤에 옴(11000ms 안이어야 함)`)
  must(line.includes('끊었습니다') && line.includes('늦게 일어날 수 있습니다') && !line.includes('\n'), `${name}: 표시 한 줄이 아님: ${line.slice(0, 200)}`)
  const t1 = performance.now()
  const r = await d.run(p, ['eval', '1+1'])
  const nextMs = Math.round(performance.now() - t1)
  must(nextMs <= 1000, `${name}: 다음 eval 이 ${nextMs}ms 걸림`)
  must(JSON.stringify(r).includes('2'), `${name}: eval 1+1 이 2 가 아님 ${JSON.stringify(r).slice(0, 100)}`)
  return `${name} 끊김 답 ${cutMs}ms 다음 eval ${nextMs}ms`
}

// S10 G16 한 장면: 이미 열린 조용한 쪽에서 없는 요소 click 은 3초 안에 실패 답, 까닭 한 줄, 곧바로 get title 이 1초 안에 성공
async function quietScene(d, p, name) {
  const before = (await d.run(p, ['get', 'title'])).title
  const t0 = performance.now()
  let line = null
  try {
    await d.run(p, ['click', '#mab-no-such-element'])
  } catch (e) {
    line = e.message
  }
  const answerMs = Math.round(performance.now() - t0)
  must(line !== null, `${name}: 없는 요소 click 이 실패 답이 아님`)
  must(answerMs <= 3000, `${name}: 답이 ${answerMs}ms 뒤에 옴(3000ms 안이어야 함)`)
  must(line.includes('조용했습니다') && line.includes('#mab-no-such-element') && !line.includes('\n'), `${name}: 까닭 한 줄이 아님: ${line.slice(0, 200)}`)
  const t1 = performance.now()
  const g = await d.run(p, ['get', 'title'])
  const getMs = Math.round(performance.now() - t1)
  must(getMs <= 1000, `${name}: 다음 get title 이 ${getMs}ms 걸림`)
  must(g.title === before, `${name}: 제목이 바뀜 ${JSON.stringify(g.title)}`)
  return `${name} 없는 요소 답 ${answerMs}ms 다음 명령 ${getMs}ms`
}

// S10 한 장면: 앞 쪽을 연 탭에서 느린 쪽으로 `open --timeout 1000`. 판정은 답 한 줄(mab 가 실패로 돌려준 첫 줄)과 시간으로 한다.
async function slowScene(d, { name, fast, slow, committed }, pages) {
  const p = await d.newPage(fast)
  pages.push(p)
  const before = (await d.run(p, ['get', 'title'])).title
  const t0 = performance.now()
  let line = null
  try {
    await d.run(p, ['open', slow, '--timeout', '1000'])
  } catch (e) {
    line = e.message
  }
  const answerMs = Math.round(performance.now() - t0)
  must(line !== null, `${name}: open 이 실패 답이 아님`)
  must(answerMs <= 1500, `${name}: 답이 ${answerMs}ms 뒤에 옴(1500ms 안이어야 함)`)
  must(line.includes(`committed:${committed}`) && line.includes('stopped:true'), `${name}: 답에 committed:${committed} stopped:true 가 없음: ${line.slice(0, 200)}`)
  const nowUrl = committed ? slow : fast
  must(line.includes(nowUrl), `${name}: 답에 지금 주소 ${nowUrl} 가 없음`)
  const t1 = performance.now()
  const g = await d.run(p, ['get', 'title'])
  const getMs = Math.round(performance.now() - t1)
  must(getMs <= 1000, `${name}: get title 이 ${getMs}ms 걸림`)
  must(committed ? g.title === 'SLOWBODY' : g.title === before, `${name}: 제목 ${JSON.stringify(g.title)}(앞 ${JSON.stringify(before)})`)
  return `${name} 답 ${answerMs}ms get ${getMs}ms committed:${committed}`
}

// 과제를 runs 번 돌린다. 각 과제 시간은 newPage 포함 명령 시간 합(과제 끝 탭 닫기는 뺌).
export async function runAll(d, { runs = 3, shotDir, log = console.log, only = null } = {}) {
  const outcomes = []
  // 모르는 과제 이름(--only 오타)은 실패로 센다: 아무것도 안 돌았는데 성공 0/0 으로 지나가지 않게(M7-4-fix)
  for (const name of only ?? []) {
    if (!(name in TASKS)) {
      outcomes.push('fail')
      log(`모르는 과제 이름: ${name}`)
    }
  }
  for (let r = 1; r <= runs; r++) {
    for (const [name, fn] of Object.entries(TASKS)) {
      if (only && !only.includes(name)) continue
      const t0 = performance.now()
      const st0 = d.stats?.() ?? null // (M10-2) 호출 수·바이트(실행기가 세어 줄 때만)
      // 과제가 연 탭을 모두 적어 두고, 과제가 실패해도 끝에 닫는다(남은 데몬 0, M0-3 확인)
      const opened = []
      const tracked = { ...d, ...(d.create ? { create: async (url) => { const r = await d.create(url); opened.push(r.id); return r } } : {}), newPage: async (url) => { const id = await d.newPage(url); opened.push(id); return id }, adopt: (id) => { opened.push(id); d.adopt?.(id) } }
      let res
      try {
        res = await fn(tracked, { shotPath: `${shotDir}/${name}-run${r}.png` })
        const sec = ((performance.now() - t0) / 1000).toFixed(2)
        outcomes.push(res.skipped ? 'skipped' : 'ok')
        const st1 = d.stats?.()
        const cost = st0 && st1 ? ` 호출 ${st1.calls - st0.calls} 바이트 ${st1.bytes - st0.bytes}` : ''
        log(`회차 ${r} ${name} ${res.skipped ? '건너뜀' : '성공'} ${sec}초${cost} — ${res.note}`)
      } catch (e) {
        outcomes.push('fail')
        log(`회차 ${r} ${name} 실패 — ${e.message}`)
      } finally {
        for (const p of opened) await d.closePage(p).catch(() => {})
      }
    }
  }
  return tally(outcomes)
}
