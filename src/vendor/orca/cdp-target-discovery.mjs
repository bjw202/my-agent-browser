// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/transport/cdp-target-discovery.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 손봄: Kagi 토큰 가리기(redactKagiSessionToken) 뺌
class CdpTargetDiscovery {
  constructor(webContents, responder, sessions, getEndpoint) {
    this.webContents = webContents;
    this.responder = responder;
    this.sessions = sessions;
    this.getEndpoint = getEndpoint;
  }
  webContents;
  responder;
  sessions;
  getEndpoint;
  /** `url` has the proxy token prefix already removed. */
  handleHttpRequest(url, res) {
    if (url === "/json/version" || url === "/json/version/") {
      res.writeHead(200, { "Content-Type": "application/json" });
      const chromeVersion = process.versions.chrome ?? "134.0.0.0";
      res.end(
        JSON.stringify({
          Browser: `Chrome/${chromeVersion}`,
          "Protocol-Version": "1.3",
          webSocketDebuggerUrl: this.getEndpoint()
        })
      );
      return;
    }
    if (url === "/json" || url === "/json/" || url === "/json/list" || url === "/json/list/") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify([
          {
            ...this.buildTargetInfo(),
            id: "orca-proxy-target",
            webSocketDebuggerUrl: this.getEndpoint()
          }
        ])
      );
      return;
    }
    res.writeHead(404);
    res.end();
  }
  /** Returns true when the command was answered locally and needs no forwarding. */
  handleCommand(client, clientId, msg) {
    if (msg.method === "Target.getTargets") {
      this.responder.sendResult(clientId, { targetInfos: [this.buildTargetInfo()] }, client);
      return true;
    }
    if (msg.method === "Target.getTargetInfo") {
      this.responder.sendResult(clientId, { targetInfo: this.buildTargetInfo() }, client);
      return true;
    }
    if (msg.method === "Target.setDiscoverTargets" || msg.method === "Target.detachFromTarget") {
      if (msg.method === "Target.detachFromTarget") {
        const detachedSessionId = msg.params?.sessionId;
        this.sessions.detachSession(detachedSessionId);
      }
      this.responder.sendResult(clientId, {}, client);
      return true;
    }
    if (msg.method === "Target.attachToBrowserTarget") {
      const sessionId = this.sessions.attachBrowserSession();
      this.responder.sendResult(clientId, { sessionId }, client);
      return true;
    }
    if (msg.method === "Target.attachToTarget") {
      const sessionId = this.sessions.attachPageSession();
      this.responder.sendResult(clientId, { sessionId }, client);
      return true;
    }
    if (msg.method === "Browser.getVersion") {
      const chromeVersion = process.versions.chrome ?? "134.0.0.0";
      this.responder.sendResult(
        clientId,
        {
          protocolVersion: "1.3",
          product: `Chrome/${chromeVersion}`,
          userAgent: "",
          jsVersion: ""
        },
        client
      );
      return true;
    }
    return false;
  }
  buildTargetInfo() {
    const destroyed = this.webContents.isDestroyed();
    return {
      targetId: "orca-proxy-target",
      type: "page",
      title: destroyed ? "" : this.webContents.getTitle(),
      url: destroyed ? "" : this.webContents.getURL(),
      attached: true,
      canAccessOpener: false
    };
  }
}
export {
  CdpTargetDiscovery
};
