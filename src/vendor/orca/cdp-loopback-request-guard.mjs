// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/transport/cdp-loopback-request-guard.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 타입만 벗김(esbuild), 동작 그대로
import { timingSafeEqual } from "node:crypto";
function isTrustedCdpLoopbackRequest(req, port) {
  if (req.headers.origin !== void 0) {
    return false;
  }
  const host = req.headers.host?.toLowerCase();
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}
function stripCdpProxyTokenPath(url, token) {
  const path = url ?? "";
  const end = path.indexOf("/", 1);
  const segment = Buffer.from(end === -1 ? path.slice(1) : path.slice(1, end));
  const expected = Buffer.from(token);
  if (!path.startsWith("/") || segment.length !== expected.length || !timingSafeEqual(segment, expected)) {
    return null;
  }
  return end === -1 ? "/" : path.slice(end);
}
function admitCdpProxyRequest(req, port, token) {
  if (!isTrustedCdpLoopbackRequest(req, port)) {
    return { status: 403 };
  }
  const path = stripCdpProxyTokenPath(req.url, token);
  return path === null ? { status: 404 } : { path };
}
function verifyCdpProxyUpgrade(req, port, token, done) {
  const admission = admitCdpProxyRequest(req, port, token);
  done(!("status" in admission), "status" in admission ? admission.status : void 0);
}
export {
  admitCdpProxyRequest,
  verifyCdpProxyUpgrade
};
