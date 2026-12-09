const task = await taskSpace("T16"), page = task.page("p1")
await page.goto("https://the-internet.herokuapp.com/challenging_dom")
const snap = await page.snapshot(); console.log(snap)
const ls = snap.split("\n"), i = ls.findIndex(l => l.trim() === 'text "Iuvaret4"')
const ref = ls.slice(i + 1).map(l => /anchor \[ref=(\d+)[^\]]*#edit\]/.exec(l)).find(Boolean)[1]
const sent = ["@" + ref]
await page.click(sent[0])
console.log(JSON.stringify({ space: task.spaceId, url: await page.url(), sel: sent[0], sent, editRefs: [...snap.matchAll(/anchor \[ref=(\d+)[^\]]*#edit\]/g)].map(m => m[1]) }))
