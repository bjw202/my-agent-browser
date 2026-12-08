// 08d 첫 판(lifecycle, keep p1 로 끝난 공간) 정리: claim → adopt({as}) → finish({keep:[]})
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const ID = (await H.ledger()).spaces.find((s) => s.name === "mab-study-damselfish lifecycle").id;
const task = await step("claim", () => claimTaskSpace(ID), 200);
await step("adopt as result", async () => { const t = (await task.tabs())[0]; const p = await task.adopt(t.page, { as: "result" }); return { label: p.label, title: await task.page(p.label).title() }; });
await step("finish keep []", () => task.finish({ keep: [] }), 400);
await step("gone?", async () => (await listTaskSpaces()).filter((s) => s.id === ID).length);
