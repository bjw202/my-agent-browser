const task = await taskSpace("T10"), page = task.page("p1")
await page.goto("https://books.toscrape.com/catalogue/category/books/mystery_3/index.html")
const all = []
for (let i = 2; ; i++) {
  const r = await page.evaluate(() => ({ t: [...document.querySelectorAll("article.product_pod h3 a")].map(a => a.title), next: !!document.querySelector("li.next a") }))
  all.push(...r.t)
  if (!r.next) break
  await page.click("li.next a"); await page.waitForURL(`**/page-${i}.html`)
}
console.log(JSON.stringify({ space: task.spaceId, n: new Set(all).size }))
