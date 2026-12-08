// T1~T5 과제 (판정 보고 browser-verdict.md 2절). driver 만 바꿔 엔진 단독·mab 양쪽에서 같은 순서로 돈다.
// driver: { newPage(url) -> 탭 id, run(탭 id, args) -> data(실패면 throw), closePage(탭 id) }
import fs from 'node:fs'

const QUOTES = 'https://quotes.toscrape.com/'
const BOOKS = 'https://books.toscrape.com/'
const FORM = 'https://httpbin.org/forms/post'

function must(cond, msg) {
  if (!cond) throw new Error(msg)
}
const evalJson = async (d, p, js) => {
  const r = await d.run(p, ['eval', js])
  return typeof r.result === 'string' ? JSON.parse(r.result) : r.result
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
  }
}

// 과제를 runs 번 돌린다. 각 과제 시간은 newPage 포함 명령 시간 합(과제 끝 탭 닫기는 뺌).
export async function runAll(d, { runs = 3, shotDir, log = console.log } = {}) {
  let ok = 0
  let total = 0
  for (let r = 1; r <= runs; r++) {
    for (const [name, fn] of Object.entries(TASKS)) {
      total++
      const t0 = performance.now()
      // 과제가 연 탭을 모두 적어 두고, 과제가 실패해도 끝에 닫는다(남은 데몬 0, M0-3 확인)
      const opened = []
      const tracked = { ...d, newPage: async (url) => { const id = await d.newPage(url); opened.push(id); return id } }
      let res
      try {
        res = await fn(tracked, { shotPath: `${shotDir}/${name}-run${r}.png` })
        const sec = ((performance.now() - t0) / 1000).toFixed(2)
        ok++
        log(`회차 ${r} ${name} 성공 ${sec}초 — ${res.note}`)
      } catch (e) {
        log(`회차 ${r} ${name} 실패 — ${e.message}`)
      } finally {
        for (const p of opened) await d.closePage(p).catch(() => {})
      }
    }
  }
  return { ok, total }
}
