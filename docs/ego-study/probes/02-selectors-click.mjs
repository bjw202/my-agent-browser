// 02 요소 찾는 문법, 여러 개 걸릴 때, 없는 것, 누르기 전 자동 스크롤, 동작 영수증 (quotes.toscrape.com)
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const task = await H.mainSpace();
const page = task.page("p1");
await step("goto", () => page.goto("https://quotes.toscrape.com/"));
const sy = async () => (await page.info()).sy;
// 찾기만 해 보는 동작: hover 는 쪽을 바꾸지 않는다
for (const sel of [
  'text=Next',                       // 비슷한 글(대소문자 무시, 부분)
  'text="Next →"',                   // 정확한 글
  'text=next',
  'loc=role:link[name="Next →"]',
  'loc=role:link[name*="Next"]',
  'loc=href:/page/2/',
  'xpath=//li[@class="next"]/a',
  'li.next a',
  'css=li.next a',
  'a:has-text("Next")',
  '.quote',                          // 여러 개
  '.quote >> nth=2',
  'text=Einstein',                   // 여러 개
  'text=Einstein >> nth=0',
  '.does-not-exist',                 // 없음
  'loc=role:button[name="Nope"]',
]) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await step("hover " + sel, async () => { const r = await page.hover(sel, { label: "probe selector" }); return { r, sy: await sy() }; });
}
// ref 두 꼴
const snap = await page.snapshot();
const m = snap.match(/anchor \[ref=(\d+), loc=href:\/login/);
await step("hover @ref", () => page.hover("@" + m[1]));
await step("hover ref=", () => page.hover("ref=" + m[1]));
// 낡은 ref (쪽이 바뀐 뒤)
await step("goto page2", () => page.goto("https://quotes.toscrape.com/page/2/"));
await step("hover stale @ref", () => page.hover("@" + m[1]));
await step("hover big @ref", () => page.hover("@9999"));
// 자동 스크롤 + 영수증: 맨 아래 Next 를 맨 위에서 누름
await step("goto page1", () => page.goto("https://quotes.toscrape.com/"));
await step("sy before", sy);
const r = await step("click Next (bottom)", () => page.click("li.next a", { label: "next page" }), 2000);
await step("after", async () => ({ url: await page.url(), sy: await sy() }));
// 없는 것 누르기의 시간
await step("click missing", () => page.click("#nope"));
await step("click missing timeout 500", () => page.click("#nope", { timeout: 500 }));
// fill 영수증, 비밀번호 칸 채우기와 스냅숏 표시 (제출 안 함)
await step("goto login", () => page.goto("https://quotes.toscrape.com/login"));
await step("fill user", () => page.fill("#username", "demo-user"), 2000);
await step("fill pass", () => page.fill("#password", "demo-pass-123"), 2000);
const ls = await page.snapshot();
console.log("=== LOGIN SNAPSHOT\n" + ls);
await step("fill on non-input", () => page.fill("h1", "x"));
await step("label on fill", () => page.fill("#username", "x", { label: "nope" }));
