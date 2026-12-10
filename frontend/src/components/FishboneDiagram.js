import React, { useMemo, useRef, useState } from 'react';
import {
  downloadPngDiagram,
  downloadSvgDiagram,
  extractFailedBarriers,
  getRcaNodeAccent,
  mapToClassic6M,
  printSvgDiagram,
  resolveSmartPsmCategory,
  wrapSvgText
} from '../utils/rcaDiagramHelpers';

const RIB_PALETTE = ['#dc2626', '#d97706', '#0284c7', '#7c3aed', '#0d9488', '#db2777', '#2563eb', '#65a30d'];

export default function FishboneDiagram({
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
  const [groupMode, setGroupMode] = useState('smart'); // 'smart' | 'api754' | '6m'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'validated' | 'root' | 'hide_disproven'
  const [showBarriers, setShowBarriers] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [exporting, setExporting] = useState(false);

  const [quickAdd, setQuickAdd] = useState({
    open: false,
    parentNode: null,
    statement: '',
    status: 'Exploring',
    api754Category: ''
  });
  const [submittingAdd, setSubmittingAdd] = useState(false);

  const anchorNode = useMemo(
    () => nodes.find((n) => !n.parentId || n.whyLevel === 0) || nodes[0],
    [nodes]
  );

  const failedBarriers = useMemo(() => extractFailedBarriers(incident), [incident]);

  const groupedRibs = useMemo(() => {
    const map = new Map();
    const causeNodes = nodes.filter((n) => {
      if (!n.parentId || n.whyLevel <= 0) return false;
      if (statusFilter === 'validated') return n.status === 'Validated';
      if (statusFilter === 'root') return n.isRootCause || (n.rootCauseType && n.rootCauseType !== 'None');
      if (statusFilter === 'hide_disproven') return n.status !== 'Disproven';
      return true;
    });

    causeNodes.forEach((node) => {
      let ribName = '';
      let isInferred = false;

      if (groupMode === 'api754') {
        ribName = node.api754Category?.trim() || 'Untagged Causes';
      } else if (groupMode === '6m') {
        const smart = resolveSmartPsmCategory(node);
        ribName = mapToClassic6M(smart.category);
        isInferred = smart.inferred;
      } else {
        const smart = resolveSmartPsmCategory(node);
        ribName = smart.category;
        isInferred = smart.inferred;
      }

      if (!map.has(ribName)) map.set(ribName, []);
      map.get(ribName).push({
        type: 'node',
        id: String(node._id),
        label: node.statement,
        subLabel: node.rootCauseType && node.rootCauseType !== 'None' ? node.rootCauseType : `Why L${node.whyLevel}`,
        inferred: isInferred,
        raw: node
      });
    });

    if (showBarriers && failedBarriers.length > 0) {
      failedBarriers.forEach((b, idx) => {
        const layer = String(b.layerName || '').toLowerCase();
        let ribName = 'Stage 3C Failed Barriers';
        if (groupMode === 'smart') {
          if (layer.includes('procedure') || layer.includes('sop') || layer.includes('loto')) ribName = 'Procedures & Mgmt System';
          else if (layer.includes('containment') || layer.includes('relief') || layer.includes('sis')) ribName = 'Equipment Reliability';
          else if (layer.includes('alarm') || layer.includes('control')) ribName = 'Work Env. & Operating Limits';
        } else if (groupMode === '6m') {
          if (layer.includes('procedure')) ribName = 'Method (Procedures)';
          else if (layer.includes('containment') || layer.includes('sis') || layer.includes('relief')) ribName = 'Machine (Equipment)';
          else ribName = 'Measurement (Limits/Alarms)';
        }
        if (!map.has(ribName)) map.set(ribName, []);
        map.get(ribName).push({
          type: 'barrier',
          id: `barrier_${b._id || idx}`,
          label: b.layerName,
          subLabel: b.status,
          raw: b
        });
      });
    }

    if (map.size === 0) {
      map.set('Immediate / Uncategorized', []);
    }

    return Array.from(map.entries()).map(([category, items], idx) => ({
      category,
      items,
      color: RIB_PALETTE[idx % RIB_PALETTE.length],
      pos: idx % 2 === 0 ? 'top' : 'bot',
      colIndex: Math.floor(idx / 2)
    }));
  }, [nodes, groupMode, statusFilter, showBarriers, failedBarriers]);

  const layout = useMemo(() => {
    const colCount = Math.max(2, Math.ceil(groupedRibs.length / 2));
    const colWidth = 310;
    const leftPad = 60;
    const headWidth = 232;
    const spineEndX = leftPad + colCount * colWidth + 30;
    const totalWidth = Math.max(980, spineEndX + headWidth + 68);

    const topItemsMax = Math.max(2, ...groupedRibs.filter((r) => r.pos === 'top').map((r) => r.items.length));
    const botItemsMax = Math.max(2, ...groupedRibs.filter((r) => r.pos === 'bot').map((r) => r.items.length));

    const chipStep = 34;
    const topSpace = Math.max(155, topItemsMax * chipStep + 78);
    const botSpace = Math.max(155, botItemsMax * chipStep + 78);
    const headerHeight = 96;
    const spineY = headerHeight + topSpace;
    const totalHeight = spineY + botSpace + 36;

    const placedRibs = groupedRibs.map((rib) => {
      const headerX = leftPad + rib.colIndex * colWidth + 115;
      const anchorX = headerX + 145;
      const isTop = rib.pos === 'top';
      const headerY = isTop ? headerHeight + 18 : totalHeight - 52;
      return {
        ...rib,
        headerX,
        anchorX,
        headerY
      };
    });

    return {
      width: totalWidth,
      height: totalHeight,
      spineY,
      spineStartX: 40,
      spineEndX,
      headX: spineEndX + 18,
      headW: headWidth,
      placedRibs,
      chipStep
    };
  }, [groupedRibs]);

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

  const selectedItem = useMemo(() => {
    if (!selectedItemId) return null;
    for (const rib of groupedRibs) {
      const found = rib.items.find((it) => it.id === selectedItemId);
      if (found) return found;
    }
    return null;
  }, [selectedItemId, groupedRibs]);

  const rootCauseCount = nodes.filter((n) => n.isRootCause || (n.rootCauseType && n.rootCauseType !== 'None')).length;
  const effectTitle = anchorNode?.statement || incident?.descriptionMatrix?.whatHappened || incident?.title || 'Incident Effect';
  const effectLines = wrapSvgText(effectTitle, 24, 3);
  const filePrefix = `${incident?.incidentNumber || 'Incident'}_Fishbone_Diagram`;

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
          <span style={{ fontSize: '0.78rem', fontWeight: '800', color: '#475569' }}>Ribs:</span>
          <button type="button" className={`rca-filter-pill ${groupMode === 'smart' ? 'active' : ''}`} onClick={() => setGroupMode('smart')}>
            ✨ Smart PSM
          </button>
          <button type="button" className={`rca-filter-pill ${groupMode === 'api754' ? 'active' : ''}`} onClick={() => setGroupMode('api754')}>
            🏷️ API RP 754 Exact
          </button>
          <button type="button" className={`rca-filter-pill ${groupMode === '6m' ? 'active' : ''}`} onClick={() => setGroupMode('6m')}>
            🔧 Classic 6M
          </button>

          <button
            type="button"
            className={`rca-filter-pill ${showBarriers ? 'active' : ''}`}
            onClick={() => setShowBarriers((v) => !v)}
            title="Show failed/bypassed barriers from Stage 3C"
          >
            🛡️ Barriers ({failedBarriers.length})
          </button>

          <select
            className="rca-select"
            style={{ width: 'auto', minWidth: '142px', padding: '4px 8px', fontSize: '0.76rem' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            title="Filter Fishbone causes"
          >
            <option value="all">Filter: All Causes</option>
            <option value="validated">Validated Only</option>
            <option value="root">Root Causes Only</option>
            <option value="hide_disproven">Hide Disproven</option>
          </select>

          <span style={{ marginLeft: '6px', fontSize: '0.78rem', fontWeight: '800', color: '#475569' }}>Zoom:</span>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}>−</button>
          <span style={{ fontSize: '0.78rem', fontWeight: '700', minWidth: '42px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}>+</button>
          <button type="button" className="rca-mini-btn" onClick={() => setZoom(1)}>Reset</button>

          {anchorNode && onAddChildNode && (
            <button
              type="button"
              className="rca-filter-pill"
              style={{ background: '#2563eb', color: '#ffffff', borderColor: '#1d4ed8', fontWeight: '800', marginLeft: '4px' }}
              onClick={() => setQuickAdd({ open: true, parentNode: anchorNode, statement: '', status: 'Exploring', api754Category: '' })}
            >
              ➕ Add Cause to Rib
            </button>
          )}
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
          background: '#ecfeff',
          borderBottom: '1px solid #a5f3fc',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          fontSize: '0.76rem',
          color: '#155e75'
        }}
      >
        <span>
          🦴 <strong>Curved Bento Fishbone:</strong> Automatically organizes your 5-Why causes &amp; failed barriers along curved category ribs. Click any cause chip to tag its API RP 754 category or edit.
        </span>
        <span style={{ color: '#64748b', fontSize: '0.73rem' }}>
          {groupedRibs.length} Categories · {nodes.length} DB Nodes
        </span>
      </div>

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
              <pattern id="fb-dotgrid" width="18" height="18" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="#cbd5e1" opacity="0.45" />
              </pattern>
              <linearGradient id="fb-spine-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="65%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#dc2626" />
              </linearGradient>
              <filter id="fb-shadow" x="-15%" y="-15%" width="130%" height="140%">
                <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0f172a" floodOpacity="0.08" />
              </filter>
            </defs>

            <rect x="0" y="0" width={layout.width} height={layout.height} fill="#ffffff" rx="14" />
            <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#fb-dotgrid)" rx="14" />

            {/* Embedded Report Header */}
            <rect x="20" y="16" width={layout.width - 40} height="64" rx="12" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="38" y="40" fontSize="15" fontWeight="800" fill="#0f172a">
              {`${incident?.incidentNumber || 'INC'} — Ishikawa / Fishbone Root Cause Diagram`}
            </text>
            <text x="38" y="60" fontSize="11.5" fontWeight="600" fill="#475569">
              {`${String(incident?.title || 'Incident Investigation').slice(0, 82)}   |   Mode: ${groupMode.toUpperCase()}   |   Root Causes: ${rootCauseCount}`}
            </text>

            {/* Tapered Gradient Central Spine */}
            <path
              d={`M ${layout.spineStartX} ${layout.spineY - 2.5} L ${layout.spineEndX} ${layout.spineY - 5} L ${layout.spineEndX} ${layout.spineY + 5} L ${layout.spineStartX} ${layout.spineY + 2.5} Z`}
              fill="url(#fb-spine-grad)"
              opacity="0.9"
            />
            <polygon
              points={`${layout.spineEndX - 2},${layout.spineY - 10} ${layout.spineEndX + 15},${layout.spineY} ${layout.spineEndX - 2},${layout.spineY + 10}`}
              fill="#dc2626"
            />

            {/* Tail Fin */}
            <polygon
              points={`${layout.spineStartX},${layout.spineY} ${layout.spineStartX - 20},${layout.spineY - 20} ${layout.spineStartX - 10},${layout.spineY} ${layout.spineStartX - 20},${layout.spineY + 20}`}
              fill="#e2e8f0"
              stroke="#94a3b8"
              strokeWidth="1.5"
            />

            {/* Incident Effect Head Card */}
            <g filter="url(#fb-shadow)">
              <rect
                x={layout.headX}
                y={layout.spineY - 58}
                width={layout.headW}
                height="116"
                rx="16"
                fill="#ffffff"
                stroke="#dc2626"
                strokeWidth="2.4"
              />
              <rect
                x={layout.headX}
                y={layout.spineY - 58}
                width={layout.headW}
                height="116"
                rx="16"
                fill="#fef2f2"
                opacity="0.6"
              />
              <text x={layout.headX + 16} y={layout.spineY - 34} fontSize="10" fontWeight="800" fill="#dc2626">
                🎯 INCIDENT EFFECT (HEAD)
              </text>
              {effectLines.map((ln, i) => (
                <text key={i} x={layout.headX + 16} y={layout.spineY - 12 + i * 16} fontSize="12.5" fontWeight="800" fill="#0f172a">
                  {ln}
                </text>
              ))}
              <rect x={layout.headX + 16} y={layout.spineY + 28} width="112" height="20" rx="10" fill="#fee2e2" />
              <text x={layout.headX + 72} y={layout.spineY + 41} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#991b1b">
                {`${rootCauseCount} ROOT CAUSE(S)`}
              </text>
            </g>

            {/* Curved Bezier Ribs & Floating Cause Chips */}
            {layout.placedRibs.map((rib) => {
              const isTop = rib.pos === 'top';
              const ribStartX = rib.headerX + 52;
              const ribStartY = isTop ? rib.headerY + 26 : rib.headerY;
              const d = `M ${ribStartX} ${ribStartY} C ${rib.anchorX - 35} ${ribStartY}, ${rib.anchorX - 24} ${layout.spineY}, ${rib.anchorX} ${layout.spineY}`;

              return (
                <g key={rib.category}>
                  <path d={d} fill="none" stroke={rib.color} strokeWidth="2.6" opacity="0.82" />
                  <circle cx={rib.anchorX} cy={layout.spineY} r="5" fill={rib.color} />

                  {/* Category Pill Header */}
                  <g
                    filter="url(#fb-shadow)"
                    style={{ cursor: onAddChildNode ? 'pointer' : 'default' }}
                    onClick={() => {
                      if (!onAddChildNode) return;
                      const matchedCat = causalFactors.find((c) => c.category === rib.category)?.category || '';
                      setQuickAdd({ open: true, parentNode: anchorNode, statement: '', status: 'Exploring', api754Category: matchedCat });
                    }}
                  >
                    <rect
                      x={rib.headerX - 102}
                      y={rib.headerY}
                      width="204"
                      height="28"
                      rx="14"
                      fill="#ffffff"
                      stroke={rib.color}
                      strokeWidth="2"
                    />
                    <text
                      x={rib.headerX - 10}
                      y={rib.headerY + 18}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="800"
                      fill="#0f172a"
                    >
                      {`${rib.category.length > 20 ? `${rib.category.slice(0, 19)}…` : rib.category} (${rib.items.length})`}
                    </text>
                    {onAddChildNode && (
                      <g className="rca-diagram-no-export">
                        <circle cx={rib.headerX + 86} cy={rib.headerY + 14} r="9" fill={rib.color} />
                        <text x={rib.headerX + 86} y={rib.headerY + 18} textAnchor="middle" fontSize="13" fontWeight="900" fill="#ffffff">
                          +
                        </text>
                      </g>
                    )}
                  </g>

                  {/* Floating Cause Chips */}
                  {rib.items.map((item, idx) => {
                    const chipY = isTop
                      ? rib.headerY + 38 + idx * layout.chipStep
                      : rib.headerY - 32 - idx * layout.chipStep;
                    const chipX = rib.headerX - 88 + idx * 10;
                    const chipW = 192;
                    const chipH = 26;
                    const isBarrier = item.type === 'barrier';
                    const palette = isBarrier
                      ? { accent: '#dc2626', softBg: '#fef2f2', border: '#fca5a5', isRootCause: false }
                      : getRcaNodeAccent(item.raw);
                    const isSelected = selectedItemId === item.id;

                    return (
                      <g
                        key={item.id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSelectedItemId((prev) => (prev === item.id ? null : item.id))}
                      >
                        <line
                          x1={chipX + chipW}
                          y1={chipY + chipH / 2}
                          x2={chipX + chipW + 24}
                          y2={chipY + chipH / 2}
                          stroke={palette.accent}
                          strokeWidth="1.5"
                          strokeDasharray={isBarrier ? '3 2' : undefined}
                        />
                        <rect
                          x={chipX}
                          y={chipY}
                          width={chipW}
                          height={chipH}
                          rx="8"
                          fill={palette.isRootCause || isBarrier ? palette.softBg : '#ffffff'}
                          stroke={isSelected ? '#2563eb' : palette.border}
                          strokeWidth={isSelected ? 2.4 : palette.isRootCause ? 1.8 : 1.1}
                          strokeDasharray={item.raw?.status === 'Disproven' ? '4 3' : undefined}
                        />
                        <circle cx={chipX + 11} cy={chipY + chipH / 2} r="3.5" fill={palette.accent} />
                        <text
                          x={chipX + 20}
                          y={chipY + 16.5}
                          fontSize="10.2"
                          fontWeight={palette.isRootCause ? '800' : '600'}
                          fill={item.raw?.status === 'Disproven' ? '#64748b' : '#0f172a'}
                          textDecoration={item.raw?.status === 'Disproven' ? 'line-through' : undefined}
                        >
                          {item.label.length > 23 ? `${item.label.slice(0, 22)}…` : item.label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Bottom Selected Cause Inspector */}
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
        {selectedItem ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span className="rca-metric-chip root">{selectedItem.subLabel}</span>
              <strong style={{ fontSize: '0.86rem', color: '#0f172a' }}>{selectedItem.label}</strong>
              {selectedItem.type === 'node' && (
                <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                  Status: {selectedItem.raw.status}
                  {selectedItem.raw.api754Category ? ` · Tagged: ${selectedItem.raw.api754Category}` : ' · Untagged in DB'}
                </span>
              )}
            </div>

            {selectedItem.type === 'node' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {onUpdateNode && (
                  <>
                    <select
                      className="rca-select"
                      style={{ width: 'auto', minWidth: '122px', padding: '5px 8px', fontSize: '0.78rem' }}
                      value={selectedItem.raw.status || 'Exploring'}
                      onChange={(e) => onUpdateNode(selectedItem.raw._id, { status: e.target.value })}
                      title="Update validation status"
                    >
                      <option value="Exploring">🔍 Exploring</option>
                      <option value="Validated">✅ Validated</option>
                      <option value="Disproven">❌ Disproven</option>
                      <option value="Inconclusive">❓ Inconclusive</option>
                    </select>

                    <select
                      className="rca-select"
                      style={{ width: 'auto', minWidth: '155px', padding: '5px 8px', fontSize: '0.78rem' }}
                      value={selectedItem.raw.rootCauseType || 'None'}
                      onChange={(e) =>
                        onUpdateNode(selectedItem.raw._id, {
                          rootCauseType: e.target.value,
                          isRootCause: e.target.value !== 'None'
                        })
                      }
                      title="Set Root Cause designation"
                    >
                      <option value="None">Normal Step</option>
                      <option value="Primary Root Cause">🎯 Primary RC</option>
                      <option value="Secondary Root Cause">🔹 Secondary RC</option>
                      <option value="Contributing Factor">🧩 Contributing</option>
                    </select>
                  </>
                )}
                {onUpdateNode && causalFactors.length > 0 && (
                  <select
                    className="rca-select"
                    style={{ width: 'auto', minWidth: '185px', padding: '5px 8px', fontSize: '0.78rem' }}
                    value={selectedItem.raw.api754Category || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedItem.raw._id, {
                        api754Category: e.target.value,
                        api754Subcategory: ''
                      })
                    }
                  >
                    <option value="">-- Tag API RP 754 Rib --</option>
                    {causalFactors.map((cf) => (
                      <option key={cf.category} value={cf.category}>
                        {cf.category}
                      </option>
                    ))}
                  </select>
                )}
                {onAddChildNode && (
                  <button
                    type="button"
                    className="rca-btn-secondary"
                    onClick={() =>
                      setQuickAdd({
                        open: true,
                        parentNode: selectedItem.raw,
                        statement: '',
                        status: 'Exploring',
                        api754Category: selectedItem.raw.api754Category || ''
                      })
                    }
                  >
                    ➕ Sub-Cause
                  </button>
                )}
                {onSelectNodeAndEdit && (
                  <button type="button" className="rca-btn-save" onClick={() => onSelectNodeAndEdit(selectedItem.raw._id)}>
                    ✏️ Edit in Chain
                  </button>
                )}
                {onCreateCapaFromNode && (selectedItem.raw.isRootCause || selectedItem.raw.rootCauseType !== 'None') && (
                  <button type="button" className="rca-btn-secondary" onClick={() => onCreateCapaFromNode(incident, selectedItem.raw)}>
                    🛠️ Create CAPA
                  </button>
                )}
                {selectedItem.raw.parentId && selectedItem.raw.whyLevel > 0 && onDeleteNode && (
                  <button
                    type="button"
                    className="rca-btn-secondary"
                    style={{ color: '#b91c1c', borderColor: '#fca5a5' }}
                    onClick={() => {
                      if (window.confirm(`Delete "${selectedItem.label}" and all nested causes below it?`)) {
                        onDeleteNode(selectedItem.raw._id);
                        setSelectedItemId(null);
                      }
                    }}
                  >
                    🗑️ Delete
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Click any cause chip on the Fishbone to tag its <strong>API RP 754 Category</strong> or open it in the 5-Why Chain, or click a category header to add a cause.
          </div>
        )}
      </div>

      {/* Quick Add Cause Modal */}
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
              {quickAdd.parentNode && quickAdd.parentNode._id !== anchorNode?._id
                ? `🦴 Add Sub-Cause under "${String(quickAdd.parentNode.statement).slice(0, 36)}"`
                : '🦴 Add Fishbone Cause'}
            </h4>
            <p style={{ margin: '0 0 12px 0', fontSize: '0.78rem', color: '#64748b' }}>
              Saves directly to the investigation's Why-Why &amp; Fishbone tree.
            </p>
            <div className="rca-field-group">
              <label className="rca-field-label">Cause Statement *</label>
              <textarea
                className="rca-textarea"
                rows={3}
                autoFocus
                placeholder="What factor contributed to this incident?"
                value={quickAdd.statement}
                onChange={(e) => setQuickAdd({ ...quickAdd, statement: e.target.value })}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div className="rca-field-group">
                <label className="rca-field-label">API RP 754 Category</label>
                <select
                  className="rca-select"
                  value={quickAdd.api754Category}
                  onChange={(e) => setQuickAdd({ ...quickAdd, api754Category: e.target.value })}
                >
                  <option value="">-- Untagged --</option>
                  {causalFactors.map((cf) => (
                    <option key={cf.category} value={cf.category}>
                      {cf.category}
                    </option>
                  ))}
                </select>
              </div>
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
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
              <button type="button" className="rca-btn-secondary" onClick={() => setQuickAdd({ open: false, parentNode: null, statement: '', status: 'Exploring', api754Category: '' })}>
                Cancel
              </button>
              <button type="submit" className="rca-btn-save" disabled={submittingAdd}>
                {submittingAdd ? 'Saving...' : 'Add to Fishbone'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
