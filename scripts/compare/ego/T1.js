const task = await taskSpace("T1"), page = task.page("p1")
await page.goto("https://quotes.toscrape.com/")
const snap = await page.snapshot()
console.log(JSON.stringify({ space: task.spaceId, title: await page.title(), url: await page.url(), einstein: snap.includes("Einstein") }))
