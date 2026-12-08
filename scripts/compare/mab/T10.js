const s = await newSpace("T10"), p = s.tab
await p.goto("https://books.toscrape.com/catalogue/category/books/mystery_3/index.html")
const all = []
for (let i = 2; ; i++) {
  const r = await p.eval(() => ({ t: [...document.querySelectorAll("article.product_pod h3 a")].map(a => a.title), next: !!document.querySelector("li.next a") }))
  all.push(...r.t)
  if (!r.next) break
  await p.click("li.next a"); await p.waitForURL(`**/page-${i}.html`)
}
console.log(JSON.stringify({ space: s.id, n: new Set(all).size }))
