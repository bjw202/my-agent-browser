// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/debugger/cdp-debugger-channel.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 손봄: 손님 탭 보정(sendGuestCdpCommand)·Orca 프레임 세션 거르기를 빼고 webContents.debugger 로 바로 보냄
import { WebSocket } from "ws";
import { acquireElectronDebugger } from "./electron-debugger-lease.mjs";
import { isAccessibilityTreeMethod, maskPasswordAxTreeResult } from "./password-ax-mask.mjs";
import {
  cancelOwnerDescribeProbeWaiters,
  runBoundedNativeDescribeNode,
  syncDescribeProbeBudgetAfterLeaseRelease
} from "./cdp-describe-probe-budget.mjs";
class CdpDebuggerChannel {
  constructor(webContents, responder, sessions, getClient, onDetached, holdPaint) {
    this.webContents = webContents;
    this.responder = responder;
    this.sessions = sessions;
    this.getClient = getClient;
    this.onDetached = onDetached;
    this.holdPaint = holdPaint;
    sessions.onScreencastSessionDetached(() => this.releaseScreencastPaint());
  }
  webContents;
  responder;
  sessions;
  getClient;
  onDetached;
  holdPaint;
  nativeDebugger = null;
  debuggerMessageHandler = null;
  debuggerDetachHandler = null;
  debuggerLease = null;
  attached = false;
  screencastPaintRelease = null;
  describeProbeOwner = /* @__PURE__ */ Symbol("cdp-debugger-channel");
  async attachDebugger() {
    if (this.attached) {
      return;
    }
    let lease;
    try {
      lease = acquireElectronDebugger(this.webContents);
    } catch {
      throw new Error("Could not attach debugger. DevTools may already be open for this tab.");
    }
    const dbg = this.webContents.debugger;
    this.nativeDebugger = dbg;
    this.debuggerLease = lease;
    this.attached = true;
    this.debuggerMessageHandler = (_event, ...rest) => {
      const [method, params, sessionId] = rest;
      const client = this.getClient();
      if (!client || client.readyState !== WebSocket.OPEN) {
        return;
      }
      const msg = { method, params };
      msg.sessionId = sessionId || this.sessions.rootEventSessionId(method);
      this.responder.send(msg, client);
    };
    this.debuggerDetachHandler = () => {
      this.detachDebugger();
      this.onDetached();
    };
    dbg.on("message", this.debuggerMessageHandler);
    dbg.on("detach", this.debuggerDetachHandler);
    try {
      await dbg.sendCommand("Page.enable", {});
    } catch {
    }
    if (this.debuggerLease !== lease) {
      throw new Error("Browser debugger was detached during startup");
    }
    if (this.webContents.isDestroyed() || !dbg.isAttached()) {
      this.detachDebugger();
      throw new Error("Browser tab is no longer available");
    }
  }
  detachDebugger() {
    const dbg = this.nativeDebugger;
    const messageHandler = this.debuggerMessageHandler;
    const detachHandler = this.debuggerDetachHandler;
    const lease = this.debuggerLease;
    this.nativeDebugger = null;
    this.debuggerMessageHandler = null;
    this.debuggerDetachHandler = null;
    this.debuggerLease = null;
    this.attached = false;
    this.cancelPendingDescribeProbes();
    try {
      if (messageHandler) {
        dbg?.removeListener("message", messageHandler);
      }
      if (detachHandler) {
        dbg?.removeListener("detach", detachHandler);
      }
    } finally {
      lease?.release();
      syncDescribeProbeBudgetAfterLeaseRelease(this.webContents);
    }
  }
  sendDebuggerCommand(method, params, sessionId) {
    // mab: Orca 의 손님 탭 보정(sendGuestCdpCommand)을 빼고 WebContentsView 디버거로 바로 보낸다
    const dbg = this.webContents.debugger;
    return Promise.resolve(sessionId ? dbg.sendCommand(method, params, sessionId) : dbg.sendCommand(method, params));
  }
  forwardCommand(client, clientId, method, params, msgSessionId) {
    if (this.webContents.isDestroyed()) {
      this.responder.sendError(clientId, "Browser tab is no longer available", client);
      return;
    }
    const sessionId = this.sessions.resolveDebuggerSessionId(msgSessionId);
    let screencastHold = null;
    try {
      screencastHold = this.trackScreencast(method, msgSessionId);
      const pending = this.sendDebuggerCommand(method, params, sessionId);
      const reply = isAccessibilityTreeMethod(method) ? pending.then((result) => {
        if (!this.responder.isActiveClient(client)) {
          return result;
        }
        return maskPasswordAxTreeResult(
          result,
          (backendNodeId) => this.runBoundedDescribeNode(client, backendNodeId, sessionId),
          { isCancelled: () => !this.responder.isActiveClient(client) }
        );
      }) : pending;
      reply.then((result) => {
        if (this.responder.isActiveClient(client)) {
          this.responder.sendResult(clientId, result, client);
        }
      }).catch((err) => {
        this.releaseFailedStartHold(screencastHold);
        if (this.responder.isActiveClient(client)) {
          this.responder.sendError(
            clientId,
            err instanceof Error ? err.message : String(err),
            client
          );
        }
      });
    } catch (err) {
      this.releaseFailedStartHold(screencastHold);
      this.responder.sendError(clientId, err instanceof Error ? err.message : String(err), client);
    }
  }
  releaseScreencastPaint() {
    const release = this.screencastPaintRelease;
    this.screencastPaintRelease = null;
    release?.();
  }
  releaseFailedStartHold(hold) {
    if (hold && hold === this.screencastPaintRelease) {
      this.releaseScreencastPaint();
    }
  }
  /** Returns the paint hold this start acquired, so only a failed first start releases it. */
  trackScreencast(method, msgSessionId) {
    if (method === "Page.startScreencast") {
      this.sessions.routeScreencastEventsTo(msgSessionId);
      if (!this.screencastPaintRelease) {
        this.screencastPaintRelease = this.holdPaint();
        return this.screencastPaintRelease;
      }
    } else if (method === "Page.stopScreencast") {
      this.releaseScreencastPaint();
    }
    return null;
  }
  clearClientState() {
    this.releaseScreencastPaint();
    this.cancelPendingDescribeProbes();
  }
  cancelPendingDescribeProbes() {
    cancelOwnerDescribeProbeWaiters(this.webContents, this.describeProbeOwner);
  }
  runBoundedDescribeNode(client, backendNodeId, sessionId) {
    return runBoundedNativeDescribeNode({
      webContents: this.webContents,
      owner: this.describeProbeOwner,
      isActive: () => this.attached && this.responder.isActiveClient(client),
      sendDescribe: () => this.sendDebuggerCommand("DOM.describeNode", { backendNodeId }, sessionId)
    });
  }
}
export {
  CdpDebuggerChannel
};
