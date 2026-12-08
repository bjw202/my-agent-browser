// 관찰 시험 공용 도구. ego-browser nodejs 안에서 import 해 쓴다(전역 taskSpace 등은 ego 가 준다).
// 출력은 JSON 한 줄씩: 걸음 이름, 걸린 ms, 성공 여부, 결과(줄임) 또는 오류 모양(code, 필드 이름, 문구 앞부분).
import fs from "node:fs/promises";

export const WORK = (await import("node:os")).tmpdir() + "/mab-ego-study"; // 관찰 때는 세션 임시 폴더를 썼다
export const LEDGER = WORK + "/ledger.json"; // 이 연구가 만든 작업 공간 id 만 적는다
export const MAIN_NAME = "mab-study-damselfish main";

export function short(v, n = 600) {
  let s;
  try { s = typeof v === "string" ? v : JSON.stringify(v); } catch { s = String(v); }
  if (s === undefined) return undefined;
  return s.length > n ? s.slice(0, n) + `…(+${s.length - n})` : s;
}

export function errShape(e) {
  const o = { code: e?.code, name: e?.name, keys: e && typeof e === "object" ? Object.keys(e) : [] };
  for (const k of o.keys) if (k !== "stack" && k !== "message") o[k] = short(e[k], 200);
  o.msg = short(String(e?.message ?? e), 500);
  return o;
}

export async function step(name, fn, n) {
  const s = Date.now();
  try {
    const r = await fn();
    console.log(JSON.stringify({ step: name, ms: Date.now() - s, ok: true, r: short(r, n) }));
    return r;
  } catch (e) {
    console.log(JSON.stringify({ step: name, ms: Date.now() - s, ok: false, err: errShape(e) }));
    return undefined;
  }
}

export async function ledger() {
  try { return JSON.parse(await fs.readFile(LEDGER, "utf8")); } catch { return { spaces: [] }; }
}
export async function note(id, name) {
  const l = await ledger();
  if (!l.spaces.find((s) => s.id === id)) l.spaces.push({ id, name, at: new Date().toISOString() });
  await fs.mkdir(WORK, { recursive: true });
  await fs.writeFile(LEDGER, JSON.stringify(l, null, 2));
}

// 이 연구의 본 작업 공간(쪽 시험용). 처음이면 만들고 장부에 적는다.
export async function mainSpace() {
  const l = await ledger();
  const known = l.spaces.find((s) => s.name === MAIN_NAME);
  const task = known ? await taskSpace(known.id) : await taskSpace(MAIN_NAME);
  await note(task.spaceId, MAIN_NAME);
  return task;
}
