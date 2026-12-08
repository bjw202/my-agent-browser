// 시험 도우미(사람 몫): 사람이 앱 창에서 하는 로그인 치기를 시험에서 대신한다.
// 앱이 MAB_TEST_MODE=1 로 떠 있을 때만 통한다(아니면 앱이 비밀번호 칸 채우기를 거절한다). 에이전트용 안내(mab --help, mab skill)에는 없다.
// 비밀번호는 명령줄 인자로 보내지 않고 앱이 탭 디버거로 넣는다. 이 파일은 비밀번호를 출력하지 않는다.
import { send } from '../src/cli/mab.mjs'

export class HelperRefused extends Error {
  name = 'HelperRefused'
}

// 칸 하나 채우기: 성공이면 true, 시험 모드가 아니라서 거절되면 HelperRefused, 그 밖의 실패는 Error
export async function helperFill(tab, selector, text, { sendFn = send } = {}) {
  const res = await sendFn({ op: 'run', tab, args: ['fill', selector, text], helper: true })
  if (res.ok) return true
  if (res.code === 'secret_input') throw new HelperRefused('앱이 시험 모드가 아닙니다')
  throw new Error(String(res.error ?? '시험 도우미 실패').split('\n')[0])
}

// 로그인 치기: 아이디 칸·비밀번호 칸을 채우고 단추를 누른다(submit 이 false 면 누르지 않는다).
export async function login(tab, { username, password }, { submit = true, userSel = 'input[name=username]', passSel = 'input[type=password]', buttonSel = 'button[type=submit]', sendFn = send } = {}) {
  await helperFill(tab, userSel, username, { sendFn })
  await helperFill(tab, passSel, password, { sendFn })
  if (submit) {
    const res = await sendFn({ op: 'run', tab, args: ['click', buttonSel] })
    if (!res.ok) throw new Error(String(res.error ?? '로그인 단추 실패').split('\n')[0])
  }
  return true
}
