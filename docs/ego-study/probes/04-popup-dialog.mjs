// 04 새 창 영수증, 대화 상자(alert/confirm/prompt) 영수증·info·수락·거절, 대화 상자가 떠 있을 때 다른 동작
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const task = await H.mainSpace();
const page = task.page("p1");
await step("goto windows", () => page.goto("https://the-internet.herokuapp.com/windows"));
const r1 = await step("click Click Here (receipt)", () => page.click("text=Click Here", { label: "open new window" }), 2000);
await step("pages after popup", async () => (await task.pages()).map((p) => p.label));
await step("tabs after popup", async () => (await task.tabs()).map(({ label, title, url, active, openedBy }) => ({ label, title, url, active, openedBy })));
if (r1?.popups?.[0]) {
  const pp = task.page(r1.popups[0].label);
  await step("popup waitForURL+title", async () => { await pp.waitForLoadState(); return { url: await pp.url(), title: await pp.title(), openedBy: pp.openedBy }; });
  await step("close popup", () => pp.close());
}
// waitForEvent 꼴
const pr = page.waitForEvent("popup", { timeout: 5000 });
await step("click again", () => page.click("text=Click Here"), 2000);
const pp2 = await step("waitForEvent popup", async () => { const p = await pr; await p.waitForLoadState(); return { label: p.label, title: await p.title() }; });
if (pp2) await step("close popup2", () => task.page(pp2.label ?? JSON.parse(pp2).label).close());
await step("waitForEvent popup none", () => page.waitForEvent("popup", { timeout: 1500 }));

await step("goto alerts", () => page.goto("https://the-internet.herokuapp.com/javascript_alerts"));
for (const [btn, act, text] of [["JS Alert", "accept"], ["JS Confirm", "accept"], ["JS Confirm", "dismiss"], ["JS Prompt", "accept", "probe answer"], ["JS Prompt", "dismiss"]]) {
  const r = await step(`click ${btn} receipt`, () => page.click(`text=Click for ${btn}`), 1000);
  await step("info.dialog", async () => (await page.info()).dialog, 500);
  if (btn === "JS Alert") {
    // 대화 상자가 떠 있을 때 다른 동작들
    await step("snapshot while dialog", async () => (await page.snapshot()).slice(0, 300));
    await step("evaluate while dialog", () => page.evaluate(() => document.title));
    await step("click while dialog", () => page.click("text=Click for JS Confirm"));
    await step("title while dialog", () => page.title());
  }
  try {
    await step(act + "Dialog", () => (act === "accept" ? page.acceptDialog(text) : page.dismissDialog()));
  } finally {
    await page.dismissDialog().catch(() => {});
  }
  await step("result text", () => page.evaluate(() => document.querySelector("#result")?.textContent));
}
await step("acceptDialog none open", () => page.acceptDialog());
