// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/debugger/electron-debugger-lease.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 손봄: 손님 탭 버림 보호·프레임 세션 잊기 호출 뺌
const debuggerLeases = /* @__PURE__ */ new WeakMap();
function acquireElectronDebugger(webContents) {
  if (webContents.isDestroyed()) {
    throw new Error("Browser tab is no longer available");
  }
  const dbg = webContents.debugger;
  let state = debuggerLeases.get(webContents);
  if (!state) {
    state = { attachedByLease: false, owners: /* @__PURE__ */ new Set() };
    debuggerLeases.set(webContents, state);
  }
  if (!dbg.isAttached()) {
    dbg.attach("1.3");
    state.attachedByLease = true;
  }
  const owner = /* @__PURE__ */ Symbol("electron-debugger-lease");
  state.owners.add(owner);
  let released = false;
  return {
    release: () => {
      if (released) {
        return;
      }
      released = true;
      state.owners.delete(owner);
      if (state.owners.size > 0) {
        return;
      }
      debuggerLeases.delete(webContents);
      if (!state.attachedByLease || webContents.isDestroyed() || !dbg.isAttached()) {
        return;
      }
      try {
        dbg.detach();
      } catch {
      }
    }
  };
}
export {
  acquireElectronDebugger
};
