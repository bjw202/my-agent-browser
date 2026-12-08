// 08b 다른 호출에서: claim → 라벨 없는 탭 → adopt → release 시도 → finish({keep:[]}) → 사라졌는지
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const l = await H.ledger();
const ID = l.spaces.find((s) => s.name === "mab-study-damselfish lifecycle2").id;
const task = await step("claimTaskSpace", async () => claimTaskSpace(ID), 300);
await step("ownership/userPage", () => ({ ownership: task.ownership, userPage: !!task.userPage() }));
await step("pages after claim", async () => (await task.pages()).map((p) => p.label));
const tabs = await step("tabs after claim", async () => (await task.tabs()).map(({ label, title, url, active, openedBy }) => ({ label, title, url, active, openedBy })));
const pg = await step("adopt first tab", async () => { const t = (await task.tabs())[0]; const p = await task.adopt(t.page); return { label: p.label, openedBy: p.openedBy, title: await p.title() }; });
await step("adopt with as", async () => { const p = await task.newPage(); const t = (await task.tabs()).find((x) => x.label === p.label); return "made " + p.label; });
await step("release agent page (expect refusal?)", async () => task.release((await task.pages()).at(-1).label));
await step("waitForControl short", () => task.waitForControl({ timeout: 500, interval: 100 }));
const r = await step("finish keep []", () => task.finish({ keep: [] }), 800);
await step("listTaskSpaces after close", async () => (await listTaskSpaces()).filter((s) => s.id === ID));
await step("taskSpace(id) after close", async () => (await taskSpace(ID)).name);
await step("finish keep missing", async () => { const t = await taskSpace("mab-study-damselfish tmp"); await H.note(t.spaceId, "mab-study-damselfish tmp"); try { return await t.finish({}); } finally { await t.finish({ keep: [] }).catch(() => {}); } });
await step("tmp closed?", async () => (await listTaskSpaces()).filter((s) => s.name === "mab-study-damselfish tmp").length);
