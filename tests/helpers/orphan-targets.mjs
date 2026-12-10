// 시험이 띄운 것만 닫는 도우미(M12-audit3b #3): 남의 프로세스는 찾지 않는다. ps 로 훑기·글자나 표지로 고르기·pid 로 신호 보내기 없음.
// 이 시험이 scripts/s14-run.mjs 의 spawnGroup 으로 띄운 손잡이(ChildProcess)를 받아 그 묶음(프로세스 그룹)만 closeGroup 으로 닫는다. 숫자 pid 는 받아도 아무것도 닫지 않는다.
import { closeGroup } from '../../scripts/s14-run.mjs'

// children: spawnGroup 손잡이 배열. 모두 닫혀 묶음이 비었음을 확인하면 true, 하나라도 손잡이가 아니거나 비었음을 확인하지 못하면 false.
export async function closeOwned(children, opts = {}) {
  const list = Array.isArray(children) ? children : [children]
  const results = await Promise.all(list.map((c) => closeGroup(c, opts)))
  return results.length > 0 && results.every((r) => r === true)
}
