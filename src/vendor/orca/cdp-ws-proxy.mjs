// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/transport/cdp-ws-proxy.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 손봄: 손님 탭(<webview>)용 commands·input(이동·입력·화면 보정)과 원격 CLI 입장 검사를 빼고 디버거로 그대로 전달. 입력 전 초점 흉내와 누르기 전 그리기만 더함(mab: 표시). M9-1: 엔진 명령마다 미룬 자식 알림 내보내기를 부름
import { WebSocketServer } from "ws";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { CdpClientResponseWriter } from "./cdp-client-response-writer.mjs";
import { CdpSyntheticSessionRegistry } from "./cdp-synthetic-session-registry.mjs";
import { CdpTargetDiscovery } from "./cdp-target-discovery.mjs";
import { CdpDebuggerChannel } from "./cdp-debugger-channel.mjs";
import { admitCdpProxyRequest, verifyCdpProxyUpgrade } from "./cdp-loopback-request-guard.mjs";
import { parseCdpClientCommand } from "./cdp-client-command.mjs";
class CdpWsProxy {
  // mab: Orca 의 손님 탭(<webview>)용 입력·화면·이동 보정(commands·input, 약 7천 줄)은 빼고, WebContentsView 디버거로 그대로 전달한다
  constructor(webContents) {
    this.webContents = webContents;
    this.discovery = new CdpTargetDiscovery(
      webContents,
      this.responder,
      this.sessions,
      () => this.getEndpoint()
    );
    this.debuggerChannel = new CdpDebuggerChannel(
      webContents,
      this.responder,
      this.sessions,
      () => this.client,
      () => this.stop(),
      () => () => {}
    );
  }
  webContents;
  httpServer = null;
  wss = null;
  client = null;
  detachClientListeners = null;
  port = 0;
  token = randomBytes(32).toString("hex");
  stopped = false;
  inputQueue = Promise.resolve();
  focusEmulated = false;
  responder = new CdpClientResponseWriter(() => this.client);
  sessions = new CdpSyntheticSessionRegistry();
  discovery;
  debuggerChannel;
  async start() {
    if (this.stopped) {
      throw new Error("CDP proxy has been stopped");
    }
    await this.debuggerChannel.attachDebugger();
    if (this.stopped || this.webContents.isDestroyed()) {
      await this.stop();
      throw new Error("CDP proxy has been stopped");
    }
    return new Promise((resolve, reject) => {
      this.httpServer = createServer((req, res) => {
        const admission = admitCdpProxyRequest(req, this.port, this.token);
        if ("status" in admission) {
          res.writeHead(admission.status);
          res.end();
          return;
        }
        this.discovery.handleHttpRequest(admission.path, res);
      });
      this.wss = new WebSocketServer({
        server: this.httpServer,
        verifyClient: ({ req }, done) => verifyCdpProxyUpgrade(req, this.port, this.token, done)
      });
      const failStart = (error) => {
        this.httpServer?.removeListener("error", onListenError);
        this.wss?.close();
        this.wss = null;
        this.httpServer?.close();
        this.httpServer = null;
        this.debuggerChannel.detachDebugger();
        reject(error);
      };
      const onListenError = (error) => {
        failStart(error);
      };
      this.wss.on("connection", (ws) => {
        this.closeClient();
        this.client = ws;
        ws.on("error", () => ws.terminate());
        const onMessage = (data) => {
          this.handleClientMessage(ws, data.toString());
        };
        const onClose = () => {
          detach();
          if (this.client === ws) {
            this.clearClientState();
            this.client = null;
          }
        };
        const detach = () => {
          ws.off("message", onMessage);
          ws.off("close", onClose);
          if (this.detachClientListeners === detach) {
            this.detachClientListeners = null;
          }
        };
        this.detachClientListeners = detach;
        ws.on("message", onMessage);
        ws.on("close", onClose);
      });
      this.httpServer.listen(0, "127.0.0.1", () => {
        this.httpServer?.removeListener("error", onListenError);
        const addr = this.httpServer.address();
        if (typeof addr === "object" && addr) {
          this.port = addr.port;
          resolve(this.getEndpoint());
        } else {
          failStart(new Error("Failed to bind proxy server"));
        }
      });
      this.httpServer.once("error", onListenError);
    });
  }
  async stop() {
    this.stopped = true;
    try {
      this.debuggerChannel.detachDebugger();
    } finally {
      this.closeClient();
      if (this.wss) {
        this.wss.close();
        this.wss = null;
      }
      if (this.httpServer) {
        this.httpServer.close();
        this.httpServer = null;
      }
    }
  }
  getPort() {
    return this.port;
  }
  getEndpoint() {
    return `ws://127.0.0.1:${this.port}/${this.token}`;
  }
  closeClient() {
    const client = this.client;
    this.detachClientListeners?.();
    this.detachClientListeners = null;
    this.client = null;
    this.clearClientState();
    if (client) {
      this.responder.forgetClient(client);
    }
    client?.close();
  }
  clearClientState() {
    this.debuggerChannel.clearClientState();
    this.sessions.clear();
    this.focusEmulated = false;
  }
  handleClientMessage(client, raw) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const envelope = parseCdpClientCommand(parsed);
    if (!envelope.command) {
      if (envelope.invalidId !== null) {
        this.responder.sendError(envelope.invalidId, "Invalid CDP request", client);
      }
      return;
    }
    const msg = envelope.command;
    this.debuggerChannel.afterClientMessage(); // mab: 미룬 자식 세션 알림을 엔진의 다음 명령 때 내보낸다(cdp-debugger-channel, M9-1)
    const clientId = msg.id;
    this.responder.recordRequestSessionId(client, clientId, msg);
    if (this.discovery.handleCommand(client, clientId, msg)) {
      return;
    }
    const effectiveSessionId = this.sessions.resolveDebuggerSessionId(msg.sessionId);
    if (msg.method === "Page.bringToFront" || msg.method === "Target.activateTarget") {
      this.responder.sendResult(clientId, {}, client);
      return;
    }
    // mab: 가려진 탭·숨긴 창에서도 에이전트 입력이 먹게 한다(Orca 의 cdp/input 이 하던 일 중 두 가지만, M0-3 확인).
    //  1) 입력 전에 한 번 "초점 있는 척"(Emulation.setFocusEmulationEnabled, Orca enablePageFocusEmulation 과 같은 명령)
    //  2) 마우스를 누르기 직전마다 한 장 그리게 한다(capturePage). 화면에 안 보이는 탭은 저절로 그리지 않아서,
    //     엔진이 누를 곳으로 굴린(scroll) 뒤의 위치를 브라우저가 모르고 누르기가 허공에 떨어진다
    //  입력 순서가 바뀌지 않게 한 줄로 세운다.
    if (msg.method.startsWith("Input.") && effectiveSessionId === void 0) {
      const { method, params = {}, sessionId } = msg;
      this.inputQueue = this.inputQueue.then(async () => {
        if (!this.focusEmulated) {
          this.focusEmulated = true;
          await this.debuggerChannel.sendDebuggerCommand("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
        }
        if (method === "Input.dispatchMouseEvent" && params.type === "mousePressed" && !this.webContents.isDestroyed()) {
          await this.webContents.capturePage().catch(() => {});
        }
        this.debuggerChannel.forwardCommand(client, clientId, method, params, sessionId);
      });
      return;
    }
    if (msg.method === "Target.setAutoAttach") {
      const params = { ...msg.params, waitForDebuggerOnStart: false };
      this.debuggerChannel.forwardCommand(client, clientId, msg.method, params, msg.sessionId);
      return;
    }
    this.debuggerChannel.forwardCommand(
      client,
      clientId,
      msg.method,
      msg.params ?? {},
      msg.sessionId
    );
  }
}
export {
  CdpWsProxy
};
