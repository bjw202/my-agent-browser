const task = await taskSpace("T15"), page = task.page("p1")
// ego 스냅숏의 표 2(두 번째 `table` 줄) 행들: 행마다 table_cell 글 목록
const table2 = (snap) => { const ls = snap.split("\n"); const t = ls.flatMap((l, i) => (/^\s*table$/.test(l) ? [i] : [])); const rows = []; let cur = null; for (const l of ls.slice(t[1])) { if (/^\s*table_row$/.test(l)) rows.push((cur = [])); else { const m = /^\s*text "(.*)"$/.exec(l); if (m && cur) cur.push(m[1]) } } return rows }
await page.goto("https://the-internet.herokuapp.com/tables")
const s1 = await page.snapshot(); console.log(s1)
const rows = table2(s1)
const due = rows.find(r => r[0] === "Conway")[rows[0].indexOf("Due")]
await page.click("#table2 thead .dues")
const s2 = await page.snapshot(); console.log(s2)
const first = table2(s2)[1][0]
const truth = await page.evaluate(() => { const rs = [...document.querySelectorAll("#table2 tbody tr")].map(r => ({ last: r.querySelector(".last-name").textContent.trim(), due: Number(r.querySelector(".dues").textContent.replace(/[^0-9.]/g, "")) })); const min = Math.min(...rs.map(r => r.due)); return rs.filter(r => r.due === min).map(r => r.last) })
console.log(JSON.stringify({ space: task.spaceId, due, first, firstOk: truth.includes(first) }))
