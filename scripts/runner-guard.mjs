// 떠 있는 앱에 붙는 실행기(run-tasks·long-run·mix-test)가 첫 소켓 연결 전에 부르는 확인 하나(M7-15 must 2).
// 임시 앱 자리(기본 앱 자리 아님)이고 엔진 소켓 폴더(MAB_ENGINE_SOCKET_DIR)를 따로 정했을 때만 붙는다. 아니면 주인의 진짜 앱·엔진에 붙을 수 있으니 요청 없이 멈춘다.
// MAB_TEST_AS_OWNER_HOME=1 은 "기본 자리로 뜬 앱" 흉내라 기본 자리로 본다(한쪽으로만 엄해지는 표지).
import { isDefaultAppHome } from '../src/main/paths.mjs'

export function runnerGuardReason(env = process.env) {
  if (env.MAB_TEST_AS_OWNER_HOME === '1' || isDefaultAppHome(env)) return '앱 자리(MAB_HOME)가 임시 자리가 아니라 주인의 기본 앱 자리로 보입니다. 임시 MAB_HOME 으로 띄운 시험 앱에만 붙습니다'
  if (!env.MAB_ENGINE_SOCKET_DIR?.trim()) return '엔진 소켓 폴더(MAB_ENGINE_SOCKET_DIR)가 따로 정해지지 않았습니다. 주인 몫 엔진 폴더에 닿지 않도록 짧은 /tmp 아래 폴더를 정하세요'
  return null
}
// 확인에 걸리면 한 줄 까닭을 내고 종료 코드 4 로 멈춘다(요청 0).
export function requireTempApp(env = process.env) {
  const why = runnerGuardReason(env)
  if (!why) return
  console.error(`멈춤: ${why}`)
  process.exit(4)
}
