const s = await newSpace("T8"), p = s.tab
await p.goto("https://the-internet.herokuapp.com/download")
const href = await p.eval(() => (l => l.find(h => h.endsWith(".txt")) ?? l[0])([...document.querySelectorAll(".example a")].map(a => a.getAttribute("href"))))
const d = await p.download(`a[href="${href}"]`, "__DIR__/T8.bin")
console.log(JSON.stringify({ space: s.id, path: d.path, size: d.size }))
