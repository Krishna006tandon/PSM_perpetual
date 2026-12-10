import React, { useMemo, useRef, useState } from 'react';
import {
  buildCausalTree,
  computeMinimalCutSets,
  downloadPngDiagram,
  downloadSvgDiagram,
  extractFailedBarriers,
  getRcaNodeAccent,
  printSvgDiagram,
  wrapSvgText
} from '../utils/rcaDiagramHelpers';

const CARD_W = 196;
const CARD_H = 68;
const CIRCLE_R = 42;
const GATE_W = 48;
const GATE_H = 38;
const HEADER_H = 92;

const resolveFtaShape = (node, hasChildren) => {
  if (node.ftaNodeType && node.ftaNodeType !== 'auto') {
    return node.ftaNodeType;
  }
  if (!node.parentId || node.whyLevel === 0) return 'top_event';
  if (hasChildren) return 'intermediate';
  if (node.isRootCause || (node.rootCauseType && node.rootCauseType !== 'None') || node.status === 'Validated') {
    return 'basic_event';
  }
  return 'undeveloped';
};

export default function FaultTreeDiagram({
  incident,
  nodes = [],
  causalFactors = [],
  onAddChildNode,
  onUpdateNode,
  onDeleteNode,
  onSelectNodeAndEdit,
  onCreateCapaFromNode
}) {
  const svgRef = useRef(null);
  const [orientation, setOrientation] = useState('LR'); // 'LR' | 'TB'
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [showCutSets, setShowCutSets] = useState(false);
  const [activeCutSetId, setActiveCutSetId] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [togglingGateId, setTogglingGateId] = useState(null);

  const [quickAdd, setQuickAdd] = useState({
    open: false,
    parentNode: null,
    statement: '',
    status: 'Exploring',
    api754Category: ''
  });
  const [submittingAdd, setSubmittingAdd] = useState(false);

  const tree = useMemo(() => buildCausalTree(nodes), [nodes]);
  const failedBarriers = useMemo(() => extractFailedBarriers(incident), [incident]);
  const mcs = useMemo(() => computeMinimalCutSets(nodes), [nodes]);

  const activeCutSet = useMemo(
    () => mcs.cutSets.find((cs) => cs.id === activeCutSetId) || null,
    [mcs.cutSets, activeCutSetId]
  );

  const highlightedSet = useMemo(() => {
    if (activeCutSet) {
      const union = new Set();
      activeCutSet.ids.forEach((id) => {
        tree.getAncestors(id).forEach((anc) => union.add(anc));
      });
      return union;
    }
    if (!selectedId) return new Set();
    return tree.getAncestors(selectedId);
  }, [selectedId, activeCutSet, tree]);

  const layout = useMemo(() => {
    const { nodeMap, childrenByParent, roots } = tree;
    if (roots.length === 0) {
      return { placedNodes: [], gates: [], edges: [], width: 900, height: 420 };
    }

    const placedNodes = [];
    const gates = [];
    const edges = [];
    const spanCache = new Map();

    const getLeafSpan = (id) => {
      if (spanCache.has(id)) return spanCache.get(id);
      const kids = childrenByParent.get(id) || [];
      if (kids.length === 0) {
        const base = orientation === 'LR' ? 112 : 228;
        spanCache.set(id, base);
        return base;
      }
      const total = kids.reduce((acc, k) => acc + getLeafSpan(k), 0) + Math.max(0, kids.length - 1) * 20;
      const finalSpan = Math.max(total, orientation === 'LR' ? 112 : 228);
      spanCache.set(id, finalSpan);
      return finalSpan;
    };

    const showGateFor = (node, kids) => kids.length >= 2 || (kids.length >= 1 && node.ftaGateType === 'AND');

    if (orientation === 'LR') {
      const colStep = 248;
      const placeLR = (id, depthX, startY) => {
        const raw = nodeMap.get(id);
        const kids = childrenByParent.get(id) || [];
        const hasGate = showGateFor(raw, kids);
        const shape = resolveFtaShape(raw, kids.length > 0);
        const span = getLeafSpan(id);

        const x = 52 + depthX;
        let centerY = startY + span / 2;

        if (kids.length > 0) {
          const nextDepthX = depthX + (hasGate ? colStep + 68 : colStep);
          let cursorY = startY;
          const childCenters = [];
          kids.forEach((kidId) => {
            const kidSpan = getLeafSpan(kidId);
            const kidPlaced = placeLR(kidId, nextDepthX, cursorY);
            childCenters.push(kidPlaced.cy);
            cursorY += kidSpan + 20;
          });
          centerY = (childCenters[0] + childCenters[childCenters.length - 1]) / 2;

          if (hasGate) {
            const gateId = `gate_${id}`;
            const gx = x + CARD_W + 44;
            gates.push({
              id: gateId,
              parentNodeId: id,
              gateType: raw.ftaGateType === 'AND' ? 'AND' : 'OR',
              cx: gx,
              cy: centerY
            });
            edges.push({ id: `e_${id}_${gateId}`, fromType: 'node', fromId: id, toType: 'gate', toId: gateId, ownerId: id });
            kids.forEach((kidId) => {
              edges.push({ id: `e_${gateId}_${kidId}`, fromType: 'gate', fromId: gateId, toType: 'node', toId: kidId, ownerId: kidId });
            });
          } else {
            kids.forEach((kidId) => {
              edges.push({ id: `e_${id}_${kidId}`, fromType: 'node', fromId: id, toType: 'node', toId: kidId, ownerId: kidId });
            });
          }
        }

        const placed = {
          id,
          raw,
          shape,
          hasChildren: kids.length > 0,
          cx: x + CARD_W / 2,
          cy: centerY,
          x,
          y: centerY - CARD_H / 2,
          w: CARD_W,
          h: CARD_H
        };
        placedNodes.push(placed);
        return placed;
      };

      let cursorRootY = HEADER_H + 26;
      roots.forEach((rId) => {
        const s = getLeafSpan(rId);
        placeLR(rId, 0, cursorRootY);
        cursorRootY += s + 32;
      });
    } else {
      // Top-Down FTA layout
      const rowStep = 122;
      const placeTB = (id, depthY, startX) => {
        const raw = nodeMap.get(id);
        const kids = childrenByParent.get(id) || [];
        const hasGate = showGateFor(raw, kids);
        const shape = resolveFtaShape(raw, kids.length > 0);
        const span = getLeafSpan(id);

        const y = HEADER_H + 28 + depthY;
        let centerX = startX + span / 2;

        if (kids.length > 0) {
          const nextDepthY = depthY + (hasGate ? rowStep + 56 : rowStep);
          let cursorX = startX;
          const childCenters = [];
          kids.forEach((kidId) => {
            const kidSpan = getLeafSpan(kidId);
            const kidPlaced = placeTB(kidId, nextDepthY, cursorX);
            childCenters.push(kidPlaced.cx);
            cursorX += kidSpan + 20;
          });
          centerX = (childCenters[0] + childCenters[childCenters.length - 1]) / 2;

          if (hasGate) {
            const gateId = `gate_${id}`;
            const gy = y + CARD_H + 34;
            gates.push({
              id: gateId,
              parentNodeId: id,
              gateType: raw.ftaGateType === 'AND' ? 'AND' : 'OR',
              cx: centerX,
              cy: gy
            });
            edges.push({ id: `e_${id}_${gateId}`, fromType: 'node', fromId: id, toType: 'gate', toId: gateId, ownerId: id });
            kids.forEach((kidId) => {
              edges.push({ id: `e_${gateId}_${kidId}`, fromType: 'gate', fromId: gateId, toType: 'node', toId: kidId, ownerId: kidId });
            });
          } else {
            kids.forEach((kidId) => {
              edges.push({ id: `e_${id}_${kidId}`, fromType: 'node', fromId: id, toType: 'node', toId: kidId, ownerId: kidId });
            });
          }
        }

        const placed = {
          id,
          raw,
          shape,
          hasChildren: kids.length > 0,
          cx: centerX,
          cy: y + CARD_H / 2,
          x: centerX - CARD_W / 2,
          y,
          w: CARD_W,
          h: CARD_H
        };
        placedNodes.push(placed);
        return placed;
      };

      let cursorRootX = 48;
      roots.forEach((rId) => {
        const s = getLeafSpan(rId);
        placeTB(rId, 0, cursorRootX);
        cursorRootX += s + 36;
      });
    }

    const barrierStripH = failedBarriers.length > 0 ? 78 : 0;
    const maxRight = Math.max(...placedNodes.map((n) => n.x + n.w), 880);
    const maxBottom = Math.max(...placedNodes.map((n) => n.cy + CIRCLE_R + 24), 340);

    return {
      placedNodes,
      gates,
      edges,
      nodePosMap: new Map(placedNodes.map((p) => [p.id, p])),
      gatePosMap: new Map(gates.map((g) => [g.id, g])),
      width: maxRight + 56,
      height: maxBottom + barrierStripH + 40,
      barrierStripY: maxBottom + 18
    };
  }, [tree, orientation, failedBarriers.length]);

  const handleToggleGate = async (gate) => {
    if (!onUpdateNode || togglingGateId) return;
    const nextGate = gate.gateType === 'AND' ? 'OR' : 'AND';
    setTogglingGateId(gate.parentNodeId);
    try {
      await onUpdateNode(gate.parentNodeId, { ftaGateType: nextGate });
    } catch (err) {
      // Error banner handled by workspace modal
    } finally {
      setTogglingGateId(null);
    }
  };

  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();
    if (!quickAdd.statement.trim() || !onAddChildNode) return;
    setSubmittingAdd(true);
    try {
      await onAddChildNode(quickAdd.parentNode?._id, {
        statement: quickAdd.statement.trim(),
        status: quickAdd.status,
        api754Category: quickAdd.api754Category,
        isRootCause: false,
        rootCauseType: 'None'
      });
      setQuickAdd({ open: false, parentNode: null, statement: '', status: 'Exploring', api754Category: '' });
    } finally {
      setSubmittingAdd(false);
    }
  };

  const selectedNode = selectedId ? tree.nodeMap.get(String(selectedId)) : null;
  const selectedChildren = selectedId ? tree.childrenByParent.get(String(selectedId)) || [] : [];
  const filePrefix = `${incident?.incidentNumber || 'Incident'}_FTA_Diagram`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: '#f8fafc', position: 'relative' }}>
      {/* Modern Toolbar */}
      <div
        style={{
          padding: '10px 22px',
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: '800', color: '#475569' }}>FTA Flow:</span>
          <button
            type="button"
            className={`rca-filter-pill ${orientation === 'LR' ? 'active' : ''}`}
            onClick={() => setOrientation('LR')}
          >
            → Left-to-Right
          </button>
          <button
            type="button"
            className={`rca-filter-pill ${orientation === 'TB' ? 'active' : ''}`}
            onClick={() => setOrientation('TB')}
          >
            ↓ Top-Down Tree
          </button>

          <span style={{ marginLeft: '6px', fontSize: '0.78rem', fontWeight: '800', color: '#475569' }}>Zoom:</span>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}>−</button>
          <span style={{ fontSize: '0.78rem', fontWeight: '700', minWidth: '42px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}>+</button>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom(1)}>Reset</button>

          <button
            type="button"
            className={`rca-filter-pill ${showCutSets ? 'active' : ''}`}
            onClick={() => {
              setShowCutSets((v) => !v);
              if (showCutSets) setActiveCutSetId(null);
            }}
            title="Inspect Minimal Cut Sets (AND/OR failure combinations)"
          >
            🔬 Cut Sets ({mcs.cutSets.length})
          </button>

          <button
            type="button"
            className="rca-filter-pill"
            style={{ background: '#2563eb', color: '#ffffff', borderColor: '#1d4ed8', fontWeight: '800', marginLeft: '4px' }}
            onClick={() => {
              const targetParent = selectedNode || nodes.find((n) => !n.parentId || n.whyLevel === 0) || nodes[0];
              setQuickAdd({ open: true, parentNode: targetParent, statement: '', status: 'Exploring', api754Category: '' });
            }}
          >
            ➕ Add Fault Event
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="rca-btn-secondary" onClick={() => downloadSvgDiagram(svgRef.current, filePrefix)}>
            ⬇ SVG
          </button>
          <button
            type="button"
            className="rca-btn-save"
            disabled={exporting}
            onClick={() => downloadPngDiagram(svgRef.current, layout.width, layout.height, filePrefix, () => setExporting(true), () => setExporting(false))}
          >
            {exporting ? 'Exporting...' : '🖼️ Download PNG'}
          </button>
          <button type="button" className="rca-btn-secondary" onClick={() => printSvgDiagram(svgRef.current, filePrefix)}>
            🖨️ Print / PDF
          </button>
        </div>
      </div>

      {/* Info Strip */}
      <div
        style={{
          padding: '6px 22px',
          background: '#f5f3ff',
          borderBottom: '1px solid #ddd6fe',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          fontSize: '0.76rem',
          color: '#4c1d95'
        }}
      >
        <span>
          ⚡ <strong>Modern Fault Tree Analysis (IEC 61025):</strong> Click any <strong>AND / OR Gate</strong> to toggle & save logic to DB. Click any event card to highlight its fault path.
        </span>
        <span style={{ color: '#475569', fontSize: '0.73rem', fontWeight: '700' }}>
          AND Gates: {layout.gates.filter((g) => g.gateType === 'AND').length} · OR Gates: {layout.gates.filter((g) => g.gateType === 'OR').length} · Basic Events: {layout.placedNodes.filter((n) => n.shape === 'basic_event').length} · Single-Point Failures: {mcs.singlePointCount}
        </span>
      </div>

      {/* Minimal Cut Sets Analyzer Bar */}
      {showCutSets && (
        <div
          style={{
            padding: '8px 22px',
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap'
          }}
        >
          <span style={{ fontSize: '0.76rem', fontWeight: '800', color: '#0f172a' }}>
            Minimal Cut Sets (Click to trace):
          </span>
          {mcs.cutSets.length === 0 ? (
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>No active fault combinations found.</span>
          ) : (
            mcs.cutSets.map((cs, idx) => (
              <button
                key={cs.id}
                type="button"
                className={`rca-filter-pill ${activeCutSetId === cs.id ? 'active' : ''}`}
                style={{
                  borderColor: cs.isSinglePoint ? '#fca5a5' : '#c4b5fd',
                  background: activeCutSetId === cs.id ? '#2563eb' : cs.isSinglePoint ? '#fef2f2' : '#f5f3ff',
                  color: activeCutSetId === cs.id ? '#ffffff' : cs.isSinglePoint ? '#991b1b' : '#5b21b6'
                }}
                onClick={() => {
                  setSelectedId(null);
                  setActiveCutSetId((prev) => (prev === cs.id ? null : cs.id));
                }}
              >
                {`CS #${idx + 1} (${cs.isSinglePoint ? 'Single Point' : `${cs.ids.length} AND`})`}
              </button>
            ))
          )}
          {activeCutSet && (
            <span style={{ fontSize: '0.75rem', color: '#334155', marginLeft: '4px' }}>
              → {activeCutSet.nodes.map((n) => n.statement).join('  AND  ')}
            </span>
          )}
        </div>
      )}

      {/* Dot-Grid Canvas */}
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '20px',
          backgroundImage: 'radial-gradient(#cbd5e1 1.1px, transparent 1.1px)',
          backgroundSize: '20px 20px'
        }}
      >
        <div
          style={{
            background: '#ffffff',
            borderRadius: '14px',
            boxShadow: '0 10px 32px rgba(15, 23, 42, 0.1)',
            border: '1px solid #cbd5e1',
            display: 'inline-block',
            margin: '0 auto'
          }}
        >
          <svg
            ref={svgRef}
            width={layout.width * zoom}
            height={layout.height * zoom}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            style={{ display: 'block', fontFamily: 'Segoe UI, Arial, sans-serif' }}
          >
            <defs>
              <pattern id="fta-dotgrid" width="18" height="18" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="#cbd5e1" opacity="0.45" />
              </pattern>
              <filter id="fta-shadow" x="-15%" y="-15%" width="130%" height="140%">
                <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0f172a" floodOpacity="0.08" />
              </filter>
            </defs>

            <rect x="0" y="0" width={layout.width} height={layout.height} fill="#ffffff" rx="14" />
            <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#fta-dotgrid)" rx="14" />

            {/* Embedded Header */}
            <rect x="20" y="16" width={layout.width - 40} height="64" rx="12" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="38" y="40" fontSize="15" fontWeight="800" fill="#0f172a">
              {`${incident?.incidentNumber || 'INC'} — Fault Tree Analysis (FTA)`}
            </text>
            <text x="38" y="60" fontSize="11.5" fontWeight="600" fill="#475569">
              {`${String(incident?.title || 'Incident Investigation').slice(0, 82)}   |   Zone: ${incident?.plantZone || 'N/A'}   |   Nodes: ${nodes.length}`}
            </text>

            {/* Curved Bezier Edges */}
            {layout.edges.map((edge) => {
              const fromObj = edge.fromType === 'gate' ? layout.gatePosMap.get(edge.fromId) : layout.nodePosMap.get(edge.fromId);
              const toObj = edge.toType === 'gate' ? layout.gatePosMap.get(edge.toId) : layout.nodePosMap.get(edge.toId);
              if (!fromObj || !toObj) return null;

              const isHighlighted = highlightedSet.size === 0 || highlightedSet.has(edge.ownerId);
              let d = '';
              if (orientation === 'LR') {
                const x1 = edge.fromType === 'gate' ? fromObj.cx + GATE_W / 2 : fromObj.x + fromObj.w;
                const y1 = fromObj.cy;
                const x2 = edge.toType === 'gate'
                  ? toObj.cx - GATE_W / 2
                  : (toObj.shape === 'basic_event' || toObj.shape === 'undeveloped' ? toObj.cx - CIRCLE_R : toObj.x);
                const y2 = toObj.cy;
                const mx = (x1 + x2) / 2;
                d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
              } else {
                const x1 = fromObj.cx;
                const y1 = edge.fromType === 'gate' ? fromObj.cy + GATE_H / 2 : fromObj.y + fromObj.h;
                const x2 = toObj.cx;
                const y2 = edge.toType === 'gate'
                  ? toObj.cy - GATE_H / 2
                  : (toObj.shape === 'basic_event' || toObj.shape === 'undeveloped' ? toObj.cy - CIRCLE_R : toObj.y);
                const my = (y1 + y2) / 2;
                d = `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
              }

              const activeTrace = highlightedSet.size > 0 && isHighlighted;
              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={activeTrace ? '#2563eb' : '#94a3b8'}
                  strokeWidth={activeTrace ? 2.8 : 1.8}
                  strokeDasharray={activeTrace ? '7 4' : undefined}
                  opacity={isHighlighted ? 1 : 0.22}
                />
              );
            })}

            {/* Logic Gate Shields (AND / OR) */}
            {layout.gates.map((gate) => {
              const isAnd = gate.gateType === 'AND';
              const gColor = isAnd ? '#7c3aed' : '#0284c7';
              const gBg = isAnd ? '#f5f3ff' : '#f0f9ff';
              const dim = highlightedSet.size > 0 && !highlightedSet.has(gate.parentNodeId);

              return (
                <g
                  key={gate.id}
                  transform={`translate(${gate.cx}, ${gate.cy})`}
                  style={{ cursor: 'pointer', opacity: dim ? 0.25 : 1 }}
                  filter="url(#fta-shadow)"
                  onClick={() => handleToggleGate(gate)}
                >
                  <title>Click to toggle AND / OR logic gate</title>
                  <rect
                    x={-GATE_W / 2}
                    y={-GATE_H / 2}
                    width={GATE_W}
                    height={GATE_H}
                    rx="12"
                    fill={gBg}
                    stroke={gColor}
                    strokeWidth="2.2"
                  />
                  <text x="0" y="-1" textAnchor="middle" fontSize="12" fontWeight="900" fill={gColor}>
                    {gate.gateType}
                  </text>
                  <text x="0" y="12" textAnchor="middle" fontSize="8" fontWeight="700" fill="#64748b">
                    GATE
                  </text>
                </g>
              );
            })}

            {/* Event Nodes (Top Event, Intermediate, Basic Circle, Undeveloped Diamond) */}
            {layout.placedNodes.map((node) => {
              const raw = node.raw;
              const palette = getRcaNodeAccent(raw);
              const isSelected = selectedId === node.id;
              const dim = highlightedSet.size > 0 && !highlightedSet.has(node.id);
              const lines = wrapSvgText(raw.statement, node.shape === 'basic_event' || node.shape === 'undeveloped' ? 14 : 23, 2);

              return (
                <g
                  key={node.id}
                  style={{ cursor: 'pointer', opacity: dim ? 0.24 : 1 }}
                  filter="url(#fta-shadow)"
                  onClick={() => {
                    setActiveCutSetId(null);
                    setSelectedId((prev) => (prev === node.id ? null : node.id));
                  }}
                >
                  {node.shape === 'basic_event' ? (
                    <g transform={`translate(${node.cx}, ${node.cy})`}>
                      <circle cx="0" cy="0" r={CIRCLE_R} fill="#ffffff" stroke={palette.accent} strokeWidth={isSelected ? 3.2 : 2.2} />
                      <circle cx="0" cy="0" r={CIRCLE_R - 5} fill={palette.softBg} />
                      <text x="0" y="-16" textAnchor="middle" fontSize="8.5" fontWeight="800" fill={palette.accent}>
                        {palette.badge}
                      </text>
                      {lines.map((ln, idx) => (
                        <text
                          key={idx}
                          x="0"
                          y={lines.length === 1 ? 4 : idx === 0 ? -1 : 13}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="700"
                          fill="#0f172a"
                        >
                          {ln}
                        </text>
                      ))}
                    </g>
                  ) : node.shape === 'undeveloped' ? (
                    <g transform={`translate(${node.cx}, ${node.cy})`}>
                      <polygon
                        points={`0,${-CIRCLE_R} ${CIRCLE_R + 14},0 0,${CIRCLE_R} ${-(CIRCLE_R + 14)},0`}
                        fill={palette.softBg}
                        stroke={palette.accent}
                        strokeWidth={isSelected ? 3 : 2}
                      />
                      <text x="0" y="-13" textAnchor="middle" fontSize="8" fontWeight="800" fill={palette.accent}>
                        EXPLORING
                      </text>
                      {lines.map((ln, idx) => (
                        <text
                          key={idx}
                          x="0"
                          y={lines.length === 1 ? 4 : idx === 0 ? 0 : 12}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="700"
                          fill="#0f172a"
                        >
                          {ln}
                        </text>
                      ))}
                    </g>
                  ) : (
                    <g transform={`translate(${node.x}, ${node.y})`}>
                      <rect
                        x="0"
                        y="0"
                        width={node.w}
                        height={node.h}
                        rx="11"
                        fill="#ffffff"
                        stroke={isSelected ? '#2563eb' : palette.border}
                        strokeWidth={isSelected ? 2.8 : 1.6}
                      />
                      <rect x="0" y="0" width={node.w} height={node.h} rx="11" fill={palette.softBg} opacity="0.65" />
                      <rect x="6" y="9" width="4.5" height={node.h - 18} rx="2.2" fill={palette.accent} />
                      <text x="18" y="20" fontSize="9.2" fontWeight="800" fill={palette.accent}>
                        {palette.badge}
                      </text>
                      <text x={node.w - 10} y="20" textAnchor="end" fontSize="9" fontWeight="700" fill="#64748b">
                        {raw.status}
                      </text>
                      {lines.map((ln, idx) => (
                        <text key={idx} x="18" y={38 + idx * 14} fontSize="11.5" fontWeight="700" fill="#0f172a">
                          {ln}
                        </text>
                      ))}
                    </g>
                  )}
                </g>
              );
            })}

            {/* Stage 3C Failed Barriers Strip */}
            {failedBarriers.length > 0 && (
              <g transform={`translate(20, ${layout.barrierStripY})`}>
                <rect
                  x="0"
                  y="0"
                  width={layout.width - 40}
                  height="64"
                  rx="10"
                  fill="#fef2f2"
                  stroke="#fca5a5"
                  strokeDasharray="5 3"
                />
                <text x="16" y="21" fontSize="10.5" fontWeight="800" fill="#991b1b">
                  🛡️ STAGE 3C FAILED / DEFEATED BARRIERS (LOPA CONTEXT)
                </text>
                {failedBarriers.slice(0, 3).map((b, idx) => (
                  <g key={b._id || idx} transform={`translate(${16 + idx * 280}, 30)`}>
                    <rect x="0" y="0" width="268" height="24" rx="6" fill="#ffffff" stroke="#fecaca" />
                    <text x="10" y="16" fontSize="10" fontWeight="700" fill="#b91c1c">
                      {`✕ ${String(b.layerName || 'Barrier').slice(0, 34)}`}
                    </text>
                  </g>
                ))}
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Bottom Selected Event Inspector */}
      <div
        style={{
          padding: '10px 22px',
          background: '#ffffff',
          borderTop: '1px solid #cbd5e1',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px'
        }}
      >
        {selectedNode ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span className="rca-metric-chip root">
                {selectedNode.rootCauseType && selectedNode.rootCauseType !== 'None'
                  ? selectedNode.rootCauseType
                  : `Why Level ${selectedNode.whyLevel}`}
              </span>
              <strong style={{ fontSize: '0.86rem', color: '#0f172a' }}>{selectedNode.statement}</strong>
              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                Status: {selectedNode.status}
                {selectedNode.api754Category ? ` · ${selectedNode.api754Category}` : ''}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {selectedNode.parentId && selectedNode.whyLevel > 0 && onUpdateNode && (
                <select
                  className="rca-select"
                  style={{ width: 'auto', minWidth: '160px', padding: '5px 8px', fontSize: '0.78rem' }}
                  value={selectedNode.ftaNodeType || 'auto'}
                  onChange={(e) => onUpdateNode(selectedNode._id, { ftaNodeType: e.target.value })}
                  title="Override FTA event symbol"
                >
                  <option value="auto">Symbol: Auto</option>
                  <option value="basic_event">Circle (Basic Event)</option>
                  <option value="undeveloped">Diamond (Undeveloped)</option>
                  <option value="intermediate">Rectangle (Intermediate)</option>
                </select>
              )}
              {selectedChildren.length >= 1 && onUpdateNode && (
                <button
                  type="button"
                  className="rca-btn-secondary"
                  disabled={Boolean(togglingGateId)}
                  onClick={() =>
                    onUpdateNode(selectedNode._id, {
                      ftaGateType: selectedNode.ftaGateType === 'AND' ? 'OR' : 'AND'
                    })
                  }
                >
                  🔁 Gate: {selectedNode.ftaGateType === 'AND' ? 'AND → OR' : 'OR → AND'}
                </button>
              )}
              {onAddChildNode && (
                <button
                  type="button"
                  className="rca-btn-secondary"
                  onClick={() =>
                    setQuickAdd({ open: true, parentNode: selectedNode, statement: '', status: 'Exploring', api754Category: '' })
                  }
                >
                  ➕ Add Sub-Cause
                </button>
              )}
              {onSelectNodeAndEdit && (
                <button type="button" className="rca-btn-save" onClick={() => onSelectNodeAndEdit(selectedNode._id)}>
                  ✏️ Edit in Chain
                </button>
              )}
              {onCreateCapaFromNode && (selectedNode.isRootCause || selectedNode.rootCauseType !== 'None') && (
                <button type="button" className="rca-btn-secondary" onClick={() => onCreateCapaFromNode(incident, selectedNode)}>
                  🛠️ Create CAPA
                </button>
              )}
              {selectedNode.parentId && selectedNode.whyLevel > 0 && onDeleteNode && (
                <button
                  type="button"
                  className="rca-btn-secondary"
                  style={{ color: '#b91c1c', borderColor: '#fca5a5' }}
                  onClick={() => {
                    if (window.confirm(`Delete "${selectedNode.statement}" and all nested causes below it?`)) {
                      onDeleteNode(selectedNode._id);
                      setSelectedId(null);
                    }
                  }}
                >
                  🗑️ Delete
                </button>
              )}
            </div>
          </>
        ) : (
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Click any Fault Tree event card to trace its path to the Top Event, toggle <strong>AND / OR</strong> gates, or add sub-causes.
          </div>
        )}
      </div>

      {/* Quick Add Fault Event Modal */}
      {quickAdd.open && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: '16px'
          }}
        >
          <form
            onSubmit={handleQuickAddSubmit}
            style={{
              background: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '460px',
              padding: '20px',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)'
            }}
          >
            <h4 style={{ margin: '0 0 6px 0', fontSize: '1rem', fontWeight: '800', color: '#0f172a' }}>
              ⚡ Add Fault Event under "{String(quickAdd.parentNode?.statement || '').slice(0, 42)}"
            </h4>
            <p style={{ margin: '0 0 12px 0', fontSize: '0.78rem', color: '#64748b' }}>
              Saves directly to the investigation's Why-Why & FTA database tree.
            </p>
            <div className="rca-field-group">
              <label className="rca-field-label">Cause / Fault Event Statement *</label>
              <textarea
                className="rca-textarea"
                rows={3}
                autoFocus
                placeholder="Describe the contributing fault or failure mode..."
                value={quickAdd.statement}
                onChange={(e) => setQuickAdd({ ...quickAdd, statement: e.target.value })}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div className="rca-field-group">
                <label className="rca-field-label">Status</label>
                <select
                  className="rca-select"
                  value={quickAdd.status}
                  onChange={(e) => setQuickAdd({ ...quickAdd, status: e.target.value })}
                >
                  <option value="Exploring">Exploring</option>
                  <option value="Validated">Validated</option>
                  <option value="Inconclusive">Inconclusive</option>
                  <option value="Disproven">Disproven</option>
                </select>
              </div>
              <div className="rca-field-group">
                <label className="rca-field-label">API RP 754 Category</label>
                <select
                  className="rca-select"
                  value={quickAdd.api754Category}
                  onChange={(e) => setQuickAdd({ ...quickAdd, api754Category: e.target.value })}
                >
                  <option value="">-- Optional --</option>
                  {causalFactors.map((cf) => (
                    <option key={cf.category} value={cf.category}>
                      {cf.category}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
              <button
                type="button"
                className="rca-btn-secondary"
                onClick={() => setQuickAdd({ open: false, parentNode: null, statement: '', status: 'Exploring', api754Category: '' })}
              >
                Cancel
              </button>
              <button type="submit" className="rca-btn-save" disabled={submittingAdd}>
                {submittingAdd ? 'Adding...' : 'Add Fault Event'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
