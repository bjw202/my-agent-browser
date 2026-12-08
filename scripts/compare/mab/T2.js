const s = await newSpace("T2"), p = s.tab
await p.goto("https://books.toscrape.com/")
await p.click('a[href="catalogue/category/books/travel_2/index.html"]')
await p.waitFor("ol.row article.product_pod")
console.log(JSON.stringify({ space: s.id, ...await p.eval(() => ({ h1: document.querySelector("h1").textContent.trim(), titles: [...document.querySelectorAll("article.product_pod h3 a")].map(a => a.title) })) }))
