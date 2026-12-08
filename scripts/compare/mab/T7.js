const s = await newSpace("T7"), p = s.tab
await p.goto("https://the-internet.herokuapp.com/javascript_alerts")
const results = []
for (const [btn, ok] of [["jsAlert", true], ["jsConfirm", true], ["jsConfirm", false]]) {
  await p.click(`button[onclick='${btn}()']`)
  ok ? await p.acceptDialog() : await p.dismissDialog()
  results.push(await p.text("#result"))
}
console.log(JSON.stringify({ space: s.id, results }))
