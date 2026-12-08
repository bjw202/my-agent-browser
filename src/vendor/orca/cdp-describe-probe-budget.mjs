// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/debugger/cdp-describe-probe-budget.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 타입만 벗김(esbuild), 동작 그대로
const MAX_NATIVE_DESCRIBE_PROBES = 8;
const MAX_PENDING_DESCRIBE_WAITERS = 64;
const DESCRIBE_NODE_TIMEOUT_MS = 2e3;
const budgets = /* @__PURE__ */ new WeakMap();
function resetBudget(budget) {
  budget.generation += 1;
  budget.active = 0;
  budget.stalled = 0;
  const cleanup = budget.cleanupListeners;
  budget.cleanupListeners = null;
  cleanup?.();
  while (budget.waiters.length > 0) {
    budget.waiters.shift()?.wake();
  }
}
function getBudget(webContents) {
  let budget = budgets.get(webContents);
  if (!budget) {
    budget = { active: 0, stalled: 0, generation: 0, waiters: [], cleanupListeners: null };
    budgets.set(webContents, budget);
  }
  if (!webContents.isDestroyed() && webContents.debugger.isAttached() && !budget.cleanupListeners) {
    const onNativeDetach = () => resetBudget(budget);
    webContents.debugger.on("detach", onNativeDetach);
    const listenDestroyed = typeof webContents.on === "function";
    if (listenDestroyed) {
      webContents.on("destroyed", onNativeDetach);
    }
    budget.cleanupListeners = () => {
      if (!webContents.isDestroyed()) {
        webContents.debugger.removeListener("detach", onNativeDetach);
        if (listenDestroyed) {
          webContents.removeListener("destroyed", onNativeDetach);
        }
      }
    };
  }
  return budget;
}
function syncDescribeProbeBudgetAfterLeaseRelease(webContents) {
  const budget = budgets.get(webContents);
  if (!budget) {
    return;
  }
  if (webContents.isDestroyed() || !webContents.debugger.isAttached()) {
    resetBudget(budget);
  }
}
function cancelOwnerDescribeProbeWaiters(webContents, owner) {
  const budget = budgets.get(webContents);
  if (!budget || budget.waiters.length === 0) {
    return;
  }
  const kept = [];
  const toWake = [];
  for (const entry of budget.waiters) {
    if (entry.owner === owner) {
      toWake.push(entry);
    } else {
      kept.push(entry);
    }
  }
  budget.waiters = kept;
  for (const entry of toWake) {
    entry.wake();
  }
}
function waitForSlot(budget, owner, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const entry = {
      owner,
      wake: () => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve();
      }
    };
    const timer = setTimeout(() => {
      const index = budget.waiters.indexOf(entry);
      if (index !== -1) {
        budget.waiters.splice(index, 1);
      }
      entry.wake();
    }, timeoutMs);
    timer.unref?.();
    budget.waiters.push(entry);
  });
}
async function runBoundedNativeDescribeNode(args) {
  const { webContents, owner, isActive, sendDescribe } = args;
  if (!isActive() || webContents.isDestroyed()) {
    return null;
  }
  const budget = getBudget(webContents);
  const deadline = Date.now() + DESCRIBE_NODE_TIMEOUT_MS;
  while (budget.active >= MAX_NATIVE_DESCRIBE_PROBES) {
    if (!isActive()) {
      return null;
    }
    if (budget.stalled > 0) {
      throw new Error("Describe probe budget exhausted by stalled native requests");
    }
    const remainingMs2 = deadline - Date.now();
    if (remainingMs2 <= 0) {
      throw new Error("DOM.describeNode timed out waiting for slot");
    }
    if (budget.waiters.length >= MAX_PENDING_DESCRIBE_WAITERS) {
      throw new Error("Describe probe queue saturated");
    }
    await waitForSlot(budget, owner, remainingMs2);
    if (!isActive()) {
      if (budget.active < MAX_NATIVE_DESCRIBE_PROBES) {
        budget.waiters.shift()?.wake();
      }
      return null;
    }
  }
  if (!isActive()) {
    return null;
  }
  const generation = budget.generation;
  budget.active += 1;
  let timedOut = false;
  const nativeProbe = sendDescribe();
  void nativeProbe.catch(() => void 0).finally(() => {
    if (budget.generation !== generation) {
      return;
    }
    budget.active = Math.max(0, budget.active - 1);
    if (timedOut) {
      budget.stalled = Math.max(0, budget.stalled - 1);
    }
    budget.waiters.shift()?.wake();
  });
  const remainingMs = Math.max(1, deadline - Date.now());
  let timeout = null;
  try {
    return await Promise.race([
      nativeProbe,
      new Promise((_resolve, reject) => {
        timeout = setTimeout(() => {
          if (budget.generation === generation) {
            timedOut = true;
            budget.stalled += 1;
          }
          reject(new Error("DOM.describeNode timed out"));
        }, remainingMs);
        timeout.unref?.();
      })
    ]);
  } finally {
    if (timeout !== null) {
      clearTimeout(timeout);
    }
  }
}
export {
  cancelOwnerDescribeProbeWaiters,
  runBoundedNativeDescribeNode,
  syncDescribeProbeBudgetAfterLeaseRelease
};
