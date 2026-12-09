const s = await newSpace("T15"), p = s.tab
await p.goto("https://the-internet.herokuapp.com/tables")
const s1 = await p.snapshot(); console.log(s1)
const ls = s1.split("\n")
const t2 = ls.findIndex((l, i) => /^\s*- table\b/.test(l) && ls.slice(0, i).some(x => /^\s*- table\b/.test(x)))
const seg = ls.slice(t2)
const dueRef = /columnheader "Due"[^\n]*?ref=(e\d+)/.exec(seg.join("\n"))[1]
const ci = seg.findIndex(l => l.includes('cell "Conway"'))
const due = /cell "(.*?)"/.exec(seg[ci + 3])[1]
await p.click("@" + dueRef)
const s2 = await p.snapshot(); console.log(s2)
const l2 = s2.split("\n"), u2 = l2.findIndex((l, i) => /^\s*- table\b/.test(l) && l2.slice(0, i).some(x => /^\s*- table\b/.test(x)))
const first = /cell "(.*?)"/.exec(l2.slice(u2).find(l => /^\s*- cell/.test(l)))[1]
// 판정용: 쪽의 표 2 를 따로 읽어 Due 오름차순 첫 줄(같은 Due 면 모두)
const truth = await p.eval(() => { const rows = [...document.querySelectorAll("#table2 tbody tr")].map(r => ({ last: r.querySelector(".last-name").textContent.trim(), due: Number(r.querySelector(".dues").textContent.replace(/[^0-9.]/g, "")) })); const min = Math.min(...rows.map(r => r.due)); return rows.filter(r => r.due === min).map(r => r.last) })
console.log(JSON.stringify({ space: s.id, due, first, firstOk: truth.includes(first) }))
