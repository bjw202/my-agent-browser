// 고아 시험의 정리 대상 고르기(M12-8 must 10). "시험 전에 없던 Electron 은 모두 내 것" 으로 보지 않는다:
// 이 시험이 띄운 감독의 자손(또는 감독이 이미 끝난 경우 이 시험의 임시 앱 자리를 가진 것)만 고른다.
//   supervisor    감독 pid(없으면 null)   kids   감독의 자손으로 이미 본 pid
//   apps          지금 본 Electron 본체 pid   before   시험 전에 있던 Electron pid 집합
//   descendantsOf (pid) => number[]   그 pid 의 자손(대역 가능)
//   ownedBy       (선택) (pid) => boolean   감독이 이미 끝났을 때 쓰는 보조 기준: 그 앱 환경에 이 실행의 표지 MAB_S14_RUN=<runId> 가 정확히 있는가(processHasRunMarker)
export function orphanTargets({ supervisor = null, kids = [], apps = [], before = new Set(), descendantsOf = () => [], ownedBy = null }) {
  const mine = new Set(kids)
  if (supervisor) for (const d of descendantsOf(supervisor)) mine.add(d)
  const out = new Set(kids)
  for (const a of apps) {
    if (before.has(a)) continue
    if (mine.has(a) || (ownedBy && ownedBy(a))) out.add(a)
  }
  return [...out]
}

// 그 프로세스의 명령 줄·환경 글(맥·유닉스 ps eww). 못 읽으면 null
import { execFileSync } from 'node:child_process'
import { hasRunMarker } from '../../scripts/s14-run.mjs'
export { hasRunMarker }
const psText = (pid) => {
  try { return execFileSync('ps', ['eww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null }
}
// 그 프로세스가 이 실행의 표지(MAB_S14_RUN=<runId> 낱말 그대로)를 가졌는가. 접두사·부분 일치는 아니다. 못 읽으면 아니라고 본다.
export const processHasRunMarker = (pid, runId) => hasRunMarker(psText(pid), runId)
// 옛 글 포함 검사(접두사만 맞아도 참). 소유 판정에는 쓰지 않는다: 대조 시험용으로만 남아 있다.
export const processMentions = (pid, needle) => (psText(pid) ?? '').includes(needle)
