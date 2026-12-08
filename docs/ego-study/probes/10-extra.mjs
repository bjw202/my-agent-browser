// 10 덧붙임: iframe subtree, 표 값 칸 빠짐 재확인, 사람 쪽 표시(untracked), 대화 상자 뒤 누르기 시간
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const task = await H.mainSpace();
const page = task.page("p1");
await step("goto iframe", () => page.goto("https://the-internet.herokuapp.com/iframe"));
const s = await page.snapshot();
const ref = s.match(/iframe "[^"]*" \[ref=(\d+)/)?.[1];
const sub = await step("subtree iframe", () => page.snapshot({ scope: "subtree", root: "@" + ref }), 2000);
await step("subtree bad root", () => page.snapshot({ scope: "subtree" }));
await step("goto book", () => page.goto("https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html"));
const full = await page.snapshot({ scope: "full_page" });
const L = full.split("\n"); const i = L.findIndex((l) => /"UPC"/.test(l));
console.log("=== BOOK TABLE (full_page)\n" + L.slice(i - 3, i + 8).join("\n"));
await step("td texts via evaluate", () => page.evaluate(() => [...document.querySelectorAll("table.table tr")].slice(0, 3).map((r) => [r.querySelector("th").textContent, r.querySelector("td").textContent])));
await step("text= on td value", () => page.hover("text=a897fe39b1053632"));
await step("goto nested_frames", () => page.goto("https://the-internet.herokuapp.com/nested_frames"));
await step("click text=BOTTOM in frameset", () => page.click("text=BOTTOM"));
await step("full_page nested", async () => (await page.snapshot({ scope: "full_page" })).slice(0, 400));
