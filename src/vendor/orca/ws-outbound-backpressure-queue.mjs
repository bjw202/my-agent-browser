// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/shared/network/websocket/ws-outbound-backpressure-queue.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 타입만 벗김(esbuild), 동작 그대로
const DEFAULT_SOFT_CAP_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_QUEUED_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_QUEUED_FRAMES = 4096;
const DEFAULT_DRAIN_POLL_MS = 25;
const QUEUE_COMPACTION_HEAD_THRESHOLD = 64;
function createWsOutboundBackpressureQueue(options) {
  const softCapBytes = options.softCapBytes ?? DEFAULT_SOFT_CAP_BYTES;
  const maxQueuedBytes = options.maxQueuedBytes ?? DEFAULT_MAX_QUEUED_BYTES;
  const maxFrameBytes = options.maxFrameBytes ?? maxQueuedBytes;
  const maxQueuedFrames = options.maxQueuedFrames ?? DEFAULT_MAX_QUEUED_FRAMES;
  const drainPollMs = options.drainPollMs ?? DEFAULT_DRAIN_POLL_MS;
  const configuredDrainFramesPerTurn = options.maxDrainFramesPerTurn;
  const maxDrainFramesPerTurn = typeof configuredDrainFramesPerTurn === "number" && Number.isSafeInteger(configuredDrainFramesPerTurn) && configuredDrainFramesPerTurn > 0 ? configuredDrainFramesPerTurn : Number.POSITIVE_INFINITY;
  const setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = options.clearTimer ?? ((timer2) => clearTimeout(timer2));
  const bufferedAmount = () => {
    const value = options.getBufferedAmount();
    return Number.isFinite(value) ? value : 0;
  };
  const queue = [];
  let queueHead = 0;
  let queued = 0;
  let queuedFrames = 0;
  let timer = null;
  let overflowed = false;
  let disposed = false;
  const stopTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };
  const dropBacklog = () => {
    while (queueHead < queue.length) {
      const entry = queue[queueHead++];
      if (entry?.retained) {
        entry.retained = false;
        entry.frame = null;
        entry.releaseQueuedBytes();
      }
    }
    queue.length = 0;
    queueHead = 0;
    queued = 0;
    queuedFrames = 0;
    stopTimer();
  };
  const failOverflow = (cap) => {
    if (disposed || overflowed) {
      return;
    }
    overflowed = true;
    const evidence = {
      cap,
      queuedBytes: queued,
      queuedFrames,
      maxQueuedBytes,
      maxQueuedFrames,
      maxFrameBytes
    };
    dropBacklog();
    options.onOverflow(evidence);
  };
  const sendFrame = (frame) => {
    try {
      options.send(frame);
      return true;
    } catch {
      failOverflow("sendFailed");
      return false;
    }
  };
  const advanceQueueHead = () => {
    while (queueHead < queue.length && !queue[queueHead]?.retained) {
      queueHead += 1;
    }
  };
  const resetDrainedQueue = () => {
    queue.length = 0;
    queueHead = 0;
    stopTimer();
  };
  const releaseEntry = (entry) => {
    if (!entry.retained) {
      return false;
    }
    entry.retained = false;
    entry.frame = null;
    queued -= entry.bytes;
    queuedFrames -= 1;
    entry.releaseQueuedBytes();
    return true;
  };
  const cancelEntry = (entry) => {
    if (!releaseEntry(entry)) {
      return false;
    }
    const index = queue.indexOf(entry, queueHead);
    if (index !== -1) {
      queue[index] = void 0;
    }
    advanceQueueHead();
    if (queuedFrames === 0) {
      resetDrainedQueue();
    }
    return true;
  };
  const drain = () => {
    timer = null;
    if (disposed || overflowed) {
      return;
    }
    if (!options.isWritable()) {
      dropBacklog();
      return;
    }
    advanceQueueHead();
    let drainedFrames = 0;
    while (queuedFrames > 0 && drainedFrames < maxDrainFramesPerTurn && bufferedAmount() <= softCapBytes && (options.canSend?.(queue[queueHead].bytes, true) ?? true)) {
      const entry = queue[queueHead++];
      queue[queueHead - 1] = void 0;
      const frame = entry.frame;
      releaseEntry(entry);
      advanceQueueHead();
      if (queueHead >= QUEUE_COMPACTION_HEAD_THRESHOLD) {
        queue.splice(0, queueHead);
        queueHead = 0;
      }
      if (!sendFrame(frame)) {
        return;
      }
      drainedFrames += 1;
    }
    if (queuedFrames > 0) {
      const nextDrainDelay = drainedFrames >= maxDrainFramesPerTurn ? 0 : drainPollMs;
      timer = setTimer(drain, nextDrainDelay);
    } else {
      resetDrainedQueue();
    }
  };
  const isIdle = (bytes) => queuedFrames === 0 && options.isWritable() && bufferedAmount() <= softCapBytes && (options.canSend?.(bytes, false) ?? true);
  const enqueueCancelable = (frame) => {
    if (disposed || overflowed) {
      return { accepted: false, queued: false, cancel: () => false };
    }
    const bytes = options.byteLengthOf(frame);
    if (!Number.isFinite(bytes) || bytes < 0 || bytes > maxFrameBytes) {
      failOverflow("maxFrameBytes");
      return { accepted: false, queued: false, cancel: () => false };
    }
    if (isIdle(bytes)) {
      return {
        accepted: sendFrame(frame),
        queued: false,
        cancel: () => false
      };
    }
    const queuedBytesClaim = options.claimQueuedBytes?.(bytes);
    if (options.claimQueuedBytes && !queuedBytesClaim) {
      failOverflow("claimQueuedBytes");
      return { accepted: false, queued: false, cancel: () => false };
    }
    const entry = {
      frame,
      bytes,
      releaseQueuedBytes: queuedBytesClaim ?? (() => void 0),
      retained: true
    };
    queue.push(entry);
    queued += bytes;
    queuedFrames += 1;
    if (queued > maxQueuedBytes || queuedFrames > maxQueuedFrames) {
      failOverflow(queued > maxQueuedBytes ? "maxQueuedBytes" : "maxQueuedFrames");
      return { accepted: false, queued: false, cancel: () => false };
    }
    if (timer === null) {
      timer = setTimer(drain, drainPollMs);
    }
    return {
      accepted: true,
      queued: true,
      cancel: () => cancelEntry(entry)
    };
  };
  return {
    enqueue(frame) {
      return enqueueCancelable(frame).accepted;
    },
    enqueueCancelable,
    isIdle,
    queuedBytes: () => queued,
    evidence: () => ({
      queuedBytes: queued,
      queuedFrames,
      storageSlots: queue.length
    }),
    dispose() {
      disposed = true;
      dropBacklog();
    }
  };
}
export {
  createWsOutboundBackpressureQueue
};
