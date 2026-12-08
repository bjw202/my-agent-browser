const s = await newSpace("T11"), p = s.tab
await p.goto("https://the-internet.herokuapp.com/nested_frames")
const top = ["frame[name=frame-top]"]
const cells = [await p.frame([...top, "frame[name=frame-left]"]).text(), await p.frame([...top, "frame[name=frame-middle]"]).text(), await p.frame([...top, "frame[name=frame-right]"]).text(), await p.frame("frame[name=frame-bottom]").text()]
await p.goto("https://the-internet.herokuapp.com/iframe")
const ed = p.frame("#mce_0_ifr")
await ed.fill("#tinymce", "mab 프레임 글")
console.log(JSON.stringify({ space: s.id, cells, editor: await ed.text("#tinymce") }))
