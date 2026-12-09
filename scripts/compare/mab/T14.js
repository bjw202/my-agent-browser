const s = await newSpace("T14"), p = s.tab
const refOf = (snap, name, after) => { const ls = snap.split("\n"); const from = after ? ls.findIndex(l => l.includes(after)) + 1 : 0; for (const l of ls.slice(from)) { const m = new RegExp('^\\s*- link "' + name + '"[^\\n]*?ref=(e\\d+)').exec(l); if (m) return m[1] } return null }
// 에이전트가 하듯: 기본 snapshot 끝에 "쪽 전체는 snapshot --full" 안내가 있고 찾는 것이 없으면 안내대로 snapshot --full 로 다시 읽는다(eval 지름길 없음)
const read = async (ok) => { let t = await p.snapshot(); console.log(t); if (!ok(t) && /snapshot --full\)\s*$/.test(t.trim())) { t = (await p.run("snapshot", "--full")).snapshot; console.log(t) } return t }
await p.goto("https://books.toscrape.com/")
const s1 = await read(t => refOf(t, "Poetry"))
await p.click("@" + refOf(s1, "Poetry"))
const s2 = await read(t => refOf(t, "Olio"))
await p.click("@" + (refOf(s2, "Olio", 'heading "Olio"') ?? refOf(s2, "Olio")))
const s3 = await read(t => t.includes('rowheader "UPC"') && t.includes('rowheader "Availability"'))
const row = (k) => { const ls = s3.split("\n"); const i = ls.findIndex(l => l.includes('rowheader "' + k + '"')); return /cell "(.*?)"/.exec(ls[i + 1])?.[1] }
const url = await p.url()
console.log(JSON.stringify({ space: s.id, url, upc: row("UPC"), price: row("Price (excl. tax)"), stock: row("Availability") }))
