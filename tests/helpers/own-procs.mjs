// 시험 마무리 도우미(M12-audit4b): 이 시험이 띄운 자식을 자기 손잡이로만 닫는다.
// 이미 끝난(거둬진) 손잡이에는 숫자 pid·그룹 번호를 포함해 어떤 신호도 보내지 않는다 — 번호가 다시 쓰이면 남의 것에 갈 수 있다.
// 숫자 pid 를 받아 신호를 보내는 길은 없다. 남의 프로세스를 찾지도 않는다(ps·pgrep 없음).
export function cleanupOwn(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  try { child.kill('SIGKILL') } catch {}
}
