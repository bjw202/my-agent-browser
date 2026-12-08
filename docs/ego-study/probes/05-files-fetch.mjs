// 05 내려받기 저장, 파일 올리기(고르기까지, 제출 안 함), 파일 고르기 창 가로채기, page.fetch (the-internet, httpbin)
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step, WORK } = H;
const fs = await import("node:fs/promises");
const task = await H.mainSpace();
const page = task.page("p1");
await step("goto download", () => page.goto("https://the-internet.herokuapp.com/download"));
const first = await page.evaluate(() => { const a = [...document.querySelectorAll("#content a")].find((x) => /\.txt$/.test(x.textContent.trim())); return a && a.textContent.trim(); });
console.log("first txt link", first);
const dp = page.waitForEvent("download", { timeout: 30000 });
const rc = await step("click download link (receipt)", () => page.click(`text="${first}"`), 1000);
const d = await step("download event", async () => { const d = await dp; return { url: d.url(), name: d.suggestedFilename(), page: d.page()?.label }; });
await step("saveAs", async () => { const dd = await dp; await dd.saveAs(WORK + "/dl/" + dd.suggestedFilename()); return (await fs.stat(WORK + "/dl/" + dd.suggestedFilename())).size; });
await step("path/failure", async () => { const dd = await dp; return { path: (await dd.path()).replace(/.*\//, "…/"), failure: await dd.failure() }; });
// 그냥 누른 내려받기(기다림 없이): 첫 관찰 때 사람의 내려받기 폴더(~/Downloads)에 파일이 남았다. 다시 돌릴 때는 막아 둔다.
const PLAIN_DOWNLOAD = false;
if (PLAIN_DOWNLOAD) {
  await step("click download without wait (receipt)", () => page.click(`text="${first}"`), 1000);
  await step("tabs after plain download", async () => (await task.tabs()).map(({ label, url }) => ({ label, url })));
}

await fs.writeFile(WORK + "/upload-probe.txt", "probe upload file\n");
await step("goto upload", () => page.goto("https://the-internet.herokuapp.com/upload"));
await step("setInputFiles", () => page.setInputFiles("#file-upload", [WORK + "/upload-probe.txt"]), 1000);
await step("chosen name", () => page.evaluate(() => [...document.querySelector("#file-upload").files].map((f) => f.name + ":" + f.size)));
await step("setInputFiles relative path", () => page.setInputFiles("#file-upload", ["upload-probe.txt"]));
await step("setInputFiles missing file", () => page.setInputFiles("#file-upload", [WORK + "/nope.txt"]));
// 클릭으로 열리는 파일 고르기 창(드래그 영역). 주의: 이 칸(dropzone)은 파일을 넣자마자 연습 사이트 /upload 로 올린다.
// 첫 관찰 때 18바이트 연습 파일 하나가 실제로 올라갔다. 다시 돌릴 때는 막아 둔다(제출 금지 규칙).
const DROPZONE_UPLOADS = false;
if (DROPZONE_UPLOADS) {
  const cp = page.waitForFileChooser({ timeout: 5000 });
  await step("click drag-drop area", () => page.click("#drag-drop-upload"), 1000);
  await step("chooser", async () => { const c = await cp; return { multiple: c.isMultiple(), set: await c.setFiles(WORK + "/upload-probe.txt") }; });
  await step("drag area shows", () => page.evaluate(() => document.querySelector("#drag-drop-upload")?.innerText.slice(0, 120)));
}
await step("waitForFileChooser none", () => page.waitForFileChooser({ timeout: 1000 }));

await step("goto httpbin", () => page.goto("https://httpbin.org/"));
await step("fetch relative get", () => page.fetch("/get?probe=1", { timeout: 10000 }), 400);
await step("fetch post json echo", () => page.fetch("/post", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ probe: true }), timeout: 10000 }), 400);
await step("fetch 404", () => page.fetch("/status/404", { timeout: 10000 }), 300);
await step("fetch saveAs png", async () => { const r = await page.fetch("/image/png", { saveAs: WORK + "/img.png", timeout: 10000 }); return { r, size: (await fs.stat(WORK + "/img.png")).size }; }, 400);
await step("fetch cross-origin (CORS)", () => page.fetch("https://quotes.toscrape.com/", { timeout: 10000 }), 300);
await step("fetch timeout", () => page.fetch("/delay/5", { timeout: 1000 }), 300);
