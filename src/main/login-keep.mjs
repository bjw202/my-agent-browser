// 로그인 유지: 만료 없는 세션 쿠키를 암호화해 파일에 남겼다가 앱이 켜질 때 되살린다(D-11 B).
// 운영체제와 Electron 을 모른다. 쿠키 저장소(get/set 꼴)·암호화(available/encrypt/decrypt)·파일 자리·기록 함수를 받아 쓴다.
// 앱 기록에는 쿠키 개수만 적고 이름·값·도메인은 어디에도 적지 않는다.
import fs from 'node:fs'
import path from 'node:path'

const FORMAT = 1

export function createLoginKeep({ cookies, crypto, file, log = () => {}, debounceMs = 2000, maxWaitMs = 10000, sites = null }) {
  let forgotten = false
  let lastSaved = null // 마지막으로 파일에 쓴 내용(같으면 다시 안 씀)
  let timer = null
  let maxTimer = null // 첫 변화 뒤 최대 기다림
  let pending = false // 쉬는 동안 뒤이어 온 변화가 있는지
  let chain = Promise.resolve() // 쓰기는 한 줄로 이어서 한다
  let warnedUnavailable = false

  const removeFile = () => {
    try {
      fs.rmSync(file, { force: true })
      return true
    } catch {
      return false
    }
  }

  // 쓰다 죽어 남은 임시 파일(<파일>.<pid>.tmp)을 지운다.
  const sweepTmp = () => {
    try {
      const dir = path.dirname(file)
      const re = new RegExp(`^${path.basename(file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.\\d+\\.tmp$`)
      for (const name of fs.readdirSync(dir)) if (re.test(name)) fs.rmSync(path.join(dir, name), { force: true })
    } catch {
      // 폴더가 없으면 할 일 없음
    }
  }

  const unavailable = () => {
    if (!crypto.available()) {
      removeFile()
      if (!warnedUnavailable) log('로그인을 남기지 않습니다: 이 컴퓨터에서 암호화를 쓸 수 없음')
      warnedUnavailable = true
      return true
    }
    return false
  }

  const pick = (c) => ({
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    secure: !!c.secure,
    httpOnly: !!c.httpOnly,
    sameSite: c.sameSite,
  })

  async function saveNow() {
    if (forgotten) return false
    if (unavailable()) return false
    let all
    try {
      all = await cookies.get({})
    } catch {
      log('로그인을 남기지 못했습니다: 쿠키를 읽을 수 없음')
      return false
    }
    const keep = all.filter((c) => c.session === true).map(pick)
    if (keep.length === 0) {
      lastSaved = null
      return removeFile()
    }
    const plain = JSON.stringify({ v: FORMAT, cookies: keep })
    if (plain === lastSaved && fs.existsSync(file)) return false
    try {
      const dir = path.dirname(file)
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
      fs.chmodSync(dir, 0o700)
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, crypto.encrypt(plain), { mode: 0o600 })
      fs.chmodSync(tmp, 0o600)
      fs.renameSync(tmp, file)
      lastSaved = plain
      log(`로그인을 남겼습니다: 세션 쿠키 ${keep.length}개`)
      return true
    } catch {
      log('로그인을 남기지 못했습니다: 파일을 쓸 수 없음')
      return false
    }
  }

  const enqueue = () => {
    chain = chain.then(saveNow, saveNow).catch(() => false)
    return chain
  }

  const toDetails = (c) => {
    const host = String(c.domain ?? '').replace(/^\./, '')
    const d = {
      url: `${c.secure ? 'https' : 'http'}://${host}${c.path || '/'}`,
      name: c.name,
      value: c.value,
      path: c.path || '/',
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
    }
    if (String(c.domain ?? '').startsWith('.')) d.domain = c.domain // 호스트 전용 쿠키는 도메인을 넣지 않는다
    if (c.sameSite) d.sameSite = c.sameSite
    return d // 만료는 넣지 않는다(다시 세션 쿠키)
  }

  return {
    // 켤 때 첫 탭 전에 부른다. 되살린 쿠키 개수를 돌려 준다.
    async restore() {
      sweepTmp()
      if (!fs.existsSync(file)) return 0
      if (unavailable()) return 0
      let list
      try {
        const obj = JSON.parse(crypto.decrypt(fs.readFileSync(file)))
        if (obj?.v !== FORMAT || !Array.isArray(obj.cookies)) throw new Error('모양이 다름')
        list = obj.cookies
      } catch {
        removeFile()
        log('남긴 로그인 파일이 깨져 지웠습니다')
        return 0
      }
      let n = 0
      let failed = 0
      for (const c of list) {
        try {
          if (!c || typeof c.name !== 'string' || typeof c.value !== 'string' || typeof c.domain !== 'string') {
            failed++
            continue
          }
          await cookies.set(toDetails(c))
          n++
        } catch {
          failed++ // 한 개가 안 들어가도 나머지는 계속
        }
      }
      log(`로그인을 되살렸습니다: 세션 쿠키 ${n}개`)
      if (failed > 0) log(`되살리지 못한 쿠키 ${failed}개`) // 개수만: 이름·값·도메인은 적지 않는다
      return n
    },
    // 쉬고 있다가 처음 온 변화는 바로 한 번 남기고(곧 죽어도 남게), 이어지는 변화만 잠깐 모아 한 번 더 남긴다.
    schedule() {
      if (forgotten) return
      if (timer === null) void enqueue()
      else {
        pending = true
        if (maxTimer === null) {
          maxTimer = setTimeout(() => {
            maxTimer = null
            if (pending) {
              pending = false
              void enqueue()
            }
          }, maxWaitMs)
          maxTimer.unref?.()
        }
      }
      clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        clearTimeout(maxTimer)
        maxTimer = null
        if (pending) {
          pending = false
          void enqueue()
        }
      }, debounceMs)
      timer.unref?.()
    },
    // 끌 때: 모아 둔 것을 기다리지 않고 바로 남기고 끝날 때까지 기다린다.
    async flush() {
      clearTimeout(timer)
      clearTimeout(maxTimer)
      timer = null
      maxTimer = null
      pending = false
      return enqueue()
    },
    // M5-2 가 부른다: 남긴 것을 지우고 이번 실행 동안 남기지 않는다. 지운 파일이 있었는지 돌려 주고, 파일이 남으면 던진다.
    async forget() {
      forgotten = true
      clearTimeout(timer)
      clearTimeout(maxTimer)
      timer = null
      maxTimer = null
      pending = false
      await chain.catch(() => {})
      const had = fs.existsSync(file)
      removeFile()
      sweepTmp()
      lastSaved = null
      sites?.clear() // D-18: 로그인 사이트 목록 파일도 함께 지운다(이번 실행의 보호 목록은 둔다)
      if (fs.existsSync(file)) throw new Error('남긴 로그인 파일을 지우지 못함')
      return had
    },
  }
}

// 로그인 사이트 목록(D-18 정의 3): 사람이 로그인을 마친 사이트와 비밀번호 칸이 보인 사이트의 호스트 이름만 앱 자리 파일에 남긴다(0600, 폴더 0700).
// 쿠키·표·주소·값은 넣지 않는다. 껐다 켜도 이어지고 `mab login forget` 이 함께 지운다. 운영체제와 Electron 을 모른다.
export function createLoginSites({ file, log = () => {} }) {
  const hosts = new Set() // 이번 실행의 보호 목록(분류에 쓴다): forget 뒤에도 앱이 꺼질 때까지 유지(M7-13 must 7)
  const disk = new Set() // 디스크에 남기는 목록: forget 이 비우고, 그 뒤 새로 알게 된 호스트만 다시 담긴다
  try {
    const list = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (Array.isArray(list)) for (const h of list) if (typeof h === 'string' && h && h.length < 256) (hosts.add(h.toLowerCase()), disk.add(h.toLowerCase()))
  } catch {
    // 파일이 없거나 깨졌으면 빈 목록
  }
  const save = () => {
    try {
      const dir = path.dirname(file)
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify([...disk].sort()), { mode: 0o600 })
      fs.chmodSync(tmp, 0o600)
      fs.renameSync(tmp, file)
    } catch {
      log('로그인 사이트 목록을 파일에 남기지 못했습니다')
    }
  }
  return {
    has: (host) => typeof host === 'string' && hosts.has(host.toLowerCase()),
    add(host) {
      if (typeof host !== 'string' || !host || host.length >= 256) return false
      const h = host.toLowerCase()
      if (hosts.has(h)) return false
      hosts.add(h)
      disk.add(h)
      save()
      return true
    },
    size: () => hosts.size,
    // 디스크 목록만 지운다. 이번 실행의 보호 목록(hosts)은 같은 인증 세션이 살아 있으므로 앱이 꺼질 때까지 둔다.
    clear() {
      disk.clear()
      try {
        fs.rmSync(file, { force: true })
      } catch {
        // 지우지 못해도 이번 실행 동안은 빈 목록
      }
    },
  }
}
