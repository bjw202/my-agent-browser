// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/transport/cdp-client-command.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 타입만 벗김(esbuild), 동작 그대로
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseCdpClientCommand(value) {
  if (!isRecord(value)) {
    return { command: null, invalidId: null };
  }
  const { id, method, params, sessionId } = value;
  if (typeof id !== "number" || !Number.isFinite(id)) {
    return { command: null, invalidId: null };
  }
  const normalizedParams = params ?? void 0;
  const normalizedSessionId = sessionId ?? void 0;
  if (typeof method !== "string" || method.length === 0) {
    return { command: null, invalidId: id };
  }
  if (normalizedParams !== void 0 && !isRecord(normalizedParams)) {
    return { command: null, invalidId: id };
  }
  if (normalizedSessionId !== void 0 && typeof normalizedSessionId !== "string") {
    return { command: null, invalidId: id };
  }
  return {
    command: { id, method, params: normalizedParams, sessionId: normalizedSessionId }
  };
}
export {
  parseCdpClientCommand
};
