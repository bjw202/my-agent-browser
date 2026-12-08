// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/transport/cdp-synthetic-session-registry.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 타입만 벗김(esbuild), 동작 그대로
class CdpSyntheticSessionRegistry {
  // agent-browser filters events by its Target.attachToTarget session ID.
  clientSessionId = void 0;
  screencastSessionId = void 0;
  clientSessionIds = /* @__PURE__ */ new Set();
  clientBrowserSessionIds = /* @__PURE__ */ new Set();
  nextClientSessionOrdinal = 0;
  nextClientBrowserSessionOrdinal = 0;
  screencastDetachListener = null;
  clear() {
    this.clientSessionId = void 0;
    this.screencastSessionId = void 0;
    this.clientSessionIds.clear();
    this.clientBrowserSessionIds.clear();
    this.nextClientSessionOrdinal = 0;
    this.nextClientBrowserSessionOrdinal = 0;
  }
  attachPageSession() {
    const sessionId = this.nextSyntheticPageSessionId();
    this.clientSessionIds.add(sessionId);
    this.clientSessionId ??= sessionId;
    return sessionId;
  }
  attachBrowserSession() {
    const sessionId = this.nextSyntheticBrowserSessionId();
    this.clientBrowserSessionIds.add(sessionId);
    return sessionId;
  }
  detachSession(detachedSessionId) {
    if (typeof detachedSessionId === "string") {
      this.clientSessionIds.delete(detachedSessionId);
      this.clientBrowserSessionIds.delete(detachedSessionId);
      if (detachedSessionId === this.clientSessionId) {
        this.clientSessionId = this.clientSessionIds.values().next().value;
      }
      if (detachedSessionId === this.screencastSessionId) {
        this.screencastSessionId = void 0;
        this.screencastDetachListener?.();
      }
    }
  }
  onScreencastSessionDetached(listener) {
    this.screencastDetachListener = listener;
  }
  routeScreencastEventsTo(msgSessionId) {
    this.screencastSessionId = msgSessionId && this.clientSessionIds.has(msgSessionId) ? msgSessionId : void 0;
  }
  rootEventSessionId(method) {
    if (this.screencastSessionId && method.startsWith("Page.screencast")) {
      return this.screencastSessionId;
    }
    return this.clientSessionId;
  }
  resolveDebuggerSessionId(msgSessionId) {
    const syntheticSession = msgSessionId && this.clientSessionIds.has(msgSessionId) || msgSessionId && this.clientBrowserSessionIds.has(msgSessionId);
    return msgSessionId && !syntheticSession ? msgSessionId : void 0;
  }
  nextSyntheticPageSessionId() {
    this.nextClientSessionOrdinal += 1;
    return this.nextClientSessionOrdinal === 1 ? "orca-proxy-session" : `orca-proxy-session-${this.nextClientSessionOrdinal}`;
  }
  nextSyntheticBrowserSessionId() {
    this.nextClientBrowserSessionOrdinal += 1;
    return this.nextClientBrowserSessionOrdinal === 1 ? "orca-proxy-browser-session" : `orca-proxy-browser-session-${this.nextClientBrowserSessionOrdinal}`;
  }
}
export {
  CdpSyntheticSessionRegistry
};
