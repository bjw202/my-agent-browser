// mab js (D-05 B): 에이전트가 짠 Node 스크립트를 이 명령줄 프로세스에서 돌린다. 앱 안에서는 남의 코드를 돌리지 않는다.
// 스크립트의 걸음 하나하나는 mab 한 줄 명령과 같은 소켓 요청이라, 탭 거절·막힌 명령·토큰 가림·대화 상자 거절을 그대로 받는다.
// 운영체제를 모르는 층이다: 소켓 요청(send)과 path 만 쓴다.
import fs from 'node:fs'
import path from 'node:path'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'

export class MabError extends Error {
  constructor(res) {
    super(`${res.tab ? `[${res.tab}] ` : ''}${String(res.error ?? '알 수 없는 오류').split('\n')[0]}`)
    this.code = res.code ?? null
    this.tab = res.tab ?? null
    if (res.receipt) this.receipt = res.receipt
    // 멈춘 이동 답(nav_timeout)의 꼬리표: 앱 응답 관문을 이미 지난 값만 싣는다(주소의 표 값은 가려진 채, 새 출구를 만들지 않는다)
    if (typeof res.committed === 'boolean') this.committed = res.committed
    if (typeof res.stopped === 'boolean') this.stopped = res.stopped
    if (typeof res.url === 'string') this.url = res.url
    if (typeof res.reason === 'string') this.reason = res.reason
    if (res.late === true) this.late = true
    if (res.dialog && typeof res.dialog.type === 'string') this.dialog = res.dialog.type
  }
}

const stateOf = (e) => Object.fromEntries(['url', 'committed', 'stopped', 'dialog', 'reason', 'late'].filter((k) => e?.[k] !== undefined).map((k) => [k, e[k]]))
const abs = (p) => path.resolve(String(p))
const src = (fnOrCode, arg) => (typeof fnOrCode === 'function' ? `(${fnOrCode})(${arg === undefined ? '' : JSON.stringify(arg)})` : String(fnOrCode))

export function makeApi({ send, session = null }) {
  const call = async (req) => {
    const res = await send(session ? { session, ...req } : req)
    if (res.down) throw new MabError({ code: 'app_down', error: '앱이 꺼져 있습니다. my-agent-browser 폴더에서 npm start 로 띄우세요' })
    if (!res.ok) throw new MabError(res)
    return res.data
  }

  class Page {
    constructor(id) {
      if (typeof id !== 'string' || !id.trim()) throw new MabError({ code: 'need_tab', error: '어느 탭인지 적으세요: tab("t3") (열린 탭 보기: tabs())' })
      this.id = id
      this.receipt = null
    }
    // 엔진 명령 그대로(고급). 답의 receipt 는 page.receipt 에도 남는다.
    async run(...args) {
      const data = await call({ op: 'run', tab: this.id, args: args.map(String), cwd: process.cwd() })
      this.receipt = data?.receipt ?? null
      return data
    }
    // text=보이는 글 은 엔진의 find text <글> <동작> 으로 보낸다(엔진 선택자는 CSS·@ref·xpath)
    act(action, sel, ...extra) {
      const m = /^text=(.+)$/s.exec(String(sel))
      return m ? this.run('find', 'text', m[1].replace(/^"(.*)"$/s, '$1'), action, ...extra) : this.run(action, sel, ...extra)
    }
    goto(url) { return this.run('open', url) }
    // 사람 차례(로그인 필요)면 사람이 "다 했음"을 누를 때까지 기다린다 → { waited, before, now }. 사람 차례가 아니면 { waited: false }.
    waitHuman({ timeoutMs } = {}) { return call({ op: 'wait-human', tab: this.id, ...(timeoutMs ? { timeoutMs } : {}) }) }
    // 사람에게 넘기기·되찾기(M7-5): handoff 뒤 waitHuman() 으로 기다리고, takeover() 는 스스로 넘긴 탭만 되찾는다
    handoff(note) { return call({ op: 'handoff', tab: this.id, ...(note !== undefined ? { note } : {}) }) }
    takeover() { return call({ op: 'takeover', tab: this.id }) }
    reload() { return this.run('reload') }
    back() { return this.run('back') }
    click(sel) { return this.act('click', sel) }
    dblclick(sel) { return this.act('dblclick', sel) }
    hover(sel) { return this.act('hover', sel) }
    focus(sel) { return this.act('focus', sel) }
    check(sel) { return this.act('check', sel) }
    uncheck(sel) { return this.act('uncheck', sel) }
    fill(sel, text) { return this.act('fill', sel, text) }
    type(sel, text) { return this.act('type', sel, text) }
    press(key) { return this.run('press', key) }
    select(sel, ...values) { return this.run('select', sel, ...values.flat()) }
    upload(sel, files) { return this.run('upload', sel, ...[files].flat().map(abs)) }
    download(sel, savePath, { timeout } = {}) { return this.run('download', sel, abs(savePath), ...(timeout ? ['--timeout', timeout] : [])) }
    async title() { return (await this.run('get', 'title')).title }
    async url() { return (await this.run('get', 'url')).url }
    async text(sel = 'body') { return (await this.run('get', 'text', sel)).text }
    async html(sel) { return (await this.run('get', 'html', sel)).html }
    async value(sel) { return (await this.run('get', 'value', sel)).value }
    async attr(sel, name) { return (await this.run('get', 'attr', sel, name)).value }
    async count(sel) { return (await this.run('get', 'count', sel)).count }
    // 페이지 안에서 돌린다. 함수를 주면 그 함수 글자와 arg 하나(JSON)를 보낸다. 바깥 변수는 못 읽는다.
    async eval(fnOrCode, arg) { return (await this.run('eval', src(fnOrCode, arg))).result }
    // 구조 스냅샷 글만 돌려준다(refs 표는 빼서 짧게). { interactive, compact, selector, depth }
    async snapshot({ interactive = false, compact = false, selector, depth } = {}) {
      const a = ['snapshot']
      if (interactive) a.push('-i')
      if (compact) a.push('-c')
      if (selector) a.push('-s', selector)
      if (depth) a.push('-d', depth)
      const d = await this.run(...a)
      return d?.snapshot ?? d
    }
    async screenshot(p) { const d = await this.run('screenshot', abs(p)); return d?.path ?? abs(p) }
    waitFor(sel, { state, timeout } = {}) {
      const t = timeout ? ['--timeout', String(timeout)] : []
      // 엔진의 --state 는 상태 파일을 읽는 옵션이라 mab 가 막는다(M3-5 리뷰). 사라지기를 기다릴 때는 함수 기다리기로 한다.
      if (state === 'hidden' || state === 'detached') return this.run('wait', '--fn', `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !e${state === 'hidden' ? ' || !e.getClientRects().length' : ''} })()`, ...t)
      return this.run('wait', sel, ...t)
    }
    waitForURL(pattern, { timeout } = {}) { return this.run('wait', '--url', pattern, ...(timeout ? ['--timeout', timeout] : [])) }
    waitForText(text, { timeout } = {}) { return this.run('wait', '--text', text, ...(timeout ? ['--timeout', timeout] : [])) }
    waitForLoad(state = 'load', { timeout } = {}) { return this.run('wait', '--load', state, ...(timeout ? ['--timeout', timeout] : [])) }
    waitForFunction(fnOrCode, arg, { timeout } = {}) { return this.run('wait', '--fn', src(fnOrCode, arg), ...(timeout ? ['--timeout', timeout] : [])) }
    // 대화 상자(alert·confirm·prompt). 떠 있으면 다른 명령은 곧바로 거절된다.
    acceptDialog(text) { return this.run('dialog', 'accept', ...(text === undefined ? [] : [text])) }
    dismissDialog() { return this.run('dialog', 'dismiss') }
    async dialog() { const d = await this.run('dialog', 'status'); return d?.hasDialog ? d : null }
    // 프레임 안: 같은 출처 프레임의 문서에서 돌린다. 프레임 선택자를 배열로 주면 안쪽 프레임으로 들어간다.
    frame(selectors) { return new Frame(this, [selectors].flat()) }
    // 페이지의 쿠키로 요청(window.fetch). saveAs 를 주면 몸을 파일로 저장하고 body 는 비운다.
    async fetch(url, { method = 'GET', headers, body, saveAs, timeout = 30_000 } = {}) {
      const r = await this.eval(
        async ({ url, method, headers, body, bin, timeout }) => {
          const ac = new AbortController()
          const t = setTimeout(() => ac.abort(), timeout)
          try {
            const res = await fetch(url, { method, headers, body, signal: ac.signal, credentials: 'include' })
            let out
            if (bin) {
              const b = new Uint8Array(await res.arrayBuffer())
              let s = ''
              for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
              out = btoa(s)
            } else out = await res.text()
            return { ok: res.ok, status: res.status, statusText: res.statusText, url: res.url, headers: Object.fromEntries(res.headers), body: out }
          } finally {
            clearTimeout(t)
          }
        },
        { url, method, headers, body, bin: !!saveAs, timeout }
      )
      if (saveAs && r) {
        fs.mkdirSync(path.dirname(abs(saveAs)), { recursive: true })
        fs.writeFileSync(abs(saveAs), Buffer.from(r.body, 'base64'))
        return { ...r, body: '', path: abs(saveAs) }
      }
      return r
    }
    close() { return call({ op: 'tab-close', tab: this.id }) }
  }

  // 프레임 안 조작: 프레임 문서를 찾아 그 안에서 읽고 누르고 채운다(같은 출처 프레임만, 사내 시스템의 frameset 화면 대비).
  class Frame {
    constructor(page, chain) {
      this.page = page
      this.chain = chain
    }
    // 함수는 (document, arg) 를 받는다. 글자 식이면 그 안의 document 가 프레임 문서다.
    async eval(fnOrCode, arg) {
      const body = typeof fnOrCode === 'function' ? `(${fnOrCode})(document${arg === undefined ? '' : `, ${JSON.stringify(arg)}`})` : `(${fnOrCode})`
      const find = `(() => { let doc = document; for (const sel of ${JSON.stringify(this.chain)}) {
        const el = doc.querySelector(sel); if (!el) throw new Error('프레임을 찾지 못했습니다: ' + sel);
        if (!el.contentDocument) throw new Error('다른 출처 프레임이라 들어갈 수 없습니다: ' + sel); doc = el.contentDocument }
        return doc })()`
      return this.page.eval(`((document) => ${body})(${find})`)
    }
    text(sel = 'body') { return this.eval((d, s) => d.querySelector(s)?.innerText.trim() ?? null, sel) }
    click(sel) { return this.eval((d, s) => { const e = d.querySelector(s); if (!e) throw new Error(`없음: ${s}`); e.click(); return true }, sel) }
    fill(sel, value) {
      return this.eval((d, [s, v]) => {
        const e = d.querySelector(s)
        if (!e) throw new Error(`없음: ${s}`)
        if (String(e.type).toLowerCase() === 'password') throw new Error('비밀번호는 사람이 직접 넣습니다. 사람에게 앱 창에서 직접 로그인해 달라고 말하세요')
        if (e.isContentEditable) e.innerText = v
        else {
          e.value = v
          e.dispatchEvent(new Event('input', { bubbles: true }))
          e.dispatchEvent(new Event('change', { bubbles: true }))
        }
        return true
      }, [sel, value])
    }
    frame(sel) { return new Frame(this.page, [...this.chain, sel]) }
  }

  // 작업 공간 손잡이: 첫 탭(tab), 더 열기(newTab), 끝내기(finish({ keep: ['t5'] }))
  const spaceHandle = (id, name, first) => ({
    id,
    name,
    tab: first ? new Page(first) : null,
    async newTab(url = 'about:blank') { return new Page((await call({ op: 'tab-create', url, space: id })).id) },
    async tabs() { return (await call({ op: 'tab-list' })).tabs.filter((t) => t.space === id) },
    adopt(tabId) { return call({ op: 'tab-adopt', tab: tabId, space: id }) },
    finish({ keep = [] } = {}) { return call({ op: 'space-finish', space: id, keep: [keep].flat().map((k) => (k instanceof Page ? k.id : k)) }) },
  })

  return {
    tab: (id) => new Page(id),
    async newTab(url = 'about:blank', { space } = {}) { return new Page((await call({ op: 'tab-create', url, ...(space ? { space } : {}) })).id) },
    async newSpace(name, { url } = {}) { const r = await call({ op: 'space-create', name, url }); return spaceHandle(r.space, r.name, r.tab) },
    async space(id) {
      const sp = (await call({ op: 'space-list' })).spaces.find((s) => s.id === id)
      if (!sp) throw new MabError({ code: 'usage', error: `작업 공간 ${id} 가 없습니다 (끝났거나 앱이 다시 떴음). newSpace("이름") 로 새로 여세요` })
      return spaceHandle(sp.id, sp.name, sp.tabs[0] ?? null)
    },
    async spaces() { return (await call({ op: 'space-list' })).spaces },
    release(tabId) { return call({ op: 'tab-release', tab: tabId }) },
    async tabs() { return (await call({ op: 'tab-list' })).tabs },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms).unref()), // 한도로 멈춘 스크립트가 sleep 때문에 프로세스를 붙잡지 않게
    MabError,
  }
}

// 스크립트 글을 async 함수 몸으로 돌린다. 꼭대기 await 가 되고, import 는 await import("node:fs") 꼴로 쓴다.
// timeoutMs 를 주면 스크립트를 별도 스레드(worker)에서 돌려, 동기 반복이 이벤트 루프를 잡고 있어도 한도 뒤 끊는다(G40, M4-4 리뷰 must 6).
// 스레드 안의 걸음(send)은 모두 이 스레드로 건너와 같은 소켓 요청이 된다. 이미 연 탭은 그대로 남는다.
async function evalCode(code, { send, session }) {
  const api = makeApi({ send, session })
  const names = Object.keys(api)
  const AsyncFunction = (async () => {}).constructor
  const fn = new AsyncFunction(...names, code)
  return fn(...names.map((n) => api[n]))
}
const show = (value) => (value === undefined ? null : (typeof value === 'string' ? value : JSON.stringify(value)) + '\n')

if (!isMainThread && workerData?.mabScript) {
  const pending = new Map()
  let seq = 0
  parentPort.on('message', (m) => {
    if (m.type === 'res') {
      pending.get(m.id)?.(m.res)
      pending.delete(m.id)
    }
  })
  const send = (req) => new Promise((resolve) => (pending.set(++seq, resolve), parentPort.postMessage({ type: 'send', id: seq, req })))
  try {
    const value = await evalCode(workerData.code, { send, session: workerData.session })
    parentPort.postMessage({ type: 'done', text: show(value) })
  } catch (e) {
    parentPort.postMessage({ type: 'fail', message: String(e?.message ?? e), code: e?.code ?? null, receipt: e?.receipt ?? null, state: stateOf(e) })
  }
}

export async function runScript(code, { send, session, out = process.stdout, timeoutMs }) {
  if (!timeoutMs) {
    const text = show(await evalCode(code, { send, session }))
    if (text !== null) out.write(text)
    return
  }
  let stopped = false
  const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { mabScript: true, code, session } })
  let timer
  try {
    const text = await new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        stopped = true
        const e = new Error(`${timeoutMs}ms 한도를 넘겨 스크립트를 멈췄습니다 (이미 연 탭은 그대로 있습니다: mab tab list)`)
        e.code = 'script_timeout'
        reject(e)
      }, timeoutMs)
      worker.on('message', async (m) => {
        if (stopped) return
        if (m.type === 'send') {
          const res = await send(m.req)
          if (!stopped) worker.postMessage({ type: 'res', id: m.id, res })
        } else if (m.type === 'done') resolve(m.text)
        else if (m.type === 'fail') reject(Object.assign(new Error(m.message), { code: m.code, ...(m.receipt ? { receipt: m.receipt } : {}), ...(m.state ?? {}) }))
      })
      worker.on('error', (e) => !stopped && reject(e))
      worker.on('exit', () => !stopped && reject(new Error('스크립트가 답 없이 끝났습니다')))
    })
    if (text !== null) out.write(text)
  } finally {
    clearTimeout(timer)
    stopped = true
    await worker.terminate()
  }
}

export function readScript(rest, stdin = 0) {
  if (rest[0] === '-e') return rest.slice(1).join(' ')
  if (rest[0] && rest[0] !== '-') return fs.readFileSync(abs(rest[0]), 'utf8')
  return fs.readFileSync(stdin, 'utf8')
}
