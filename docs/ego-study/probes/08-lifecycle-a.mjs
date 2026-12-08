// 08a 작업 공간 상태 바뀜: 만들기, 이름 재사용, 새 쪽, 닫기, finish({keep:["p1"]}) 뒤 상태
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const { step } = H;
const NAME = "mab-study-damselfish lifecycle2"; // 첫 판(lifecycle)은 아래 08c 의 멈춤으로 출력이 사라져 다시 돌림
const task = await step("taskSpace(new name)", async () => { const t = await taskSpace(NAME); await H.note(t.spaceId, NAME); return t; }, 300);
const again = await step("taskSpace(same name) again", async () => { const t = await taskSpace(NAME); return { id: t.spaceId, same: t.spaceId === task.spaceId }; });
await step("taskSpace(id)", async () => (await taskSpace(task.spaceId)).name);
const p1 = task.page("p1");
await step("p1.goto", () => p1.goto("https://books.toscrape.com/"));
const p2 = await step("newPage", async () => { const p = await task.newPage(); return p; }, 200);
await step("p2 label/openedBy", () => ({ label: p2.label, openedBy: p2.openedBy }));
await step("p2.goto", () => p2.goto("https://quotes.toscrape.com/"));
await step("page('p9') handle truthy, use fails", async () => { const h = task.page("p9"); return { truthy: !!h, title: await h.title() }; });
await step("pages", async () => (await task.pages()).map((p) => p.label));
await step("p2.close", () => p2.close());
await step("p2 use after close", () => task.page("p2").title());
const p3 = await step("newPage again (label?)", async () => (await task.newPage()).label);
await step("close p3", () => task.page(p3).close());
await step("listTaskSpaces (mine only)", async () => (await listTaskSpaces()).filter((s) => s.id === task.spaceId));
await step("listTaskSpaces keys", async () => Object.keys((await listTaskSpaces())[0] ?? {}));
const rc = await step("finish keep p1", () => task.finish({ keep: ["p1"] }), 800);
await step("listTaskSpaces after finish", async () => (await listTaskSpaces()).filter((s) => s.id === task.spaceId));
// finish 뒤 같은 호출에서 이 공간을 다시 부르면 프로세스가 멈춤 안내만 남기고 그때까지의 출력이 사라진다(08c 참고). 그래서 여기서는 부르지 않는다.
console.log(JSON.stringify({ spaceId: task.spaceId }));
