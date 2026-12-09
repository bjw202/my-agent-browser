// M12 감사 must 5 보강: 함수·화살표·메서드 안의 var 는 그 함수 범위로 남고, 블록 안 var 만 다음 호출로 이어진다(변환 글만 본다).
import assert from 'node:assert/strict'
import test from 'node:test'
import { transformTopLevel } from '../src/cli/resident.mjs'

test('함수 안(선언·화살표·메서드)의 var 는 그대로 둔다', () => {
  for (const c of ['function f(){ if(1){ var a=1 } } await 0', 'const g = () => { var b = 2 }; await 0', 'const o = { m() { var k = 1 } }']) {
    assert.match(transformTopLevel(c).out, /var [abk] ?=/, c)
  }
})
test('if·else·try·catch·finally 블록 안 var 는 전역 대입으로 바뀌고 let·const 는 그대로다', () => {
  const o = transformTopLevel('if (x) { var c = 1, d = 2 } else { var e = 3 }\ntry { var h = 1 } catch (z) { var i = 2 } finally { var j = 3 }\nlbl: { let y = 1; const w = 2 }').out
  for (const n of 'cdehij') assert.match(o, new RegExp(`globalThis\\.${n} =`), n)
  assert.match(o, /let y = 1/)
  assert.match(o, /const w = 2/)
})
