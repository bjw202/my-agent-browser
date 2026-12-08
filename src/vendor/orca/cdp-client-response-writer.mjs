// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/transport/cdp-client-response-writer.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 손봄: 가져오기 경로만 바꿈
import { WebSocket } from "ws";
import {
  createWsOutboundBackpressureQueue
} from "./ws-outbound-backpressure-queue.mjs";
class CdpClientResponseWriter {
  constructor(getClient) {
    this.getClient = getClient;
  }
  getClient;
  responseSessionIdsByClient = /* @__PURE__ */ new WeakMap();
  outboundByClient = /* @__PURE__ */ new WeakMap();
  send(payload, client = this.getClient()) {
    const responsePayload = client ? this.addResponseSessionId(payload, client) : payload;
    if (client?.readyState === WebSocket.OPEN) {
      this.outboundQueue(client).enqueue(JSON.stringify(responsePayload));
    }
  }
  outboundQueue(client) {
    const existing = this.outboundByClient.get(client);
    if (existing) {
      return existing.queue;
    }
    const queue = createWsOutboundBackpressureQueue({
      send: (frame) => client.send(frame),
      byteLengthOf: (frame) => Buffer.byteLength(frame),
      getBufferedAmount: () => client.bufferedAmount,
      isWritable: () => client.readyState === WebSocket.OPEN,
      onOverflow: (evidence) => {
        console.warn("[cdp] outbound queue overflow; terminating automation client:", {
          cap: evidence.cap,
          queuedBytes: evidence.queuedBytes,
          queuedFrames: evidence.queuedFrames,
          maxQueuedBytes: evidence.maxQueuedBytes,
          maxQueuedFrames: evidence.maxQueuedFrames
        });
        client.terminate();
      },
      // Preserve large PDF/screenshot replies on a draining connection; queued bursts stay capped.
      maxFrameBytes: Number.POSITIVE_INFINITY,
      maxDrainFramesPerTurn: 128
    });
    const onClose = () => this.forgetClient(client);
    this.outboundByClient.set(client, { queue, onClose });
    client.once("close", onClose);
    return queue;
  }
  addResponseSessionId(payload, client) {
    if (typeof payload !== "object" || payload === null) {
      return payload;
    }
    const clientId = payload.id;
    if (typeof clientId !== "number") {
      return payload;
    }
    const responseSessionIds = this.responseSessionIdsByClient.get(client);
    const sessionId = responseSessionIds?.get(clientId);
    responseSessionIds?.delete(clientId);
    return sessionId ? { ...payload, sessionId } : payload;
  }
  sendResult(clientId, result, client = this.getClient()) {
    this.send({ id: clientId, result }, client);
  }
  sendError(clientId, message, client = this.getClient()) {
    this.send({ id: clientId, error: { code: -32e3, message } }, client);
  }
  isActiveClient(client) {
    return this.getClient() === client && client.readyState === WebSocket.OPEN;
  }
  recordRequestSessionId(client, clientId, msg) {
    const responseSessionIds = this.responseSessionIdsByClient.get(client) ?? /* @__PURE__ */ new Map();
    if (msg.sessionId) {
      responseSessionIds.set(clientId, msg.sessionId);
    } else {
      responseSessionIds.delete(clientId);
    }
    this.responseSessionIdsByClient.set(client, responseSessionIds);
  }
  forgetClient(client) {
    this.responseSessionIdsByClient.delete(client);
    const outbound = this.outboundByClient.get(client);
    if (outbound) {
      this.outboundByClient.delete(client);
      client.off("close", outbound.onClose);
      outbound.queue.dispose();
    }
  }
}
export {
  CdpClientResponseWriter
};
