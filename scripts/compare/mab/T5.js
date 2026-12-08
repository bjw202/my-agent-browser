const s = await newSpace("T5"), p = s.tab
await p.goto("https://quotes.toscrape.com/")
console.log(JSON.stringify({ space: s.id, path: await p.screenshot("__DIR__/T5.png") }))
