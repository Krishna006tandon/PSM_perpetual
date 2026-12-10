import React, { useMemo, useRef, useState } from 'react';
import {
  buildCausalTree,
  downloadPngDiagram,
  downloadSvgDiagram,
  extractFailedBarriers,
  getRcaNodeAccent,
  printSvgDiagram,
  resolveSmartPsmCategory,
  wrapSvgText
} from '../utils/rcaDiagramHelpers';

export default function RadialCausalRadar({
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
  const [radarMode, setRadarMode] = useState('depth'); // 'depth' | 'category'
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [showBarriers, setShowBarriers] = useState(true);
  const [exporting, setExporting] = useState(false);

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

  const highlightedSet = useMemo(() => {
    if (!selectedId) return new Set();
    return tree.getAncestors(selectedId);
  }, [selectedId, tree]);

  const anchorNode = useMemo(
    () => nodes.find((n) => !n.parentId || n.whyLevel === 0) || nodes[0],
    [nodes]
  );

  const layout = useMemo(() => {
    const items = [];
    const causeNodes = nodes.filter((n) => n.parentId && n.whyLevel > 0);

    causeNodes.forEach((n) => {
      const smart = resolveSmartPsmCategory(n);
      const ringTier = n.whyLevel <= 2 ? 1 : n.whyLevel <= 4 && !n.isRootCause ? 2 : 3;
      items.push({
        type: 'node',
        id: String(n._id),
        label: n.statement,
        category: smart.category,
        ringTier,
        raw: n
      });
    });

    if (showBarriers) {
      failedBarriers.forEach((b, idx) => {
        items.push({
          type: 'barrier',
          id: `barrier_${b._id || idx}`,
          label: b.layerName,
          category: 'Stage 3C Barrier',
          ringTier: 3,
          raw: b
        });
      });
    }

    // Balance items across Left and Right hemispheres
    const leftItems = [];
    const rightItems = [];
    if (radarMode === 'category') {
      const catGroups = new Map();
      items.forEach((it) => {
        if (!catGroups.has(it.category)) catGroups.set(it.category, []);
        catGroups.get(it.category).push(it);
      });
      let leftCount = 0;
      let rightCount = 0;
      Array.from(catGroups.values()).forEach((group) => {
        if (leftCount <= rightCount) {
          leftItems.push(...group);
          leftCount += group.length;
        } else {
          rightItems.push(...group);
          rightCount += group.length;
        }
      });
    } else {
      items.forEach((it, idx) => {
        if (idx % 2 === 0) leftItems.push(it);
        else rightItems.push(it);
      });
    }

    const maxSide = Math.max(leftItems.length, rightItems.length, 3);
    const r3 = Math.max(250, maxSide * 30 + 28);
    const r2 = Math.round(r3 * 0.67);
    const r1 = Math.round(r3 * 0.37);
    const radii = { 1: r1, 2: r2, 3: r3 };

    const cardW = 204;
    const cardH = 44;
    const width = Math.max(1060, r3 * 2 + cardW * 2 + 160);
    const headerH = 92;
    const cy = headerH + r3 + 48;
    const height = cy + r3 + 64;
    const cx = width / 2;

    const placeSide = (list, side) => {
      if (list.length === 0) return [];
      const usableHalf = r3 - 26;
      const topY = cy - usableHalf;
      const botY = cy + usableHalf;
      const step = list.length === 1 ? 0 : (botY - topY) / (list.length - 1);

      return list.map((item, idx) => {
        const y = list.length === 1 ? cy : topY + idx * step;
        const ringR = radii[item.ringTier];
        const clampedDy = Math.max(-(ringR - 14), Math.min(ringR - 14, y - cy));
        const dx = Math.sqrt(Math.max(1, ringR * ringR - clampedDy * clampedDy));
        const dotX = side === 'left' ? cx - dx : cx + dx;
        const dotY = cy + clampedDy;

        const cardX = side === 'left' ? cx - r3 - 34 - cardW : cx + r3 + 34;
        const cardY = y - cardH / 2;
        const cardEdgeX = side === 'left' ? cardX + cardW : cardX;

        return {
          ...item,
          side,
          dotX,
          dotY,
          cardX,
          cardY,
          cardW,
          cardH,
          cardEdgeX,
          cardMidY: y
        };
      });
    };

    return {
      width,
      height,
      cx,
      cy,
      r1,
      r2,
      r3,
      placed: [...placeSide(leftItems, 'left'), ...placeSide(rightItems, 'right')]
    };
  }, [nodes, failedBarriers, showBarriers, radarMode]);

  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();
    const targetParent = quickAdd.parentNode || anchorNode;
    if (!quickAdd.statement.trim() || !onAddChildNode || !targetParent) return;
    setSubmittingAdd(true);
    try {
      await onAddChildNode(targetParent._id, {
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
  const coreTitle = anchorNode?.statement || incident?.title || 'Incident';
  const coreLines = wrapSvgText(coreTitle, 16, 2);
  const rootCount = nodes.filter((n) => n.isRootCause || (n.rootCauseType && n.rootCauseType !== 'None')).length;
  const filePrefix = `${incident?.incidentNumber || 'Incident'}_Radial_Causal_Radar`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: '#f8fafc', position: 'relative' }}>
      {/* Toolbar */}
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
          <span style={{ fontSize: '0.78rem', fontWeight: '800', color: '#475569' }}>Radar Mode:</span>
          <button type="button" className={`rca-filter-pill ${radarMode === 'depth' ? 'active' : ''}`} onClick={() => setRadarMode('depth')}>
            🎯 Depth Rings
          </button>
          <button type="button" className={`rca-filter-pill ${radarMode === 'category' ? 'active' : ''}`} onClick={() => setRadarMode('category')}>
            🏷️ PSM Sectors
          </button>

          <button
            type="button"
            className={`rca-filter-pill ${showBarriers ? 'active' : ''}`}
            onClick={() => setShowBarriers((v) => !v)}
          >
            🛡️ Failed Barriers ({failedBarriers.length})
          </button>

          <span style={{ marginLeft: '6px', fontSize: '0.78rem', fontWeight: '800', color: '#475569' }}>Zoom:</span>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}>−</button>
          <span style={{ fontSize: '0.78rem', fontWeight: '700', minWidth: '42px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))}>+</button>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom(1)}>Reset</button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="rca-btn-secondary" onClick={() => downloadSvgDiagram(svgRef.current, filePrefix)}>⬇ SVG</button>
          <button
            type="button"
            className="rca-btn-save"
            disabled={exporting}
            onClick={() => downloadPngDiagram(svgRef.current, layout.width, layout.height, filePrefix, () => setExporting(true), () => setExporting(false))}
          >
            {exporting ? 'Exporting...' : '🖼️ Download PNG'}
          </button>
          <button type="button" className="rca-btn-secondary" onClick={() => printSvgDiagram(svgRef.current, filePrefix)}>🖨️ Print / PDF</button>
        </div>
      </div>

      {/* Info Banner */}
      <div
        style={{
          padding: '6px 22px',
          background: '#fff7ed',
          borderBottom: '1px solid #fed7aa',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          fontSize: '0.76rem',
          color: '#9a3412'
        }}
      >
        <span>
          🎯 <strong>Radial Causal Radar:</strong> Concentric depth view from <strong>Incident Core</strong> → <strong>Immediate (L1–L2)</strong> → <strong>Intermediate (L3–L4)</strong> → <strong>Deep / Root Causes (L5+)</strong>.
        </span>
        <span style={{ color: '#64748b', fontSize: '0.73rem' }}>
          Click any spoke card to highlight its causal chain
        </span>
      </div>

      {/* Canvas */}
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
              <pattern id="rad-dotgrid" width="18" height="18" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="#cbd5e1" opacity="0.45" />
              </pattern>
              <filter id="rad-shadow" x="-15%" y="-15%" width="130%" height="140%">
                <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0f172a" floodOpacity="0.08" />
              </filter>
            </defs>

            <rect x="0" y="0" width={layout.width} height={layout.height} fill="#ffffff" rx="14" />
            <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#rad-dotgrid)" rx="14" />

            {/* Embedded Header */}
            <rect x="20" y="16" width={layout.width - 40} height="64" rx="12" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="38" y="40" fontSize="15" fontWeight="800" fill="#0f172a">
              {`${incident?.incidentNumber || 'INC'} — Radial Causal Radar`}
            </text>
            <text x="38" y="60" fontSize="11.5" fontWeight="600" fill="#475569">
              {`${String(incident?.title || 'Incident Investigation').slice(0, 82)}   |   Zone: ${incident?.plantZone || 'N/A'}   |   Root Causes: ${rootCount}`}
            </text>

            {/* Concentric Depth Rings */}
            {[
              { r: layout.r3, label: 'DEEP / ROOT CAUSES (L5+)', color: '#fecaca' },
              { r: layout.r2, label: 'INTERMEDIATE (L3–L4)', color: '#bae6fd' },
              { r: layout.r1, label: 'IMMEDIATE (L1–L2)', color: '#c7d2fe' }
            ].map((ring) => (
              <g key={ring.label}>
                <circle
                  cx={layout.cx}
                  cy={layout.cy}
                  r={ring.r}
                  fill="none"
                  stroke={ring.color}
                  strokeWidth="1.8"
                  strokeDasharray="6 5"
                />
                <text
                  x={layout.cx}
                  y={layout.cy - ring.r - 7}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="800"
                  fill="#64748b"
                >
                  {ring.label}
                </text>
              </g>
            ))}

            {/* Spokes & Cards */}
            {layout.placed.map((item) => {
              const isBarrier = item.type === 'barrier';
              const palette = isBarrier
                ? { accent: '#dc2626', softBg: '#fef2f2', border: '#fca5a5', badge: 'FAILED BARRIER', isRootCause: false }
                : getRcaNodeAccent(item.raw);
              const isTrace = highlightedSet.size === 0 || highlightedSet.has(item.id);
              const isSelected = selectedId === item.id;

              return (
                <g
                  key={item.id}
                  style={{ cursor: 'pointer', opacity: isTrace ? 1 : 0.24 }}
                  onClick={() => {
                    if (!isBarrier) setSelectedId((prev) => (prev === item.id ? null : item.id));
                  }}
                >
                  <line
                    x1={layout.cx}
                    y1={layout.cy}
                    x2={item.dotX}
                    y2={item.dotY}
                    stroke={palette.accent}
                    strokeWidth={isSelected ? 2.6 : 1.6}
                    opacity="0.55"
                    strokeDasharray={isBarrier ? '4 3' : undefined}
                  />
                  <path
                    d={`M ${item.dotX} ${item.dotY} C ${(item.dotX + item.cardEdgeX) / 2} ${item.dotY}, ${(item.dotX + item.cardEdgeX) / 2} ${item.cardMidY}, ${item.cardEdgeX} ${item.cardMidY}`}
                    fill="none"
                    stroke={palette.accent}
                    strokeWidth={isSelected ? 2.4 : 1.6}
                  />
                  <circle cx={item.dotX} cy={item.dotY} r="5.2" fill={palette.accent} stroke="#ffffff" strokeWidth="1.5" />

                  <g filter="url(#rad-shadow)">
                    <rect
                      x={item.cardX}
                      y={item.cardY}
                      width={item.cardW}
                      height={item.cardH}
                      rx="10"
                      fill="#ffffff"
                      stroke={isSelected ? '#2563eb' : palette.border}
                      strokeWidth={isSelected ? 2.5 : palette.isRootCause ? 2 : 1.2}
                    />
                    <rect
                      x={item.cardX}
                      y={item.cardY}
                      width={item.cardW}
                      height={item.cardH}
                      rx="10"
                      fill={palette.softBg}
                      opacity="0.6"
                    />
                    <rect x={item.cardX + 5} y={item.cardY + 7} width="4" height={item.cardH - 14} rx="2" fill={palette.accent} />
                    <text x={item.cardX + 15} y={item.cardY + 16} fontSize="8.8" fontWeight="800" fill={palette.accent}>
                      {`${palette.badge} · ${item.category.slice(0, 18)}`}
                    </text>
                    <text x={item.cardX + 15} y={item.cardY + 32} fontSize="10.8" fontWeight="700" fill="#0f172a">
                      {item.label.length > 24 ? `${item.label.slice(0, 23)}…` : item.label}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Center Incident Core Orb */}
            <g filter="url(#rad-shadow)" style={{ cursor: 'pointer' }} onClick={() => setSelectedId(null)}>
              <circle cx={layout.cx} cy={layout.cy} r="58" fill="#ffffff" stroke="#1e3a8a" strokeWidth="3" />
              <circle cx={layout.cx} cy={layout.cy} r="52" fill="#eff6ff" />
              <text x={layout.cx} y={layout.cy - 20} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#1e3a8a">
                {incident?.incidentNumber || 'INCIDENT'}
              </text>
              {coreLines.map((ln, idx) => (
                <text
                  key={idx}
                  x={layout.cx}
                  y={layout.cy + (coreLines.length === 1 ? 2 : idx === 0 ? -3 : 12)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="800"
                  fill="#0f172a"
                >
                  {ln}
                </text>
              ))}
              <text x={layout.cx} y={layout.cy + 30} textAnchor="middle" fontSize="9" fontWeight="700" fill="#475569">
                {`${nodes.length} Nodes · ${rootCount} RC`}
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* Bottom Selected Inspector */}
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
              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>Status: {selectedNode.status}</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {onUpdateNode && (
                <select
                  className="rca-select"
                  style={{ width: 'auto', minWidth: '122px', padding: '5px 8px', fontSize: '0.78rem' }}
                  value={selectedNode.status || 'Exploring'}
                  onChange={(e) => onUpdateNode(selectedNode._id, { status: e.target.value })}
                >
                  <option value="Exploring">🔍 Exploring</option>
                  <option value="Validated">✅ Validated</option>
                  <option value="Disproven">❌ Disproven</option>
                  <option value="Inconclusive">❓ Inconclusive</option>
                </select>
              )}
              {onAddChildNode && (
                <button
                  type="button"
                  className="rca-btn-secondary"
                  onClick={() =>
                    setQuickAdd({
                      open: true,
                      parentNode: selectedNode,
                      statement: '',
                      status: 'Exploring',
                      api754Category: selectedNode.api754Category || ''
                    })
                  }
                >
                  ➕ Sub-Cause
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
            Click any radial card to highlight its causal path back to <strong>{incident?.incidentNumber || 'the incident core'}</strong>.
          </div>
        )}
      </div>

      {/* Quick Add Sub-Cause Modal */}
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
              maxWidth: '450px',
              padding: '20px',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)'
            }}
          >
            <h4 style={{ margin: '0 0 6px 0', fontSize: '1rem', fontWeight: '800', color: '#0f172a' }}>
              🎯 Add Sub-Cause under "{String(quickAdd.parentNode?.statement || '').slice(0, 38)}"
            </h4>
            <div className="rca-field-group">
              <label className="rca-field-label">Cause Statement *</label>
              <textarea
                className="rca-textarea"
                rows={3}
                autoFocus
                placeholder="Describe the deeper contributing cause..."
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
                {submittingAdd ? 'Saving...' : 'Add to Radar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
