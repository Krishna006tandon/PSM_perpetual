/**
 * Shared helpers for Incident Investigation RCA Diagram Visualizations
 * (Fault Tree Analysis, Curved Fishbone, and Radial Causal Radar).
 */

export const wrapSvgText = (text = '', maxChars = 22, maxLines = 3) => {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['(No statement)'];

  const lines = [];
  let current = '';

  words.forEach((word) => {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      return;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  });

  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    const last = trimmed[maxLines - 1];
    trimmed[maxLines - 1] = last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
    return trimmed;
  }
  return lines;
};

export const getRcaNodeAccent = (node) => {
  const isAnchor = !node.parentId || node.whyLevel === 0;
  if (isAnchor) {
    return {
      accent: '#2563eb',
      softBg: '#eff6ff',
      badge: 'TOP EVENT',
      border: '#2563eb',
      text: '#1e3a8a',
      isRootCause: false
    };
  }
  if (node.rootCauseType === 'Primary Root Cause') {
    return {
      accent: '#dc2626',
      softBg: '#fef2f2',
      badge: 'PRIMARY RC',
      border: '#dc2626',
      text: '#991b1b',
      isRootCause: true
    };
  }
  if (node.rootCauseType === 'Secondary Root Cause') {
    return {
      accent: '#ea580c',
      softBg: '#fff7ed',
      badge: 'SECONDARY RC',
      border: '#ea580c',
      text: '#9a3412',
      isRootCause: true
    };
  }
  if (node.rootCauseType === 'Contributing Factor' || node.isRootCause) {
    return {
      accent: '#d97706',
      softBg: '#fffbeb',
      badge: 'CONTRIBUTING',
      border: '#d97706',
      text: '#92400e',
      isRootCause: true
    };
  }
  if (node.status === 'Disproven') {
    return {
      accent: '#94a3b8',
      softBg: '#f8fafc',
      badge: 'DISPROVEN',
      border: '#cbd5e1',
      text: '#64748b',
      isRootCause: false
    };
  }
  if (node.status === 'Validated') {
    return {
      accent: '#16a34a',
      softBg: '#f0fdf4',
      badge: `WHY L${node.whyLevel}`,
      border: '#86efac',
      text: '#166534',
      isRootCause: false
    };
  }
  if (node.status === 'Inconclusive') {
    return {
      accent: '#8b5cf6',
      softBg: '#f5f3ff',
      badge: `L${node.whyLevel} · ?`,
      border: '#c4b5fd',
      text: '#5b21b6',
      isRootCause: false
    };
  }
  return {
    accent: '#0284c7',
    softBg: '#f0f9ff',
    badge: `WHY L${node.whyLevel}`,
    border: '#7dd3fc',
    text: '#0369a1',
    isRootCause: false
  };
};

export const buildCausalTree = (nodes = []) => {
  const nodeMap = new Map();
  const childrenByParent = new Map();

  nodes.forEach((n) => {
    const id = String(n._id);
    nodeMap.set(id, n);
    childrenByParent.set(id, []);
  });

  const roots = [];
  nodes.forEach((n) => {
    const id = String(n._id);
    const parentKey = n.parentId ? String(n.parentId) : null;
    if (!parentKey || !nodeMap.has(parentKey)) {
      roots.push(id);
    } else {
      childrenByParent.get(parentKey).push(id);
    }
  });

  // Sort children deterministically by branchIndex then createdAt
  childrenByParent.forEach((childIds) => {
    childIds.sort((aId, bId) => {
      const a = nodeMap.get(aId);
      const b = nodeMap.get(bId);
      const diff = (a?.branchIndex || 0) - (b?.branchIndex || 0);
      if (diff !== 0) return diff;
      return new Date(a?.createdAt || 0) - new Date(b?.createdAt || 0);
    });
  });

  const getAncestors = (targetId) => {
    const chain = new Set();
    let cur = nodeMap.get(String(targetId));
    let guard = 0;
    while (cur && guard < 100) {
      chain.add(String(cur._id));
      cur = cur.parentId ? nodeMap.get(String(cur.parentId)) : null;
      guard += 1;
    }
    return chain;
  };

  return { nodeMap, childrenByParent, roots, getAncestors };
};

/**
 * Compute Minimal Cut Sets (MCS) from active (non-disproven) causal tree & AND/OR gates.
 */
export const computeMinimalCutSets = (nodes = []) => {
  const { nodeMap, childrenByParent, roots } = buildCausalTree(nodes);
  if (roots.length === 0) {
    return { cutSets: [], singlePointCount: 0, multiEventCount: 0 };
  }

  const MAX_SETS = 32;
  const evalNode = (id, visited) => {
    const node = nodeMap.get(id);
    if (!node || node.status === 'Disproven' || visited.has(id)) return [];

    const nextVisited = new Set(visited);
    nextVisited.add(id);

    const activeKids = (childrenByParent.get(id) || []).filter(
      (kId) => nodeMap.get(kId)?.status !== 'Disproven'
    );
    if (activeKids.length === 0) {
      return [[id]];
    }

    const childSetsList = activeKids
      .map((kId) => evalNode(kId, nextVisited))
      .filter((sets) => sets.length > 0);

    if (childSetsList.length === 0) {
      return [[id]];
    }

    if (node.ftaGateType === 'AND' && activeKids.length >= 2) {
      let acc = childSetsList[0];
      for (let i = 1; i < childSetsList.length; i += 1) {
        const nextAcc = [];
        for (const left of acc) {
          for (const right of childSetsList[i]) {
            const merged = Array.from(new Set([...left, ...right]));
            nextAcc.push(merged);
            if (nextAcc.length >= MAX_SETS) break;
          }
          if (nextAcc.length >= MAX_SETS) break;
        }
        acc = nextAcc;
      }
      return acc;
    }

    return childSetsList.flat().slice(0, MAX_SETS);
  };

  const rawSets = roots.flatMap((rId) => evalNode(rId, new Set()));

  // Deduplicate and minimize (remove strict supersets)
  const unique = [];
  const seenKeys = new Set();
  rawSets.forEach((arr) => {
    const sorted = Array.from(new Set(arr)).sort();
    const key = sorted.join('|');
    if (sorted.length > 0 && !seenKeys.has(key)) {
      seenKeys.add(key);
      unique.push(sorted);
    }
  });

  unique.sort((a, b) => a.length - b.length);
  const minimal = unique.filter((candidate, idx) => {
    const candSet = new Set(candidate);
    return !unique.some((other, oIdx) => {
      if (oIdx === idx || other.length >= candidate.length) return false;
      return other.every((el) => candSet.has(el));
    });
  });

  const cutSets = minimal.map((ids, idx) => ({
    id: `cs_${idx}`,
    ids,
    nodes: ids.map((id) => nodeMap.get(id)).filter(Boolean),
    isSinglePoint: ids.length === 1
  }));

  const singlePointCount = cutSets.filter((c) => c.isSinglePoint).length;
  return {
    cutSets,
    singlePointCount,
    multiEventCount: cutSets.length - singlePointCount
  };
};

export const extractFailedBarriers = (incident) => {
  const list = Array.isArray(incident?.barrierAnalysis) ? incident.barrierAnalysis : [];
  return list.filter(
    (b) => b.status === 'Failed / Degraded' || b.status === 'Bypassed / Defeated' || b.status === 'Missing / Not Installed'
  );
};

/**
 * Resolve a causal category for Fishbone / Radar even when legacy nodes have api754Category = "".
 */
export const resolveSmartPsmCategory = (node) => {
  if (node?.api754Category && String(node.api754Category).trim()) {
    return { category: node.api754Category.trim(), inferred: false };
  }
  const text = `${node?.statement || ''} ${node?.notes || ''}`.toLowerCase();
  if (/(pump|valve|seal|pipe|flange|vessel|motor|leak|damage|equip|instrument|sensor|pr[vd]|sis)/.test(text)) {
    return { category: 'Equipment Reliability', inferred: true };
  }
  if (/(moc|pssr|bypass|change|management system|procedure|sop|leave|approval|permit|loto|policy)/.test(text)) {
    return { category: 'Procedures & Mgmt System', inferred: true };
  }
  if (/(human|operator|cleaner|shift|fatigue|handover|log|training|communication|worker)/.test(text)) {
    return { category: 'Human Performance & Ops', inferred: true };
  }
  if (/(floor|spill|oil|clean|environment|weather|temp|pressure|alarm|limit|operating)/.test(text)) {
    return { category: 'Work Env. & Operating Limits', inferred: true };
  }
  return { category: 'Immediate / Uncategorized', inferred: true };
};

export const mapToClassic6M = (category = '') => {
  const c = category.toLowerCase();
  if (c.includes('equipment') || c.includes('inspection') || c.includes('design')) return 'Machine (Equipment)';
  if (c.includes('procedure') || c.includes('safe work') || c.includes('moc') || c.includes('mgmt')) return 'Method (Procedures)';
  if (c.includes('human') || c.includes('communication')) return 'Man (Human Factors)';
  if (c.includes('limit') || c.includes('alarm') || c.includes('measurement')) return 'Measurement (Limits/Alarms)';
  if (c.includes('material') || c.includes('chemical')) return 'Material (Process)';
  return 'Mother Nature (Environment)';
};

const serializeSvgElement = (svgEl) => {
  if (!svgEl) return null;
  const cloned = svgEl.cloneNode(true);
  cloned.querySelectorAll('.rca-diagram-no-export').forEach((el) => el.remove());
  const serializer = new XMLSerializer();
  let source = serializer.serializeToString(cloned);
  if (!source.match(/^<svg[^>]+xmlns=/)) {
    source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return source;
};

export const downloadSvgDiagram = (svgEl, filePrefix) => {
  const svgString = serializeSvgElement(svgEl);
  if (!svgString) return;
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filePrefix}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const downloadPngDiagram = (svgEl, width, height, filePrefix, onStart, onDone) => {
  const svgString = serializeSvgElement(svgEl);
  if (!svgString) return;
  if (onStart) onStart();

  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();

  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);

    canvas.toBlob((pngBlob) => {
      if (pngBlob) {
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${filePrefix}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(pngUrl);
      }
      if (onDone) onDone();
    }, 'image/png');
  };

  img.onerror = () => {
    URL.revokeObjectURL(url);
    if (onDone) onDone();
  };

  img.src = url;
};

export const printSvgDiagram = (svgEl, title) => {
  const svgString = serializeSvgElement(svgEl);
  if (!svgString) return;
  const win = window.open('', '_blank', 'width=1180,height=820');
  if (!win) return;
  win.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        <style>
          body { margin: 20px; font-family: "Segoe UI", Arial, sans-serif; background: #ffffff; }
          svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
          @media print { body { margin: 0; } }
        </style>
      </head>
      <body>
        ${svgString}
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `);
  win.document.close();
};
