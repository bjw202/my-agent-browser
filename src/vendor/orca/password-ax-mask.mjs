// 출처: Orca (https://github.com/stablyai/orca) v1.4.291 커밋 98bb6c1 의 src/main/browser/cdp/snapshots/password-ax-mask.ts
// 라이선스: MIT, Copyright (c) 2026 Lovecast Inc. — 전문은 licenses/orca-LICENSE.txt, 목록은 THIRD_PARTY_NOTICES.md
// 바꾼 것: TypeScript → JavaScript(타입만 벗김). 손봄: isRecord·BrowserError 를 짧은 정의로 바꿈
// mab: Orca 의 isRecord·BrowserError 대신 같은 뜻의 짧은 정의
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
export class BrowserError extends Error {}
const PASSWORD_VALUE_MASK = "\u2022".repeat(8);
const ACCESSIBILITY_TREE_METHODS = /* @__PURE__ */ new Set([
  "Accessibility.getFullAXTree",
  "Accessibility.getPartialAXTree",
  "Accessibility.queryAXTree",
  "Accessibility.getChildAXNodes",
  "Accessibility.getAXNodeAndAncestors"
]);
const BULLET_ONLY_PATTERN = /^[\u2022\u25CF\u25E6\u25A0]+$/;
const MAX_DESCRIBE_CONCURRENCY = 8;
const MAX_PASSWORD_CANDIDATES = 128;
function isAccessibilityTreeMethod(method) {
  return ACCESSIBILITY_TREE_METHODS.has(method);
}
function isPasswordInputDescribeNodeResult(raw) {
  if (!isRecord(raw) || !isRecord(raw.node)) {
    return false;
  }
  const localName = typeof raw.node.localName === "string" ? raw.node.localName.toLowerCase() : typeof raw.node.nodeName === "string" ? raw.node.nodeName.toLowerCase() : "";
  if (localName !== "input") {
    return false;
  }
  const attrs = raw.node.attributes;
  if (!Array.isArray(attrs)) {
    return false;
  }
  for (let i = 0; i + 1 < attrs.length; i += 2) {
    const name = attrs[i];
    const value = attrs[i + 1];
    if (typeof name === "string" && typeof value === "string" && name.toLowerCase() === "type" && value.toLowerCase() === "password") {
      return true;
    }
  }
  return false;
}
function isNonEmptyBulletString(value) {
  return typeof value === "string" && value.length > 0 && BULLET_ONLY_PATTERN.test(value);
}
function readAxStringValue(prop) {
  return isRecord(prop) && typeof prop.value === "string" ? prop.value : null;
}
function axValueNeedsMask(prop) {
  const value = readAxStringValue(prop);
  return value !== null && isNonEmptyBulletString(value) && value !== PASSWORD_VALUE_MASK;
}
function axNameNeedsMask(nameProp) {
  if (axValueNeedsMask(nameProp)) {
    return true;
  }
  if (!isRecord(nameProp) || !Array.isArray(nameProp.sources)) {
    return false;
  }
  return nameProp.sources.some((source) => isRecord(source) && axValueNeedsMask(source.value));
}
function createSubtreeNeedsMaskChecker(nodeById) {
  const memo = /* @__PURE__ */ new Map();
  const active = /* @__PURE__ */ new Set();
  const checkId = (startId) => {
    if (memo.has(startId)) {
      return memo.get(startId) === true;
    }
    const stack = [{ id: startId, expanded: false }];
    while (stack.length > 0) {
      const frame = stack.at(-1);
      if (!frame || memo.has(frame.id)) {
        stack.pop();
        continue;
      }
      const node = nodeById.get(frame.id);
      const childIds = Array.isArray(node?.childIds) ? node.childIds : [];
      if (!node) {
        memo.set(frame.id, false);
        stack.pop();
      } else if (!frame.expanded) {
        if (axNameNeedsMask(node.name) || axValueNeedsMask(node.value)) {
          memo.set(frame.id, true);
          stack.pop();
          continue;
        }
        frame.expanded = true;
        active.add(frame.id);
        for (const childId of childIds) {
          if (typeof childId === "string" && !memo.has(childId) && !active.has(childId)) {
            stack.push({ id: childId, expanded: false });
          }
        }
      } else {
        active.delete(frame.id);
        memo.set(
          frame.id,
          childIds.some((childId) => typeof childId === "string" && memo.get(childId) === true)
        );
        stack.pop();
      }
    }
    return memo.get(startId) === true;
  };
  return (root) => axValueNeedsMask(root.value) || Array.isArray(root.childIds) && root.childIds.some((childId) => typeof childId === "string" && checkId(childId));
}
function markDescendants(root, nodeById, marked) {
  const queue = [];
  const enqueue = (childIds) => {
    if (!Array.isArray(childIds)) {
      return;
    }
    for (const id of childIds) {
      if (typeof id === "string" && !marked.has(id)) {
        marked.add(id);
        queue.push(id);
      }
    }
  };
  enqueue(root.childIds);
  for (let i = 0; i < queue.length; i += 1) {
    enqueue(nodeById.get(queue[i])?.childIds);
  }
}
function maskAxStringProp(prop) {
  if (!axValueNeedsMask(prop) || !isRecord(prop)) {
    return prop;
  }
  return { ...prop, value: PASSWORD_VALUE_MASK };
}
function maskAxNameProp(nameProp) {
  if (!isRecord(nameProp) || !axNameNeedsMask(nameProp)) {
    return nameProp;
  }
  const nextValue = axValueNeedsMask(nameProp) ? PASSWORD_VALUE_MASK : nameProp.value;
  const nextSources = Array.isArray(nameProp.sources) ? nameProp.sources.map(
    (source) => isRecord(source) && axValueNeedsMask(source.value) ? { ...source, value: maskAxStringProp(source.value) } : source
  ) : nameProp.sources;
  return {
    ...nameProp,
    value: nextValue,
    ...Array.isArray(nameProp.sources) ? { sources: nextSources } : {}
  };
}
async function maskPasswordAxTreeResult(result, describeNode, options) {
  if (options?.isCancelled?.() || !isRecord(result) || !Array.isArray(result.nodes) || result.nodes.length === 0) {
    return result;
  }
  const candidateNodes = [];
  for (const rawNode of result.nodes) {
    if (!isRecord(rawNode)) {
      continue;
    }
    const rawValue = readAxStringValue(rawNode.value);
    if (rawValue !== null && isNonEmptyBulletString(rawValue) && typeof rawNode.backendDOMNodeId === "number") {
      candidateNodes.push({ node: rawNode, backendNodeId: rawNode.backendDOMNodeId });
    }
  }
  if (candidateNodes.length === 0) {
    return result;
  }
  const nodeById = /* @__PURE__ */ new Map();
  for (const rawNode of result.nodes) {
    if (isRecord(rawNode) && typeof rawNode.nodeId === "string") {
      nodeById.set(rawNode.nodeId, rawNode);
    }
  }
  const checkSubtreeNeedsMask = createSubtreeNeedsMaskChecker(nodeById);
  const candidatesNeedingMask = [];
  const uniqueBackendIds = [];
  const seenBackendIds = /* @__PURE__ */ new Set();
  for (const candidate of candidateNodes) {
    if (!checkSubtreeNeedsMask(candidate.node)) {
      continue;
    }
    candidatesNeedingMask.push(candidate);
    if (!seenBackendIds.has(candidate.backendNodeId)) {
      seenBackendIds.add(candidate.backendNodeId);
      uniqueBackendIds.push(candidate.backendNodeId);
    }
  }
  if (candidatesNeedingMask.length === 0) {
    return result;
  }
  const confirmedPasswordBackendIds = /* @__PURE__ */ new Set();
  const idsToDescribe = uniqueBackendIds.slice(0, MAX_PASSWORD_CANDIDATES);
  for (let i = MAX_PASSWORD_CANDIDATES; i < uniqueBackendIds.length; i += 1) {
    confirmedPasswordBackendIds.add(uniqueBackendIds[i]);
  }
  let cursor = 0;
  const workerCount = Math.min(MAX_DESCRIBE_CONCURRENCY, idsToDescribe.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < idsToDescribe.length) {
      if (options?.isCancelled?.()) {
        return;
      }
      const backendNodeId = idsToDescribe[cursor];
      cursor += 1;
      try {
        const described = await describeNode(backendNodeId);
        if (isPasswordInputDescribeNodeResult(described)) {
          confirmedPasswordBackendIds.add(backendNodeId);
        }
      } catch (error) {
        if (error instanceof BrowserError) {
          throw error;
        }
        confirmedPasswordBackendIds.add(backendNodeId);
      }
    }
  });
  await Promise.all(workers);
  if (options?.isCancelled?.() || confirmedPasswordBackendIds.size === 0) {
    return result;
  }
  const maskedRootNodes = /* @__PURE__ */ new Set();
  const maskedDescendantIds = /* @__PURE__ */ new Set();
  for (const candidate of candidatesNeedingMask) {
    if (!confirmedPasswordBackendIds.has(candidate.backendNodeId)) {
      continue;
    }
    maskedRootNodes.add(candidate.node);
    markDescendants(candidate.node, nodeById, maskedDescendantIds);
  }
  const nextNodes = result.nodes.map((rawNode) => {
    if (!isRecord(rawNode)) {
      return rawNode;
    }
    if (maskedRootNodes.has(rawNode)) {
      const nextValue = maskAxStringProp(rawNode.value);
      return nextValue === rawNode.value ? rawNode : { ...rawNode, value: nextValue };
    }
    if (typeof rawNode.nodeId === "string" && maskedDescendantIds.has(rawNode.nodeId)) {
      const nextName = maskAxNameProp(rawNode.name);
      const nextValue = maskAxStringProp(rawNode.value);
      if (nextName === rawNode.name && nextValue === rawNode.value) {
        return rawNode;
      }
      return {
        ...rawNode,
        ...nextName !== rawNode.name ? { name: nextName } : {},
        ...nextValue !== rawNode.value ? { value: nextValue } : {}
      };
    }
    return rawNode;
  });
  return { ...result, nodes: nextNodes };
}
export {
  PASSWORD_VALUE_MASK,
  isAccessibilityTreeMethod,
  isPasswordInputDescribeNodeResult,
  maskPasswordAxTreeResult
};
