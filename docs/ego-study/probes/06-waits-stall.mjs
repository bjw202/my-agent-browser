// 06 기다리기 계열과 쪽 이동이 멈췄을 때 (httpbin /delay, the-internet dynamic_loading)
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const task = await H.mainSpace();
const page = task.page("p1");
await step("goto httpbin", () => page.goto("https://httpbin.org/"));
await step("goto /delay/10 timeout 2000", () => page.goto("https://httpbin.org/delay/10", { timeout: 2000 }), 1500);
await step("url after stopped goto", () => page.url());
await step("goto commit only", () => page.goto("https://httpbin.org/html", { waitUntil: "commit" }));
await step("goto networkidle", () => page.goto("https://httpbin.org/html", { waitUntil: "networkidle" }));
await step("reload domcontentloaded", () => page.reload({ waitUntil: "domcontentloaded" }));
// 링크 누르기 뒤 아직 안 끝난 이동 위에서 다른 호출
await step("start slow nav via evaluate", () => page.evaluate(() => { location.href = "/delay/10"; return "set"; }));
await step("title during pending nav", () => page.title(), 1500);
await step("url after", () => page.url());
await step("evaluate during pending nav", async () => { await page.evaluate(() => { location.href = "/delay/10"; return 1; }); return page.evaluate(() => document.title); }, 1500);
await step("url after 2", () => page.url());
// 끝나지 않는 evaluate (페이지는 멀쩡, 약속만 안 풀림)
await step("evaluate never-resolving promise", () => page.evaluate(() => new Promise(() => {})), 1500);
await step("responsive after", () => page.evaluate(() => 1 + 1));
// 기다리기
await step("goto dynamic_loading/2", () => page.goto("https://the-internet.herokuapp.com/dynamic_loading/2"));
await step("click Start", () => page.click("#start button"));
await step("waitForSelector #finish visible", () => page.waitForSelector("#finish", { state: "visible", timeout: 10000 }));
await step("text", () => page.evaluate(() => document.querySelector("#finish").innerText));
await step("waitForSelector missing timeout", () => page.waitForSelector("#never", { timeout: 1000 }), 800);
await step("waitForSelector hidden", () => page.waitForSelector("#loading", { state: "hidden", timeout: 1000 }));
await step("waitForSelector detached", () => page.waitForSelector("#never", { state: "detached", timeout: 1000 }));
await step("waitForURL glob ok", () => page.waitForURL("**/dynamic_loading/2", { timeout: 1000 }));
await step("waitForURL regexp miss", () => page.waitForURL(/nowhere/, { timeout: 1000 }), 800);
await step("waitForURL predicate", () => page.waitForURL((u) => u.pathname.endsWith("/2"), { timeout: 1000 }));
await step("waitForFunction value", () => page.waitForFunction(() => document.title, undefined, { timeout: 1000 }));
await step("waitForFunction timeout", () => page.waitForFunction(() => false, undefined, { timeout: 800, polling: 200 }), 800);
await step("waitForLoadState networkidle idleMs", () => page.waitForLoadState("networkidle", { idleMs: 300, timeout: 5000 }));
await step("waitForTimeout 300", () => page.waitForTimeout(300));
await step("events()", async () => { const e = await page.events(); return { n: e?.length, methods: [...new Set((e ?? []).map((x) => x.method))].slice(0, 15) }; });
await step("page.cdp Runtime.evaluate", () => page.cdp("Runtime.evaluate", { expression: "1+2", returnByValue: true }), 300);
await step("task.cdp Browser.getVersion", async () => { const v = await task.cdp("Browser.getVersion"); return { product: v.product, protocolVersion: v.protocolVersion }; });
await step("task.cdp Page domain (rejected?)", () => task.cdp("Page.navigate", { url: "https://httpbin.org/" }), 300);
await step("page.cdp with sessionId param", () => page.cdp("Runtime.evaluate", { expression: "1", sessionId: "x" }), 300);
