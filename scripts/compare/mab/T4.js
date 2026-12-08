const s = await newSpace("T4"), a = s.tab
await a.goto("https://quotes.toscrape.com/")
const b = await s.newTab("https://httpbin.org/forms/post")
await b.fill("input[name=custname]", "Kim Test")
await b.fill("input[name=custtel]", "010-0000-0000")
console.log(JSON.stringify({ space: s.id, a: await a.title(), name: await b.value("input[name=custname]"), tel: await b.value("input[name=custtel]") }))
