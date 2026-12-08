// 08c finish({keep}) 로 끝낸 공간을 taskSpace(id)·takeOverTaskSpace(id) 로 다시 부르면? (출력이 남는지, 종료 코드)
const H = await import((await import("node:os")).homedir() + "/orca/workspaces/my-agent-browser/damselfish/docs/ego-study/probes/_h.mjs"); // 스크립트는 셸 위치를 모르므로 집 폴더 기준 절대 경로
const l = await H.ledger();
const ID = l.spaces.find((s) => s.name === "mab-study-damselfish lifecycle").id;
console.log("before call: this line is printed first");
const which = "WHICH"; // taskSpace | takeOver
try {
  const t = which === "taskSpace" ? await taskSpace(ID) : await takeOverTaskSpace(ID);
  console.log("got", t.ownership);
} catch (e) {
  console.log(JSON.stringify(H.errShape(e)));
}
console.log("after call");
