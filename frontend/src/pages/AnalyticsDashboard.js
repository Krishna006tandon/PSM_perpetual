import React, { useState, useEffect, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import { getApiUrl, safeFetchJson } from '../utils/apiConfig';
import { printElementIsolated } from '../utils/printHelper';
import './AnalyticsDashboard.css';

const API_URL = getApiUrl();

const pct = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

const HealthGauge = ({ score }) => {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  const color = clamped >= 80 ? '#16a34a' : clamped >= 60 ? '#d97706' : '#dc2626';

  return (
    <svg width="84" height="84" viewBox="0 0 84 84" aria-label={`PSM Health Score ${clamped}%`}>
      <circle cx="42" cy="42" r={r} fill="none" stroke="var(--divider)" strokeWidth="8" />
      <circle
        cx="42"
        cy="42"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 42 42)"
      />
      <text x="42" y="47" textAnchor="middle" fontSize="16" fontWeight="800" fill="var(--text-primary)">
        {clamped}%
      </text>
    </svg>
  );
};

export default function AnalyticsDashboard({
  currentUser,
  theme,
  toggleTheme,
  onBackToDashboard,
  hasFeature
}) {
  const printRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  // Filters
  const [facility, setFacility] = useState('all');
  const [studyId, setStudyId] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Tabs & UI state
  const [activeTab, setActiveTab] = useState('pha');
  const [matrixMode, setMatrixMode] = useState('residual'); // 'inherent' | 'residual'
  const [selectedMatrixCell, setSelectedMatrixCell] = useState(null);
  const [exposureHours, setExposureHours] = useState(1000000);
  const [rateBasis, setRateBasis] = useState(200000);

  const canPha = hasFeature ? hasFeature('PHA') : true;
  const canLopaOrBowtie = hasFeature ? (hasFeature('LOPA') || hasFeature('BOWTIE')) : true;
  const canMoc = hasFeature ? hasFeature('MOC') : true;
  const canIncident = hasFeature ? hasFeature('INCIDENT') : true;

  useEffect(() => {
    const allowed = [
      ...(canPha ? ['pha'] : []),
      ...(canLopaOrBowtie ? ['lopa'] : []),
      ...(canMoc ? ['moc'] : []),
      'actions',
      ...(canIncident ? ['incidents'] : [])
    ];
    if (!allowed.includes(activeTab)) {
      setActiveTab(allowed[0] || 'actions');
    }
  }, [canPha, canLopaOrBowtie, canMoc, canIncident, activeTab]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (facility !== 'all') params.append('facility', facility);
      if (studyId !== 'all') params.append('studyId', studyId);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);

      const token = localStorage.getItem('token');
      const json = await safeFetchJson(`${API_URL}/api/analytics/overview?${params.toString()}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      setData(json);
      setSelectedMatrixCell(null);
    } catch (err) {
      setError(err.message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [facility, studyId, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const exec = data?.executiveSummary || {};
  const pha = data?.phaAnalytics || {};
  const lopaBt = data?.lopaAndBowtie || {};
  const moc = data?.mocAnalytics || {};
  const actions = data?.actionAnalytics || {};
  const inc = data?.incidentAnalytics || {};

  const hoursNum = Math.max(Number(exposureHours) || 0, 0);
  const basisNum = Number(rateBasis) || 200000;
  const calcPser = (n) => (hoursNum > 0 ? ((n * basisNum) / hoursNum).toFixed(2) : '0.00');

  const handleExportWorkbook = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const ds = data.exportDataset || {};

    const execRows = [
      { Category: 'Report Scope', Metric: 'Facility Filter', Value: facility === 'all' ? 'All Facilities' : facility },
      { Category: 'Report Scope', Metric: 'Study Filter', Value: studyId === 'all' ? 'All Studies' : studyId },
      { Category: 'Report Scope', Metric: 'Date Range', Value: `${startDate || 'Start'} to ${endDate || 'Present'}` },
      { Category: 'Overall Health', Metric: 'Plant PSM Health Score (%)', Value: exec.psmHealthScore ?? 0 },
      { Category: 'PHA', Metric: 'Total PHA Studies', Value: exec.totalStudies ?? 0 },
      { Category: 'PHA', Metric: 'Total Nodes', Value: exec.totalNodes ?? 0 },
      { Category: 'PHA', Metric: 'Total Scenarios', Value: exec.totalScenarios ?? 0 },
      { Category: 'PHA Risk', Metric: 'Inherent Risk (High / Medium / Low / Unrated)', Value: `${pha.riskBands?.inherent?.High ?? 0} / ${pha.riskBands?.inherent?.Medium ?? 0} / ${pha.riskBands?.inherent?.Low ?? 0} / ${pha.riskBands?.inherent?.Unrated ?? 0}` },
      { Category: 'PHA Risk', Metric: 'Mitigated Risk (High / Medium / Low / Unrated)', Value: `${pha.riskBands?.mitigated?.High ?? 0} / ${pha.riskBands?.mitigated?.Medium ?? 0} / ${pha.riskBands?.mitigated?.Low ?? 0} / ${pha.riskBands?.mitigated?.Unrated ?? 0}` },
      { Category: 'PHA Risk', Metric: 'Residual Risk (High / Medium / Low / Unrated)', Value: `${pha.riskBands?.residual?.High ?? 0} / ${pha.riskBands?.residual?.Medium ?? 0} / ${pha.riskBands?.residual?.Low ?? 0} / ${pha.riskBands?.residual?.Unrated ?? 0}` },
      { Category: 'PHA Safeguards', Metric: 'Preventive (P) / Mitigative (M) / Total With Safeguard', Value: `${pha.safeguardMix?.preventive ?? 0} / ${pha.safeguardMix?.mitigative ?? 0} / ${pha.safeguardMix?.withSafeguard ?? 0}` },
      { Category: 'PHA Safeguards', Metric: 'Total Recommendations', Value: pha.addProtectionMix?.totalRecommendations ?? 0 },
      { Category: 'LOPA & BowTie', Metric: 'Total LOPA Scenarios', Value: lopaBt.lopa?.totalLopaScenarios ?? 0 },
      { Category: 'LOPA & BowTie', Metric: 'LOPA Tolerance Met / SIL Gap / Incomplete', Value: `${lopaBt.lopa?.toleranceMetCount ?? 0} / ${lopaBt.lopa?.silGapCount ?? 0} / ${lopaBt.lopa?.unconfiguredCount ?? 0}` },
      { Category: 'LOPA & BowTie', Metric: 'BowTie Diagrams / Barriers / Escalation Factors', Value: `${lopaBt.bowtie?.totalDiagrams ?? 0} / ${lopaBt.bowtie?.totalBarriers ?? 0} / ${lopaBt.bowtie?.escalationFactorsCount ?? 0}` },
      { Category: 'MOC', Metric: 'Total MOCs / Active MOCs', Value: `${exec.totalMocs ?? 0} / ${exec.activeMocs ?? 0}` },
      { Category: 'MOC', Metric: 'Long-Running Temp MOCs (>30d)', Value: exec.mocLongTempCount ?? 0 },
      { Category: 'MOC', Metric: 'Total Rejections / Open Queries / Total Est. Cost', Value: `${moc.totalRejections ?? 0} / ${moc.openQueries ?? 0} / ${moc.totalEstimatedCost ?? 0}` },
      { Category: 'Actions & CAPA', Metric: 'Total Unified Actions (PHA + CAPA)', Value: `${exec.totalActions ?? 0} (PHA: ${actions.phaActionCount ?? 0}, CAPA: ${actions.capaActionCount ?? 0})` },
      { Category: 'Actions & CAPA', Metric: 'Overdue Actions / Closure Rate (%) / Due Date Slips', Value: `${exec.overdueActions ?? 0} / ${exec.actionClosureRate ?? 0}% / ${actions.totalDueDateSlips ?? 0}` },
      { Category: 'Incidents', Metric: 'Total Incidents & Near Misses', Value: exec.totalIncidents ?? 0 },
      { Category: 'Incidents', Metric: 'API RP 754 Tier 1 / Tier 2 / Tier 3 / Tier 4 / Near Miss / Pending', Value: `${inc.summary?.tier1 ?? 0} / ${inc.summary?.tier2 ?? 0} / ${inc.summary?.tier3 ?? 0} / ${inc.summary?.tier4 ?? 0} / ${inc.summary?.nearMiss ?? 0} / ${inc.summary?.pending ?? 0}` },
      { Category: 'Incidents', Metric: 'Tier 1 PSER / Tier 2 PSER', Value: `${calcPser(inc.summary?.tier1 ?? 0)} / ${calcPser(inc.summary?.tier2 ?? 0)} (Basis: ${basisNum} / ${hoursNum} hrs)` },
      { Category: 'Incidents', Metric: 'Total LOPC (kg) / Direct Damage Cost (USD)', Value: `${inc.summary?.totalLopcKg ?? 0} kg / $${inc.summary?.totalDirectCostUSD ?? 0}` },
      { Category: 'Incidents', Metric: 'Overdue 7-Day Triage / PHA Revalidations Pending', Value: `${inc.summary?.overdueTriageCount ?? 0} / ${exec.phaRevalidationPendingCount ?? 0}` }
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(execRows), 'Executive Summary');

    const appendSheet = (rows, sheetName, emptyNote) => {
      const safeRows = Array.isArray(rows) && rows.length > 0 ? rows : [{ Note: emptyNote }];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeRows), sheetName);
    };

    if (canPha) {
      appendSheet(ds.studies, 'PHA Studies All', 'No study data available');
      appendSheet(ds.nodes, 'PHA Nodes Risk', 'No node data available');
    }
    if (canLopaOrBowtie) {
      appendSheet(ds.lopaScenarios, 'LOPA Scenarios', 'No LOPA scenarios configured');
      appendSheet(ds.bowtieBarriers, 'BowTie Barriers', 'No BowTie barriers configured');
    }
    if (canMoc) {
      appendSheet(ds.mocs, 'MOC Pipeline', 'No MOC records found');
      appendSheet(
        [
          ...(ds.mocStages || []).map((s) => ({ Section: 'Stage Funnel', Name: `${s.stageIndex + 1}. ${s.stageName}`, ActiveCount: s.activeCount, AvgCycleDays: s.avgCycleDays, MaterialCost: '', ThirdPartyCost: '', TotalCost: '' })),
          ...(ds.mocDeptCosts || []).map((d) => ({ Section: 'Dept Cost', Name: d.department, ActiveCount: '', AvgCycleDays: '', MaterialCost: d.materialCost, ThirdPartyCost: d.thirdPartyCost, TotalCost: d.totalCost }))
        ],
        'MOC Stages & Costs',
        'No MOC stage or cost data'
      );
    }

    appendSheet(ds.actions, 'Unified Actions', 'No actions found');
    appendSheet(
      [
        ...(ds.actionOwners || []).map((o) => ({ Group: 'Owner Leaderboard', Name: o.owner, Total: o.total, Open: o.open, Overdue: o.overdue, Closed: o.closed, Slips: o.slips })),
        ...(ds.actionAging || []).map((a) => ({ Group: 'Open Aging Bucket', Name: a.bucket, Total: a.count, Open: a.count, Overdue: '', Closed: '', Slips: '' }))
      ],
      'Action Owners & Aging',
      'No action owner or aging data'
    );

    if (canIncident) {
      appendSheet(ds.incidents, 'Incidents Register', 'No incidents recorded');
      appendSheet(ds.rootCauses, 'Incident Root Causes', 'No finalized root causes recorded');
      appendSheet(ds.incidentBarriers, 'Incident Barriers', 'No incident barrier checks recorded');
    }

    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `PSM_Enterprise_Analytics_${stamp}.xlsx`);
  };

  const renderRiskMatrixCard = (mode, matrixData, interactive = true) => (
    <div className="uad-panel">
      <div className="uad-panel-header">
        <div>
          <h3 className="uad-panel-title">
            5×5 Risk Matrix Heatmap ({mode === 'inherent' ? 'Inherent' : 'Residual'})
          </h3>
          <p className="uad-panel-sub">
            {interactive ? 'Click any non-zero cell to inspect matching scenarios' : 'Severity (S1–S5) vs Likelihood (L1–L5)'}
          </p>
        </div>
        {interactive && (
          <div className="uad-pill-group pa-no-print">
            <button
              className={`uad-pill-btn ${matrixMode === 'inherent' ? 'active' : ''}`}
              onClick={() => { setMatrixMode('inherent'); setSelectedMatrixCell(null); }}
            >
              Inherent
            </button>
            <button
              className={`uad-pill-btn ${matrixMode === 'residual' ? 'active' : ''}`}
              onClick={() => { setMatrixMode('residual'); setSelectedMatrixCell(null); }}
            >
              Residual
            </button>
          </div>
        )}
      </div>

      <div className="uad-matrix-wrap">
        {[5, 4, 3, 2, 1].map((s) => (
          <React.Fragment key={s}>
            <div className="uad-matrix-axis">S{s}</div>
            {[1, 2, 3, 4, 5].map((l) => {
              const cell = matrixData.find((c) => c.s === s && c.l === l) || { s, l, count: 0, band: 'Low', samples: [] };
              const bandClass = cell.band === 'High' ? 'uad-cell-high' : cell.band === 'Medium' ? 'uad-cell-medium' : 'uad-cell-low';
              const isSelected = interactive && selectedMatrixCell && selectedMatrixCell.s === s && selectedMatrixCell.l === l;
              return (
                <div
                  key={`${s}-${l}`}
                  className={`uad-matrix-cell ${bandClass} ${isSelected ? 'selected' : ''}`}
                  onClick={() => interactive && cell.count > 0 && setSelectedMatrixCell(cell)}
                  title={`S${s} × L${l} (${cell.band}): ${cell.count} scenarios`}
                >
                  <span>{cell.count}</span>
                  <span style={{ fontSize: '0.65rem', opacity: 0.75 }}>S{s}L{l}</span>
                </div>
              );
            })}
          </React.Fragment>
        ))}
        <div />
        {[1, 2, 3, 4, 5].map((l) => (
          <div key={`lbl-${l}`} className="uad-matrix-axis">L{l}</div>
        ))}
      </div>

      {interactive && selectedMatrixCell && (
        <div className="uad-drilldown-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <strong>
              Cell S{selectedMatrixCell.s} × L{selectedMatrixCell.l} ({selectedMatrixCell.count} scenarios)
            </strong>
            <button className="uad-pill-btn" onClick={() => setSelectedMatrixCell(null)}>Close</button>
          </div>
          <ul style={{ paddingLeft: 18, margin: 0, fontSize: '0.82rem' }}>
            {selectedMatrixCell.samples.map((sm, idx) => (
              <li key={idx} style={{ marginBottom: 4 }}>
                <strong>{sm.studyName}</strong> ({sm.node}): {sm.consequence}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  const renderPhaSection = (forPrint = false) => {
    const studiesForTable = forPrint
      ? (data?.exportDataset?.studies || pha.topRiskStudies || [])
      : (pha.topRiskStudies || []);
    return (
      <>
        <div className="uad-grid-2">
          <div className="uad-panel">
            <div className="uad-panel-header">
              <div>
                <h3 className="uad-panel-title">Risk Reduction Shift (Inherent → Mitigated → Residual)</h3>
                <p className="uad-panel-sub">Shows how safeguards &amp; recommendations reduce High-risk scenarios</p>
              </div>
            </div>
            {[
              { label: 'Inherent Risk (Unmitigated)', band: pha.riskBands?.inherent },
              { label: 'Mitigated Risk (Existing Safeguards)', band: pha.riskBands?.mitigated },
              { label: 'Residual Risk (Post-Recommendations)', band: pha.riskBands?.residual }
            ].map((row) => {
              const b = row.band || { High: 0, Medium: 0, Low: 0, Unrated: 0 };
              const total = b.High + b.Medium + b.Low + b.Unrated || 1;
              return (
                <div className="uad-bar-row" key={row.label}>
                  <div className="uad-bar-meta">
                    <span>{row.label}</span>
                    <span>
                      <span className="uad-badge uad-badge-red">H: {b.High}</span>{' '}
                      <span className="uad-badge uad-badge-amber">M: {b.Medium}</span>{' '}
                      <span className="uad-badge uad-badge-green">L: {b.Low}</span>
                    </span>
                  </div>
                  <div className="uad-bar-track">
                    <div className="uad-bar-seg" style={{ width: `${pct(b.High, total)}%`, background: '#dc2626' }} title={`High: ${b.High}`} />
                    <div className="uad-bar-seg" style={{ width: `${pct(b.Medium, total)}%`, background: '#f59e0b' }} title={`Medium: ${b.Medium}`} />
                    <div className="uad-bar-seg" style={{ width: `${pct(b.Low, total)}%`, background: '#16a34a' }} title={`Low: ${b.Low}`} />
                    <div className="uad-bar-seg" style={{ width: `${pct(b.Unrated, total)}%`, background: '#94a3b8' }} title={`Unrated: ${b.Unrated}`} />
                  </div>
                </div>
              );
            })}

            <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="uad-drilldown-box" style={{ marginTop: 0 }}>
                <div className="uad-kpi-label">Existing Safeguards Mix</div>
                <div style={{ marginTop: 6, fontSize: '0.86rem' }}>
                  Preventive (P): <strong>{pha.safeguardMix?.preventive ?? 0}</strong><br />
                  Mitigative (M): <strong>{pha.safeguardMix?.mitigative ?? 0}</strong><br />
                  With Safeguard: <strong>{pha.safeguardMix?.withSafeguard ?? 0}</strong>
                </div>
              </div>
              <div className="uad-drilldown-box" style={{ marginTop: 0 }}>
                <div className="uad-kpi-label">Study Types &amp; Status</div>
                <div style={{ marginTop: 6, fontSize: '0.84rem', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(pha.studyStatusBreakdown || []).map((st) => (
                    <span key={st.name} className="uad-badge uad-badge-blue">{st.name}: {st.count}</span>
                  ))}
                  {(pha.phaTypeBreakdown || []).map((pt) => (
                    <span key={pt.name} className="uad-badge uad-badge-green">{pt.name}: {pt.count}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {forPrint
            ? renderRiskMatrixCard('inherent', pha.inherentMatrix || [], false)
            : renderRiskMatrixCard(matrixMode, matrixMode === 'inherent' ? (pha.inherentMatrix || []) : (pha.residualMatrix || []), true)}
        </div>

        {forPrint && (
          <div className="uad-grid-2">
            {renderRiskMatrixCard('residual', pha.residualMatrix || [], false)}
            <div className="uad-panel">
              <div className="uad-panel-header">
                <h3 className="uad-panel-title">Top High-Risk Nodes / Equipment Units</h3>
              </div>
              {(pha.topRiskNodes || []).length === 0 ? (
                <div className="uad-empty">No node scenario data available.</div>
              ) : (
                <div className="uad-table-wrap">
                  <table className="uad-table">
                    <thead>
                      <tr>
                        <th>Node</th>
                        <th>Study</th>
                        <th>Scenarios</th>
                        <th>High Res</th>
                        <th>Recs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pha.topRiskNodes.map((n) => (
                        <tr key={n.nodeId}>
                          <td><strong>{n.nodeLabel}</strong></td>
                          <td>{n.studyName}</td>
                          <td>{n.scenarios}</td>
                          <td><span className={`uad-badge ${n.highResidual > 0 ? 'uad-badge-red' : 'uad-badge-green'}`}>{n.highResidual}</span></td>
                          <td>{n.recommendations}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        <div className={forPrint ? '' : 'uad-grid-2'}>
          <div className="uad-panel">
            <div className="uad-panel-header">
              <h3 className="uad-panel-title">
                {forPrint ? `All PHA Studies Risk Summary (${studiesForTable.length})` : 'Studies Ranked by Residual Risk & Overdue Actions'}
              </h3>
            </div>
            {studiesForTable.length === 0 ? (
              <div className="uad-empty">No studies match current filters.</div>
            ) : (
              <div className="uad-table-wrap">
                <table className="uad-table">
                  <thead>
                    <tr>
                      <th>Study</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Scenarios</th>
                      <th>Inh High</th>
                      <th>Res High</th>
                      <th>Open / Overdue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studiesForTable.map((st) => (
                      <tr key={st.studyId}>
                        <td>
                          <strong>{st.studyName}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{st.facility}</div>
                        </td>
                        <td>{st.phaType}</td>
                        <td>{st.studyStatus}</td>
                        <td>{st.scenarios}</td>
                        <td>{st.inherentHigh}</td>
                        <td>
                          <span className={`uad-badge ${st.residualHigh > 0 ? 'uad-badge-red' : 'uad-badge-green'}`}>
                            {st.residualHigh}
                          </span>
                        </td>
                        <td>{st.openActions} / <strong style={{ color: st.overdueActions > 0 ? '#dc2626' : 'inherit' }}>{st.overdueActions}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {!forPrint && (
            <div className="uad-panel">
              <div className="uad-panel-header">
                <h3 className="uad-panel-title">Top High-Risk Nodes / Equipment Units</h3>
              </div>
              {(pha.topRiskNodes || []).length === 0 ? (
                <div className="uad-empty">No node scenario data available.</div>
              ) : (
                <div className="uad-table-wrap">
                  <table className="uad-table">
                    <thead>
                      <tr>
                        <th>Node</th>
                        <th>Study</th>
                        <th>Scenarios</th>
                        <th>High Res</th>
                        <th>Recs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pha.topRiskNodes.map((n) => (
                        <tr key={n.nodeId}>
                          <td><strong>{n.nodeLabel}</strong></td>
                          <td>{n.studyName}</td>
                          <td>{n.scenarios}</td>
                          <td>
                            <span className={`uad-badge ${n.highResidual > 0 ? 'uad-badge-red' : 'uad-badge-green'}`}>
                              {n.highResidual}
                            </span>
                          </td>
                          <td>{n.recommendations}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </>
    );
  };

  const renderLopaSection = () => (
    <>
      <div className="uad-grid-3">
        <div className="uad-panel">
          <h3 className="uad-panel-title">LOPA Compliance Summary</h3>
          <p className="uad-panel-sub">Tolerance Target vs SIL Gap Scenarios</p>
          <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
            <div className="uad-bar-meta"><span>Total LOPA Scenarios</span><strong>{lopaBt.lopa?.totalLopaScenarios ?? 0}</strong></div>
            <div className="uad-bar-meta"><span>Tolerance Met (RRF ≤ 1)</span><span className="uad-badge uad-badge-green">{lopaBt.lopa?.toleranceMetCount ?? 0}</span></div>
            <div className="uad-bar-meta"><span>SIL Gap Present (RRF &gt; 1)</span><span className="uad-badge uad-badge-red">{lopaBt.lopa?.silGapCount ?? 0}</span></div>
            <div className="uad-bar-meta"><span>Incomplete LOPA Inputs</span><span className="uad-badge uad-badge-amber">{lopaBt.lopa?.unconfiguredCount ?? 0}</span></div>
          </div>
        </div>

        <div className="uad-panel">
          <h3 className="uad-panel-title">Required SIL Distribution</h3>
          <p className="uad-panel-sub">Target Safety Integrity Level across LOPA scenarios</p>
          <div style={{ marginTop: 14 }}>
            {Object.entries(lopaBt.lopa?.silDistribution || {}).map(([sil, count]) => {
              const total = Math.max(1, lopaBt.lopa?.totalLopaScenarios || 1);
              return (
                <div className="uad-bar-row" key={sil}>
                  <div className="uad-bar-meta">
                    <span>SIL {sil}</span>
                    <span>{count}</span>
                  </div>
                  <div className="uad-bar-track">
                    <div
                      className="uad-bar-seg"
                      style={{
                        width: `${pct(count, total)}%`,
                        background: sil === '3' || sil === '4' ? '#dc2626' : sil === '2' ? '#d97706' : '#2563eb'
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="uad-panel">
          <h3 className="uad-panel-title">BowTie Barrier Inventory</h3>
          <p className="uad-panel-sub">{lopaBt.bowtie?.totalDiagrams ?? 0} BowTie Diagrams • {lopaBt.bowtie?.totalBarriers ?? 0} Barriers</p>
          <div style={{ marginTop: 14, display: 'grid', gap: 9, fontSize: '0.86rem' }}>
            <div className="uad-bar-meta"><span>Preventive (Cause) Barriers</span><strong>{lopaBt.bowtie?.causeBarriers ?? 0}</strong></div>
            <div className="uad-bar-meta"><span>Mitigative (Consequence) Barriers</span><strong>{lopaBt.bowtie?.consequenceBarriers ?? 0}</strong></div>
            <div className="uad-bar-meta"><span>Available vs New Required</span><strong>{lopaBt.bowtie?.availableCount ?? 0} / {lopaBt.bowtie?.newRequiredCount ?? 0}</strong></div>
            <div className="uad-bar-meta"><span>Escalation Factors Identified</span><span className="uad-badge uad-badge-amber">{lopaBt.bowtie?.escalationFactorsCount ?? 0}</span></div>
            <div className="uad-bar-meta"><span>Open Barrier Recommendations</span><span className="uad-badge uad-badge-red">{lopaBt.bowtie?.openRecommendations ?? 0}</span></div>
          </div>
        </div>
      </div>

      <div className="uad-grid-2">
        <div className="uad-panel">
          <h3 className="uad-panel-title">Top LOPA Scenarios with SIL Gap</h3>
          {(lopaBt.lopa?.highGapScenarios || []).length === 0 ? (
            <div className="uad-empty">No LOPA SIL gaps found.</div>
          ) : (
            <div className="uad-table-wrap">
              <table className="uad-table">
                <thead>
                  <tr>
                    <th>Study / Node</th>
                    <th>Scenario</th>
                    <th>Initial RRF</th>
                    <th>Residual RRF</th>
                    <th>SIL</th>
                  </tr>
                </thead>
                <tbody>
                  {lopaBt.lopa.highGapScenarios.map((g, i) => (
                    <tr key={i}>
                      <td><strong>{g.studyName}</strong><div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{g.node}</div></td>
                      <td>{g.scenario}</td>
                      <td>{g.rrf}</td>
                      <td>{g.residualRrf}</td>
                      <td><span className="uad-badge uad-badge-red">SIL {g.requiredSil}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="uad-panel">
          <h3 className="uad-panel-title">Incident Barrier Performance (Real-World Degradation)</h3>
          <p className="uad-panel-sub">Observed Worked vs Failed / Bypassed / Missing across incidents</p>
          {(lopaBt.incidentBarrierCorrelation || []).length === 0 ? (
            <div className="uad-empty">No incident barrier evaluations recorded yet.</div>
          ) : (
            <div style={{ marginTop: 12 }}>
              {lopaBt.incidentBarrierCorrelation.slice(0, 8).map((b) => {
                const tot = Math.max(1, b.totalChecks);
                return (
                  <div className="uad-bar-row" key={b.layerName}>
                    <div className="uad-bar-meta">
                      <span>{b.layerName}</span>
                      <span>
                        <span className="uad-badge uad-badge-green">OK: {b.worked}</span>{' '}
                        <span className="uad-badge uad-badge-red">Deficient: {b.deficiencies}</span>
                      </span>
                    </div>
                    <div className="uad-bar-track">
                      <div className="uad-bar-seg" style={{ width: `${pct(b.worked, tot)}%`, background: '#16a34a' }} />
                      <div className="uad-bar-seg" style={{ width: `${pct(b.failed, tot)}%`, background: '#dc2626' }} />
                      <div className="uad-bar-seg" style={{ width: `${pct(b.bypassed, tot)}%`, background: '#f59e0b' }} />
                      <div className="uad-bar-seg" style={{ width: `${pct(b.missing, tot)}%`, background: '#64748b' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );

  const renderMocSection = () => (
    <div className="uad-grid-2">
      <div className="uad-panel">
        <div className="uad-panel-header">
          <div>
            <h3 className="uad-panel-title">11-Stage MOC Funnel &amp; Cycle Time Bottlenecks</h3>
            <p className="uad-panel-sub">Active tickets per stage + average turnaround days from stage history</p>
          </div>
        </div>
        {(moc.stageFunnel || []).map((st) => {
          const maxActive = Math.max(1, ...(moc.stageFunnel || []).map((x) => x.activeCount));
          return (
            <div className="uad-bar-row" key={st.stageIndex}>
              <div className="uad-bar-meta">
                <span>{st.stageIndex + 1}. {st.stageName}</span>
                <span>
                  <strong>{st.activeCount}</strong> active • <em>{st.avgCycleDays}d avg</em>
                </span>
              </div>
              <div className="uad-bar-track">
                <div
                  className="uad-bar-seg"
                  style={{
                    width: `${pct(st.activeCount, maxActive)}%`,
                    background: st.avgCycleDays > 7 ? '#d97706' : '#2563eb'
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="uad-panel" style={{ marginBottom: 0 }}>
          <h3 className="uad-panel-title">MOC Governance, Risk &amp; Rework</h3>
          <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="uad-drilldown-box" style={{ marginTop: 0 }}>
              <div className="uad-kpi-label">Status Split</div>
              <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(moc.statusBreakdown || []).map((s) => (
                  <span key={s.name} className="uad-badge uad-badge-blue">{s.name}: {s.count}</span>
                ))}
              </div>
            </div>
            <div className="uad-drilldown-box" style={{ marginTop: 0 }}>
              <div className="uad-kpi-label">Risk &amp; Change Type</div>
              <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(moc.riskBreakdown || []).map((r) => (
                  <span key={r.name} className={`uad-badge ${r.name === 'High' ? 'uad-badge-red' : r.name === 'Medium' ? 'uad-badge-amber' : 'uad-badge-green'}`}>
                    {r.name}: {r.count}
                  </span>
                ))}
                {(moc.changeTypeBreakdown || []).map((t) => (
                  <span key={t.name} className="uad-badge uad-badge-blue">{t.name}: {t.count}</span>
                ))}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <div className="uad-drilldown-box" style={{ marginTop: 0 }}>
              <div className="uad-kpi-label">Total Rejections</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: 4 }}>{moc.totalRejections ?? 0}</div>
            </div>
            <div className="uad-drilldown-box" style={{ marginTop: 0 }}>
              <div className="uad-kpi-label">Open / Resolved Queries</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: 4 }}>
                {moc.openQueries ?? 0} / {moc.resolvedQueries ?? 0}
              </div>
            </div>
            <div className="uad-drilldown-box" style={{ marginTop: 0 }}>
              <div className="uad-kpi-label">Est. Cost Total</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: 4 }}>
                {(moc.totalEstimatedCost ?? 0).toLocaleString()}
              </div>
            </div>
          </div>
        </div>

        <div className="uad-panel" style={{ marginBottom: 0 }}>
          <h3 className="uad-panel-title">Department-wise MOC Cost Estimation</h3>
          {(moc.departmentCosts || []).length === 0 ? (
            <div className="uad-empty">No MOC cost estimations submitted yet.</div>
          ) : (
            <div className="uad-table-wrap" style={{ marginTop: 10 }}>
              <table className="uad-table">
                <thead>
                  <tr>
                    <th>Department</th>
                    <th>Material Cost</th>
                    <th>3rd Party Cost</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {moc.departmentCosts.map((d) => (
                    <tr key={d.department}>
                      <td><strong>{d.department}</strong></td>
                      <td>{d.materialCost.toLocaleString()}</td>
                      <td>{d.thirdPartyCost.toLocaleString()}</td>
                      <td><strong>{d.totalCost.toLocaleString()}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderActionsSection = () => (
    <>
      <div className="uad-grid-3">
        <div className="uad-panel">
          <h3 className="uad-panel-title">Unified Action Mix</h3>
          <p className="uad-panel-sub">PHA Recommendations + Incident CAPAs</p>
          <div style={{ marginTop: 12, display: 'grid', gap: 9 }}>
            <div className="uad-bar-meta"><span>PHA Actions</span><strong>{actions.phaActionCount ?? 0}</strong></div>
            <div className="uad-bar-meta"><span>Incident CAPAs</span><strong>{actions.capaActionCount ?? 0}</strong></div>
            <div className="uad-bar-meta"><span>Closure Rate</span><span className="uad-badge uad-badge-green">{actions.closureRate ?? 0}%</span></div>
            <div className="uad-bar-meta"><span>Due Date Extensions (Slips)</span><span className="uad-badge uad-badge-amber">{actions.totalDueDateSlips ?? 0}</span></div>
          </div>
        </div>

        <div className="uad-panel">
          <h3 className="uad-panel-title">Status Breakdown</h3>
          <div style={{ marginTop: 12 }}>
            {Object.entries(actions.statusCounts || {}).map(([st, count]) => (
              <div className="uad-bar-row" key={st}>
                <div className="uad-bar-meta">
                  <span>{st}</span>
                  <strong>{count}</strong>
                </div>
                <div className="uad-bar-track">
                  <div
                    className="uad-bar-seg"
                    style={{
                      width: `${pct(count, Math.max(1, actions.totalActions || 1))}%`,
                      background: st === 'Overdue' ? '#dc2626' : st === 'Closed' ? '#16a34a' : '#2563eb'
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="uad-panel">
          <h3 className="uad-panel-title">Open Action Aging Buckets</h3>
          <p className="uad-panel-sub">Age of pending / overdue actions</p>
          <div style={{ marginTop: 12 }}>
            {(actions.agingBuckets || []).map((b) => {
              const maxB = Math.max(1, ...(actions.agingBuckets || []).map((x) => x.count));
              return (
                <div className="uad-bar-row" key={b.bucket}>
                  <div className="uad-bar-meta">
                    <span>{b.bucket}</span>
                    <strong>{b.count}</strong>
                  </div>
                  <div className="uad-bar-track">
                    <div
                      className="uad-bar-seg"
                      style={{
                        width: `${pct(b.count, maxB)}%`,
                        background: b.bucket === '90+d' ? '#dc2626' : b.bucket === '61-90d' ? '#d97706' : '#0284c7'
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="uad-grid-2">
        <div className="uad-panel">
          <h3 className="uad-panel-title">Action Owner Workload Leaderboard</h3>
          {(actions.byOwner || []).length === 0 ? (
            <div className="uad-empty">No assigned actions found.</div>
          ) : (
            <div className="uad-table-wrap">
              <table className="uad-table">
                <thead>
                  <tr>
                    <th>Owner</th>
                    <th>Total</th>
                    <th>Open</th>
                    <th>Overdue</th>
                    <th>Closed</th>
                    <th>Slips</th>
                  </tr>
                </thead>
                <tbody>
                  {actions.byOwner.map((o) => (
                    <tr key={o.owner}>
                      <td><strong>{o.owner}</strong></td>
                      <td>{o.total}</td>
                      <td>{o.open}</td>
                      <td>
                        <span className={`uad-badge ${o.overdue > 0 ? 'uad-badge-red' : 'uad-badge-green'}`}>
                          {o.overdue}
                        </span>
                      </td>
                      <td>{o.closed}</td>
                      <td>{o.slips}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="uad-panel">
          <h3 className="uad-panel-title">Overdue Actions Spotlight</h3>
          {(actions.recentOverdue || []).length === 0 ? (
            <div className="uad-empty">Great! Zero overdue actions right now.</div>
          ) : (
            <div className="uad-table-wrap">
              <table className="uad-table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Action</th>
                    <th>Owner</th>
                    <th>Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {actions.recentOverdue.map((a, idx) => (
                    <tr key={idx}>
                      <td><span className={`uad-badge ${a.source === 'CAPA' ? 'uad-badge-amber' : 'uad-badge-blue'}`}>{a.source}</span></td>
                      <td>
                        <strong>{a.refId}</strong>: {a.title}
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{a.context}</div>
                      </td>
                      <td>{a.owner}</td>
                      <td style={{ color: '#dc2626', fontWeight: 700 }}>{a.dueDate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );

  const renderIncidentsSection = (forPrint = false) => {
    const monthlyTrend = inc.monthlyTrend || [];
    const maxMonthlyInc = Math.max(1, ...monthlyTrend.map((m) => m.total || 0));
    const svgWidth = Math.max(480, monthlyTrend.length * 76);

    return (
      <>
        <div className="uad-grid-3">
          <div className="uad-panel">
            <h3 className="uad-panel-title">API RP 754 Safety Pyramid</h3>
            <div className="uad-pyramid">
              <div className="uad-pyramid-tier" style={{ width: '48%', background: '#b91c1c' }}>
                <span>Tier 1 PSE</span><span>{inc.summary?.tier1 ?? 0}</span>
              </div>
              <div className="uad-pyramid-tier" style={{ width: '62%', background: '#d97706' }}>
                <span>Tier 2 PSE</span><span>{inc.summary?.tier2 ?? 0}</span>
              </div>
              <div className="uad-pyramid-tier" style={{ width: '76%', background: '#0284c7' }}>
                <span>Tier 3 Challenge</span><span>{inc.summary?.tier3 ?? 0}</span>
              </div>
              <div className="uad-pyramid-tier" style={{ width: '88%', background: '#4f46e5' }}>
                <span>Tier 4 Indicator</span><span>{inc.summary?.tier4 ?? 0}</span>
              </div>
              <div className="uad-pyramid-tier" style={{ width: '100%', background: '#15803d' }}>
                <span>Near Miss / Other</span><span>{(inc.summary?.nearMiss ?? 0) + (inc.summary?.other ?? 0)}</span>
              </div>
            </div>
            {(inc.summary?.pending ?? 0) > 0 && (
              <div style={{ marginTop: 8, textAlign: 'center', fontSize: '0.8rem' }}>
                <span className="uad-badge uad-badge-amber">Pending Classification: {inc.summary.pending}</span>
              </div>
            )}
          </div>

          <div className="uad-panel">
            <h3 className="uad-panel-title">API RP 754 PSER Rate Calculator</h3>
            <p className="uad-panel-sub">Process Safety Event Rate per exposure hours</p>
            {forPrint ? (
              <div style={{ marginTop: 10, fontSize: '0.82rem', color: '#475569' }}>
                Exposure Hours: <strong>{hoursNum.toLocaleString()}</strong> • Basis: <strong>{basisNum.toLocaleString()} hrs</strong>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
                <div className="uad-filter-field">
                  <label>Exposure Hours</label>
                  <input type="number" min="0" value={exposureHours} onChange={(e) => setExposureHours(e.target.value)} />
                </div>
                <div className="uad-filter-field">
                  <label>Rate Basis</label>
                  <select value={rateBasis} onChange={(e) => setRateBasis(Number(e.target.value))}>
                    <option value={200000}>200,000 hrs (OSHA)</option>
                    <option value={1000000}>1,000,000 hrs (IOGP)</option>
                  </select>
                </div>
              </div>
            )}
            <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
              <div className="uad-bar-meta"><span>Tier 1 PSER</span><strong>{calcPser(inc.summary?.tier1 ?? 0)}</strong></div>
              <div className="uad-bar-meta"><span>Tier 2 PSER</span><strong>{calcPser(inc.summary?.tier2 ?? 0)}</strong></div>
              <div className="uad-bar-meta"><span>Total LOPC Released</span><strong>{inc.summary?.totalLopcKg ?? 0} kg</strong></div>
              <div className="uad-bar-meta"><span>Direct Damage Cost</span><strong>${(inc.summary?.totalDirectCostUSD ?? 0).toLocaleString()}</strong></div>
              <div className="uad-bar-meta"><span>Overdue 7-Day Triage</span><span className="uad-badge uad-badge-red">{inc.summary?.overdueTriageCount ?? 0}</span></div>
            </div>
          </div>

          <div className="uad-panel">
            <h3 className="uad-panel-title">Root Cause Pareto (Why-Why RCA)</h3>
            {(inc.rootCausePareto || []).length === 0 ? (
              <div className="uad-empty">No finalized root causes recorded yet.</div>
            ) : (
              <div style={{ marginTop: 12 }}>
                {inc.rootCausePareto.map((rc) => {
                  const maxRc = Math.max(1, inc.rootCausePareto[0]?.count || 1);
                  return (
                    <div className="uad-bar-row" key={rc.name}>
                      <div className="uad-bar-meta">
                        <span>{rc.name}</span>
                        <strong>{rc.count}</strong>
                      </div>
                      <div className="uad-bar-track">
                        <div className="uad-bar-seg" style={{ width: `${pct(rc.count, maxRc)}%`, background: '#7c3aed' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="uad-panel">
          <h3 className="uad-panel-title">Monthly Incident &amp; Near-Miss Trend</h3>
          {monthlyTrend.length === 0 ? (
            <div className="uad-empty">No incident timeline data in selected range.</div>
          ) : (
            <div style={{ overflowX: forPrint ? 'visible' : 'auto', marginTop: 12 }}>
              <svg
                width={forPrint ? '100%' : svgWidth}
                height="200"
                viewBox={`0 0 ${svgWidth} 200`}
                preserveAspectRatio="xMinYMid meet"
                role="img"
                aria-label="Monthly incident chart"
              >
                {monthlyTrend.map((m, idx) => {
                  const x = 36 + idx * 72;
                  const barH = Math.round((m.total / maxMonthlyInc) * 125);
                  const y = 155 - barH;
                  return (
                    <g key={m.monthKey}>
                      <rect x={x} y={y} width="38" height={Math.max(4, barH)} rx="6" fill="var(--primary-light)">
                        <title>{`${m.label}: ${m.total} events (T1:${m.tier1}, T2:${m.tier2}, T3:${m.tier3}, NM:${m.nearMiss}, Pending:${m.pending || 0}) | LOPC: ${m.lopcKg} kg`}</title>
                      </rect>
                      <text x={x + 19} y={y - 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-primary)">
                        {m.total}
                      </text>
                      <text x={x + 19} y="177" textAnchor="middle" fontSize="10" fill="var(--text-secondary)">
                        {m.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="uad-page" ref={printRef}>
      {/* Header */}
      <div className="uad-header">
        <div>
          <h1 className="uad-title text-gradient">Enterprise PSM Analytics</h1>
          <p className="uad-subtitle">
            Cross-module Process Safety KPIs across PHA/HAZOP, LOPA, BowTie, MOC, Action Tracking &amp; API RP 754 Incidents
            {currentUser?.companyCode ? ` • Tenant: ${currentUser.companyCode}` : ''}
          </p>
        </div>

        <div className="uad-header-actions pa-no-print">
          {onBackToDashboard && (
            <button className="uad-btn" onClick={onBackToDashboard}>
              &larr; Dashboard
            </button>
          )}
          <button className="uad-btn" onClick={loadAnalytics} disabled={loading}>
            🔄 {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button className="uad-btn uad-btn-success" onClick={handleExportWorkbook} disabled={!data}>
            📊 Export Excel
          </button>
          <button
            className="uad-btn uad-btn-primary"
            onClick={() => printElementIsolated(printRef.current, 'Enterprise PSM Analytics Report')}
            disabled={!data}
          >
            🖨️ Print / PDF
          </button>
          {toggleTheme && (
            <button className="uad-btn" onClick={toggleTheme}>
              {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="uad-filter-bar pa-no-print">
        <div className="uad-filter-field">
          <label>Facility / Plant Unit</label>
          <select value={facility} onChange={(e) => { setFacility(e.target.value); setStudyId('all'); }}>
            <option value="all">All Facilities</option>
            {(data?.filters?.availableFacilities || []).map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
        <div className="uad-filter-field">
          <label>PHA Study Scope</label>
          <select value={studyId} onChange={(e) => setStudyId(e.target.value)}>
            <option value="all">All Accessible Studies</option>
            {(data?.filters?.availableStudies || [])
              .filter((s) => facility === 'all' || s.facility === facility)
              .map((s) => (
                <option key={s._id} value={s._id}>{s.studyName}</option>
              ))}
          </select>
        </div>
        <div className="uad-filter-field">
          <label>From Date</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className="uad-filter-field">
          <label>To Date</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>

      {error && (
        <div className="uad-panel" style={{ borderColor: '#dc2626', color: '#dc2626' }}>
          <strong>Error loading analytics:</strong> {error}
        </div>
      )}

      {/* Print-only Filter Summary Banner */}
      <div className="uad-print-only uad-print-meta">
        <strong>Report Scope:</strong> Facility: {facility === 'all' ? 'All Facilities' : facility} • Study: {studyId === 'all' ? 'All Studies' : studyId} • Date: {startDate || 'All'} to {endDate || 'Present'} • Generated: {new Date().toLocaleString()}
      </div>

      {/* Executive KPI Strip */}
      <div className="uad-kpi-grid">
        <div className="uad-kpi-card uad-health-card">
          <HealthGauge score={exec.psmHealthScore} />
          <div>
            <div className="uad-kpi-label">Plant PSM Health</div>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: 4 }}>
              {(exec.psmHealthScore || 0) >= 80 ? 'Strong Compliance' : (exec.psmHealthScore || 0) >= 60 ? 'Moderate Attention' : 'Action Required'}
            </div>
            <div className="uad-kpi-sub">Actions, Risk, Triage &amp; MOC</div>
          </div>
        </div>

        <div className="uad-kpi-card">
          <div className="uad-kpi-label">PHA Scenarios</div>
          <div className="uad-kpi-value">{exec.totalScenarios ?? 0}</div>
          <div className="uad-kpi-sub">
            {exec.totalStudies ?? 0} Studies •{' '}
            <span className={`uad-badge ${(exec.highResidualScenarios || 0) > 0 ? 'uad-badge-red' : 'uad-badge-green'}`}>
              {exec.highResidualScenarios ?? 0} High Residual
            </span>
          </div>
        </div>

        <div className="uad-kpi-card">
          <div className="uad-kpi-label">Unified Actions</div>
          <div className="uad-kpi-value">{exec.totalActions ?? 0}</div>
          <div className="uad-kpi-sub">
            {exec.actionClosureRate ?? 0}% Closed •{' '}
            <span className={`uad-badge ${(exec.overdueActions || 0) > 0 ? 'uad-badge-red' : 'uad-badge-green'}`}>
              {exec.overdueActions ?? 0} Overdue
            </span>
          </div>
        </div>

        <div className="uad-kpi-card">
          <div className="uad-kpi-label">MOC Pipeline</div>
          <div className="uad-kpi-value">{exec.activeMocs ?? 0}</div>
          <div className="uad-kpi-sub">
            Active of {exec.totalMocs ?? 0} •{' '}
            <span className={`uad-badge ${(exec.mocLongTempCount || 0) > 0 ? 'uad-badge-amber' : 'uad-badge-blue'}`}>
              {exec.mocLongTempCount ?? 0} Temp &gt;30d
            </span>
          </div>
        </div>

        <div className="uad-kpi-card">
          <div className="uad-kpi-label">API RP 754 PSE</div>
          <div className="uad-kpi-value">{exec.tier1And2Count ?? 0}</div>
          <div className="uad-kpi-sub">
            Tier 1+2 of {exec.totalIncidents ?? 0} Events
          </div>
        </div>

        <div className="uad-kpi-card">
          <div className="uad-kpi-label">PHA Revalidations</div>
          <div className="uad-kpi-value">{exec.phaRevalidationPendingCount ?? 0}</div>
          <div className="uad-kpi-sub">
            <span className={`uad-badge ${(exec.phaRevalidationPendingCount || 0) > 0 ? 'uad-badge-amber' : 'uad-badge-green'}`}>
              {(exec.phaRevalidationPendingCount || 0) > 0 ? 'Triggered by Incidents' : 'Up to Date'}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs (Screen Only) */}
      <div className="uad-tabs pa-no-print">
        {canPha && (
          <button className={`uad-tab ${activeTab === 'pha' ? 'active' : ''}`} onClick={() => setActiveTab('pha')}>
            📋 PHA &amp; Risk Matrix
          </button>
        )}
        {canLopaOrBowtie && (
          <button className={`uad-tab ${activeTab === 'lopa' ? 'active' : ''}`} onClick={() => setActiveTab('lopa')}>
            🎀 LOPA &amp; BowTie Barriers
          </button>
        )}
        {canMoc && (
          <button className={`uad-tab ${activeTab === 'moc' ? 'active' : ''}`} onClick={() => setActiveTab('moc')}>
            🔄 MOC Pipeline &amp; Cost
          </button>
        )}
        <button className={`uad-tab ${activeTab === 'actions' ? 'active' : ''}`} onClick={() => setActiveTab('actions')}>
          ⏱️ Actions &amp; CAPA SLA
        </button>
        {canIncident && (
          <button className={`uad-tab ${activeTab === 'incidents' ? 'active' : ''}`} onClick={() => setActiveTab('incidents')}>
            🛡️ Incidents &amp; API 754
          </button>
        )}
      </div>

      {loading && !data ? (
        <div className="uad-panel uad-empty">Loading enterprise PSM analytics...</div>
      ) : (
        <>
          {/* Interactive Tabbed View (Screen Only) */}
          <div className="uad-screen-only">
            {activeTab === 'pha' && renderPhaSection(false)}
            {activeTab === 'lopa' && renderLopaSection()}
            {activeTab === 'moc' && renderMocSection()}
            {activeTab === 'actions' && renderActionsSection()}
            {activeTab === 'incidents' && renderIncidentsSection(false)}
          </div>

          {/* Complete Multi-Module Report (Print / PDF Only) */}
          <div className="uad-print-only">
            {canPha && (
              <>
                <h2 className="uad-print-section-title">1. PHA &amp; Risk Matrix Analytics</h2>
                {renderPhaSection(true)}
              </>
            )}
            {canLopaOrBowtie && (
              <>
                <h2 className="uad-print-section-title">2. LOPA &amp; BowTie Barrier Health</h2>
                {renderLopaSection()}
              </>
            )}
            {canMoc && (
              <>
                <h2 className="uad-print-section-title">3. Management of Change (MOC) Pipeline &amp; Cost</h2>
                {renderMocSection()}
              </>
            )}
            <h2 className="uad-print-section-title">4. Unified Action Tracking &amp; CAPA SLA</h2>
            {renderActionsSection()}
            {canIncident && (
              <>
                <h2 className="uad-print-section-title">5. Incident Investigation &amp; API RP 754 Metrics</h2>
                {renderIncidentsSection(true)}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
