// 99 마지막: 이 연구가 만든 작업 공간(장부에 적힌 것)만 닫고 남은 것이 없는지 본다
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const mine = (await H.ledger()).spaces.map((s) => s.id);
for (const s of (await listTaskSpaces()).filter((x) => mine.includes(x.id))) {
  const t = s.ownership === "agent" ? await taskSpace(s.id) : await claimTaskSpace(s.id);
  console.log(s.id, JSON.stringify(await t.finish({ keep: [] })));
}
console.log("남은 이 연구 공간:", (await listTaskSpaces()).filter((x) => mine.includes(x.id)).map((x) => x.id));
