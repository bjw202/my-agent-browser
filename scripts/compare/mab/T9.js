const s = await newSpace("T9"), p = s.tab
await p.goto("https://the-internet.herokuapp.com/upload")
await p.upload("#file-upload", "__DIR__/upload.txt")
console.log(JSON.stringify({ space: s.id, name: await p.eval(() => document.querySelector("#file-upload").files[0]?.name) }))
