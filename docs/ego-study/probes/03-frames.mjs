// 03 프레임: 스냅숏에 프레임 안 글이 나오는지, subtree, 프레임 안 누르기·채우기 (the-internet)
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const task = await H.mainSpace();
const page = task.page("p1");
await step("goto nested_frames", () => page.goto("https://the-internet.herokuapp.com/nested_frames"));
const s = await step("snapshot", () => page.snapshot(), 80);
console.log("=== NESTED bytes=" + Buffer.byteLength(s ?? "") + "\n" + s);
const ref = (s ?? "").match(/iframe \[ref=(\d+)/)?.[1] ?? (s ?? "").match(/\[ref=(\d+)[^\]]*\][^\n]*\n\s+text "MIDDLE"/)?.[1];
const fr = [...(s ?? "").matchAll(/(\w+) \[ref=(\d+)[^\]]*\]/g)].filter((m) => /frame/i.test(m[1])).map((m) => m[2]);
console.log("frame refs", fr);
if (fr[0]) await step("subtree first frame", () => page.snapshot({ scope: "subtree", root: "@" + fr[0] }), 1500);
await step("hover text=MIDDLE (in frame)", () => page.hover("text=MIDDLE"));
await step("evaluate top doc frames", () => page.evaluate(() => [...document.querySelectorAll("frame")].map((f) => f.name)));
await step("goto iframe", () => page.goto("https://the-internet.herokuapp.com/iframe"));
const s2 = await step("snapshot iframe page", () => page.snapshot(), 80);
console.log("=== IFRAME\n" + s2);
await step("fill in iframe body", () => page.fill("#tinymce", "hello from probe"), 1000);
await step("click p in iframe", () => page.click("#tinymce p"), 1000);
await step("read via evaluate", () => page.evaluate(() => document.querySelector("iframe")?.contentDocument?.body?.innerText));
