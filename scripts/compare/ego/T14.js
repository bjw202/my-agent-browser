const task = await taskSpace("T14"), page = task.page("p1")
// ego 스냅숏: 링크는 `anchor [ref=N …]` 다음 줄에 `text "이름"`
const refOfText = (snap, text) => { const ls = snap.split("\n"); for (let i = 1; i < ls.length; i++) if (ls[i].trim() === `text "${text}"`) { const m = /anchor[^\n]*\[ref=(\d+)/.exec(ls[i - 1]); if (m) return m[1] } return null }
await page.goto("https://books.toscrape.com/")
const s1 = await page.snapshot(); console.log(s1)
await page.click("@" + refOfText(s1, "Poetry")); await page.waitForURL("**/poetry_23/**")
const s2 = await page.snapshot(); console.log(s2)
await page.click("@" + refOfText(s2, "Olio")); await page.waitForURL("**/olio_984/**")
let s3 = await page.snapshot(); console.log(s3)
const cellOf = (snap, k) => { const ls = snap.split("\n"); const i = ls.findIndex(l => l.trim() === `text "${k}"`); return i < 0 ? undefined : /text "(.*)"/.exec(ls[i + 2] ?? "")?.[1] }
// 위 값이 화면 밖이면 안내 줄("[more content below the viewport …]")을 따라 쪽 전체를 다시 읽는다
if (cellOf(s3, "Availability") === undefined && s3.includes("[more content below")) { s3 = await page.snapshot({ scope: "full_page" }); console.log(s3) }
console.log(JSON.stringify({ space: task.spaceId, url: await page.url(), upc: cellOf(s3, "UPC"), price: cellOf(s3, "Price (excl. tax)"), stock: cellOf(s3, "Availability") }))
