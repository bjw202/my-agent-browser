const s = await newSpace("T14"), p = s.tab
const refOf = (snap, name, after) => { const ls = snap.split("\n"); const from = after ? ls.findIndex(l => l.includes(after)) + 1 : 0; for (const l of ls.slice(from)) { const m = new RegExp('^\\s*- link "' + name + '"[^\\n]*?ref=(e\\d+)').exec(l); if (m) return m[1] } return null }
await p.goto("https://books.toscrape.com/")
const s1 = await p.snapshot(); console.log(s1)
await p.click("@" + refOf(s1, "Poetry"))
const s2 = await p.snapshot(); console.log(s2)
await p.click("@" + (refOf(s2, "Olio", 'heading "Olio"') ?? refOf(s2, "Olio")))
const s3 = await p.snapshot(); console.log(s3)
const row = (k) => { const ls = s3.split("\n"); const i = ls.findIndex(l => l.includes('rowheader "' + k + '"')); return /cell "(.*?)"/.exec(ls[i + 1])?.[1] }
const url = await p.url()
console.log(JSON.stringify({ space: s.id, url, upc: row("UPC"), price: row("Price (excl. tax)"), stock: row("Availability") }))
