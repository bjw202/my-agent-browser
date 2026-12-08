const s = await newSpace("T1"), p = s.tab
await p.goto("https://quotes.toscrape.com/")
const snap = await p.snapshot()
console.log(JSON.stringify({ space: s.id, title: await p.title(), url: await p.url(), einstein: snap.includes("Einstein") }))
