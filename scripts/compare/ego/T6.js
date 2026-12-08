const task = await taskSpace("T6"), page = task.page("p1")
await page.goto("https://the-internet.herokuapp.com/windows")
const popup = page.waitForEvent("popup")
await page.click("a[href='/windows/new']")
const w = await popup
await w.waitForLoadState()
console.log(JSON.stringify({ space: task.spaceId, popup: await w.evaluate(() => document.querySelector("h3").innerText), back: await page.url() }))
