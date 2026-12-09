const s = await newSpace("T16"), p = s.tab
await p.goto("https://the-internet.herokuapp.com/challenging_dom")
const snap = await p.snapshot(); console.log(snap)
const ls = snap.split("\n"), i = ls.findIndex(l => l.includes('cell "Iuvaret4"'))
const ref = ls.slice(i + 1).map(l => /link "edit"[^\n]*?ref=(e\d+)/.exec(l)).find(Boolean)[1]
const sent = ["@" + ref]
await p.click(sent[0])
console.log(JSON.stringify({ space: s.id, url: await p.url(), sel: sent[0], sent, editRefs: [...snap.matchAll(/link "edit"[^\n]*?ref=(e\d+)/g)].map(m => m[1]) }))
