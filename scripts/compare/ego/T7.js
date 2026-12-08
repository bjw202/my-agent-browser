const task = await taskSpace("T7"), page = task.page("p1")
await page.goto("https://the-internet.herokuapp.com/javascript_alerts")
const results = []
for (const [btn, ok] of [["jsAlert", true], ["jsConfirm", true], ["jsConfirm", false]]) {
  await page.click(`button[onclick='${btn}()']`)
  ok ? await page.acceptDialog() : await page.dismissDialog()
  results.push(await page.evaluate(() => document.querySelector("#result").innerText))
}
console.log(JSON.stringify({ space: task.spaceId, results }))
