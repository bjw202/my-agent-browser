const task = await taskSpace("T3"), page = task.page("p1")
await page.goto("https://quotes.toscrape.com/")
const all = []
for (let i = 1; i <= 3; i++) {
  all.push(...await page.evaluate(() => [...document.querySelectorAll("div.quote span.text")].map(e => e.textContent)))
  if (i < 3) { await page.click("li.next a"); await page.waitForURL(`**/page/${i + 1}/`) }
}
console.log(JSON.stringify({ space: task.spaceId, n: new Set(all).size }))
