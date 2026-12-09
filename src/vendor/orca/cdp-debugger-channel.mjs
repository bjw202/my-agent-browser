// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/debugger/cdp-debugger-channel.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 손봄: 손님 탭 보정(sendGuestCdpCommand)·Orca 프레임 세션 거르기를 빼고 webContents.debugger 로 바로 보냄. M9-1: setAutoAttach 답보다 앞선 자식 세션 알림을 엔진의 다음 명령 뒤로 미룸(mab: 표시). M9-6: 연결 세대로 앞 연결의 늦은 답이 새 연결의 쥠 셈에 닿지 않게 함
import { WebSocket } from "ws";
import { acquireElectronDebugger } from "./electron-debugger-lease.mjs";
import { isAccessibilityTreeMethod, maskPasswordAxTreeResult } from "./password-ax-mask.mjs";
import {
  cancelOwnerDescribeProbeWaiters,
  runBoundedNativeDescribeNode,
  syncDescribeProbeBudgetAfterLeaseRelease
} from "./cdp-describe-probe-budget.mjs";
// mab: 쥘 수 있는 알림 수와 안전 시계(ms). 넘치면 쥐지 않고 바로 내보낸다(원래 동작).
const HELD_ATTACH_MAX = 64;
const HELD_ATTACH_FLUSH_MS = 3000;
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
  // mab: 엔진의 Target.setAutoAttach 답이 나가기 전에 온 자식 세션(다른 출처 칸) 알림을 잠깐 쥐고 있다가, 엔진의 다음 명령이 온 뒤에 내보낸다.
  autoAttachPending = 0; // mab: 답을 기다리는 setAutoAttach 개수
  clientEpoch = 0; // mab: 연결이 바뀌거나 닫힐 때마다 올린다. 앞 연결의 늦은 답이 새 연결의 쥠 셈을 깎지 않게 한다(M9-6)
  heldAttachEvents = []; // mab: 쥔 알림 { msg, client }, 받은 순서
  releaseOnNextClientMessage = false; // mab: 답이 나갔으니 엔진의 다음 명령 때 내보낸다
  heldFlushTimer = null; // mab: 엔진이 다음 명령을 안 보내도 알림이 영영 갇히지 않게 하는 안전 시계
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
      // mab: 이미 떠 있는 다른 출처 칸은 크롬이 setAutoAttach 를 받자마자 그 명령의 답보다 먼저 Target.attachedToTarget 으로 알린다.
      //  엔진(agent-browser 0.43.0)은 답보다 먼저 온 자식 알림을 쓰지 않아 칸 안으로 못 들어갔다(T-07 두 번째 시험).
      //  그래서 답이 나가기 전에 온 알림은 쥐고 있다가 엔진의 다음 명령 때 내보낸다. 내용은 그대로, 순서만 늦춘다.
      if (method === "Target.attachedToTarget" && this.autoAttachPending > 0 && this.heldAttachEvents.length < HELD_ATTACH_MAX) {
        this.heldAttachEvents.push({ msg, client });
        this.armHeldFlushTimer();
        return;
      }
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
    this.clearHeldAttachState(); // mab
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
  clearHeldAttachState() {
    this.autoAttachPending = 0;
    this.heldAttachEvents = [];
    this.releaseOnNextClientMessage = false;
    this.disarmHeldFlushTimer();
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
    let isAutoAttach = false; // mab
    const epoch = this.clientEpoch; // mab: 이 명령을 보낸 연결의 세대
    try {
      screencastHold = this.trackScreencast(method, msgSessionId);
      isAutoAttach = method === "Target.setAutoAttach";
      if (isAutoAttach) this.autoAttachPending += 1; // mab: 이 답이 나갈 때까지 온 자식 알림을 쥔다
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
        if (isAutoAttach) this.autoAttachAnswered(epoch); // mab: 답이 나갔다
      }).catch((err) => {
        if (isAutoAttach) this.autoAttachAnswered(epoch); // mab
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
      if (isAutoAttach) this.autoAttachAnswered(epoch); // mab
      this.releaseFailedStartHold(screencastHold);
      this.responder.sendError(clientId, err instanceof Error ? err.message : String(err), client);
    }
  }
  // mab: setAutoAttach 하나의 답(또는 오류)이 나갔다. 더 기다리는 게 없고 쥔 알림이 있으면 엔진의 다음 명령 때 내보내도록 표시한다.
  //  답 바로 뒤에 붙여 보내면 엔진이 알림을 놓친다(T-07: 12회 중 3회만 이음). 엔진이 다음 명령을 보낸 뒤(= 답 처리를 끝낸 뒤)면 놓치지 않는다.
  autoAttachAnswered(epoch) {
    if (epoch !== this.clientEpoch) return; // mab(M9-6): 앞 연결의 늦은 답은 새 연결의 셈에 닿지 않는다(연결이 바뀔 때 셈은 이미 0 으로 비웠다)
    this.autoAttachPending = Math.max(0, this.autoAttachPending - 1);
    if (this.autoAttachPending > 0 || this.heldAttachEvents.length === 0) return;
    this.releaseOnNextClientMessage = true;
  }
  // mab: 엔진의 새 명령이 올 때마다 cdp-ws-proxy 가 부른다. 쥔 알림이 있고 내보낼 때가 됐으면 받은 순서대로 내보낸다.
  afterClientMessage() {
    if (!this.releaseOnNextClientMessage) return;
    this.flushHeldAttachEvents();
  }
  // mab: 쥔 알림을 받은 순서대로 내보내고 비운다. 그 사이 클라이언트가 바뀌었으면(그 알림을 받을 연결이 아니면) 버린다 — 다른 연결로 새지 않는다.
  flushHeldAttachEvents() {
    const held = this.heldAttachEvents;
    this.heldAttachEvents = [];
    this.releaseOnNextClientMessage = false;
    this.disarmHeldFlushTimer();
    for (const { msg, client } of held) {
      if (this.responder.isActiveClient(client)) this.responder.send(msg, client);
    }
  }
  // mab: 안전 시계. 엔진이 setAutoAttach 뒤 다음 명령을 안 보내거나 답이 영영 안 와도 HELD_ATTACH_FLUSH_MS 뒤에는 쥔 알림을 내보낸다(그냥 받지 못한 것과 같은 결과, 갇힘 없음).
  armHeldFlushTimer() {
    if (this.heldFlushTimer) return;
    this.heldFlushTimer = setTimeout(() => {
      this.heldFlushTimer = null;
      this.autoAttachPending = 0;
      this.flushHeldAttachEvents();
    }, HELD_ATTACH_FLUSH_MS);
    this.heldFlushTimer.unref?.();
  }
  disarmHeldFlushTimer() {
    if (this.heldFlushTimer) clearTimeout(this.heldFlushTimer);
    this.heldFlushTimer = null;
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
    this.clientEpoch += 1; // mab(M9-6)
    this.autoAttachPending = 0; // mab: 연결이 바뀌거나 닫히면 쥔 알림을 버린다
    this.heldAttachEvents = []; // mab
    this.releaseOnNextClientMessage = false; // mab
    this.disarmHeldFlushTimer(); // mab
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
