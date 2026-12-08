const s = await newSpace("T6"), p = s.tab
await p.goto("https://the-internet.herokuapp.com/windows")
const r = await p.click("a[href='/windows/new']")
const w = tab(r.receipt.popups[0])
console.log(JSON.stringify({ space: s.id, popup: await w.text("h3"), back: await p.url() }))
