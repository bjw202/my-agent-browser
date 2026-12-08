// 01 작업 공간 만들기 + 스냅숏 모양 (quotes.toscrape.com, books.toscrape.com)
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const task = await step("mainSpace", () => H.mainSpace().then((t) => t));
console.log(JSON.stringify({ spaceId: task.spaceId, name: task.name, ownership: task.ownership }));
await step("pages", async () => (await task.pages()).map((p) => ({ label: p.label, openedBy: p.openedBy })));
await step("tabs", async () => (await task.tabs()).map(({ label, title, url, active, openedBy }) => ({ label, title, url, active, openedBy })));
const page = task.page("p1");
await step("goto quotes", () => page.goto("https://quotes.toscrape.com/"));
const snap = await step("snapshot viewport", () => page.snapshot(), 50);
console.log("=== VIEWPORT SNAPSHOT bytes=" + Buffer.byteLength(snap ?? "") + " lines=" + (snap ?? "").split("\n").length);
console.log(snap);
const full = await step("snapshot full_page", () => page.snapshot({ scope: "full_page" }), 50);
console.log("=== FULL bytes=" + Buffer.byteLength(full ?? "") + " lines=" + (full ?? "").split("\n").length);
console.log((full ?? "").split("\n").slice(-8).join("\n"));
const marks = await step("snapshot marks+stable", () => page.snapshot({ includeActionMarks: true, includeStableLocator: true }), 50);
console.log("=== MARKS bytes=" + Buffer.byteLength(marks ?? ""));
console.log((marks ?? "").split("\n").slice(0, 25).join("\n"));
await step("info", () => page.info());
await step("title/url", async () => ({ title: await page.title(), url: await page.url() }));
// 표 모양: 책 상세 쪽
await step("goto book", () => page.goto("https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html"));
const bs = await step("snapshot book full", () => page.snapshot({ scope: "full_page" }), 50);
console.log("=== BOOK FULL bytes=" + Buffer.byteLength(bs ?? ""));
const lines = (bs ?? "").split("\n"); const i = lines.findIndex((l) => /table/.test(l));
console.log(lines.slice(Math.max(0, i - 2), i + 22).join("\n"));
