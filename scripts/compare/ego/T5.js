const task = await taskSpace("T5"), page = task.page("p1")
await page.goto("https://quotes.toscrape.com/")
console.log(JSON.stringify({ space: task.spaceId, path: await page.screenshot({ path: "__DIR__/T5.png" }) }))
