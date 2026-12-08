const task = await taskSpace("T9"), page = task.page("p1")
await page.goto("https://the-internet.herokuapp.com/upload")
await page.setInputFiles("#file-upload", ["__DIR__/upload.txt"])
console.log(JSON.stringify({ space: task.spaceId, name: await page.evaluate(() => document.querySelector("#file-upload").files[0]?.name) }))
