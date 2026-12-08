const s = await newSpace("T3"), p = s.tab
await p.goto("https://quotes.toscrape.com/")
const all = []
for (let i = 1; i <= 3; i++) {
  all.push(...await p.eval(() => [...document.querySelectorAll("div.quote span.text")].map(e => e.textContent)))
  if (i < 3) { await p.click("li.next a"); await p.waitForURL(`**/page/${i + 1}/`) }
}
console.log(JSON.stringify({ space: s.id, n: new Set(all).size }))
