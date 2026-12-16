import React, { useState, useEffect } from 'react';
import './Api754HelpModal.css';

const INITIATING_EVENT_TABLE = [
  {
    category: 'Instrument / Control',
    event: 'BPCS Control Loop Failure (e.g. FIC, LIC, TIC, PIC)',
    typicalIef: '0.1 / yr (1 in 10 yrs)',
    notes: 'Most common process IE. Cannot also claim the same BPCS loop as an IPL.'
  },
  {
    category: 'Instrument / Control',
    event: 'Pressure Regulator / Control Valve Mechanical Failure',
    typicalIef: '0.1 / yr',
    notes: 'Failure in open/closed direction depending on fail-safe design.'
  },
  {
    category: 'Utilities',
    event: 'Cooling Water / Instrument Air / Power Failure (Plant-wide)',
    typicalIef: '0.1 – 1.0 / yr',
    notes: 'Use site-specific historical utility outage frequency where available.'
  },
  {
    category: 'Rotating / Static Equip.',
    event: 'Pump Mechanical Seal Failure / Flange Gasket Leak',
    typicalIef: '0.01 – 0.1 / yr',
    notes: 'Higher for severe service / high vibration; lower for welded piping.'
  },
  {
    category: 'Piping / Containment',
    event: 'Small Pipe Leak (≤ 10% cross-section) / Hose Failure',
    typicalIef: '1e-2 – 1e-3 / yr',
    notes: 'Loading/unloading hoses typically 1e-2 / yr; fixed piping ~1e-3 / yr per 100 m.'
  },
  {
    category: 'Piping / Containment',
    event: 'Catastrophic Piping / Vessel Rupture (Full Bore)',
    typicalIef: '1e-5 – 1e-6 / yr',
    notes: 'Only credible if corrosion, thermal shock, or overpressure mechanism exists.'
  },
  {
    category: 'Human Factors',
    event: 'Operator Error (Routine task, e.g. wrong valve alignment)',
    typicalIef: '0.1 / yr (1e-1)',
    notes: 'If performed frequently (>10x/yr) without interlocks, use 0.1 to 1.0 / yr.'
  },
  {
    category: 'Human Factors',
    event: 'Human Error during Rare / Non-Routine Task (Start-up/Shutdown)',
    typicalIef: '0.01 / yr (1e-2)',
    notes: 'Assumes written SOP & training; drops to 0.1 under high stress.'
  },
  {
    category: 'Mechanical / Relief',
    event: 'Spurious Opening of PSV or Failure of Check Valve',
    typicalIef: '0.01 – 0.1 / yr',
    notes: 'Check valves in fouling/slurry service have higher failure rates.'
  }
];

const IPL_REFERENCE_TABLE = [
  {
    layer: 'Basic Process Control System (BPCS)',
    pfd: '0.1',
    rrf: '10',
    category: 'Active / Preventive',
    notes: 'Max 1 BPCS credit per scenario. Must use independent sensor & final element from the Initiating Event.'
  },
  {
    layer: 'Operator Response to Independent Alarm',
    pfd: '0.1',
    rrf: '10',
    category: 'Human / Preventive',
    notes: 'Requires dedicated sensor/alarm (not from IE loop), written SOP, training, and >= 10–15 min response time.'
  },
  {
    layer: 'Safety Instrumented Function (SIF) – SIL 1',
    pfd: '0.1 (0.01–0.1)',
    rrf: '10 – 100',
    category: 'SIS / Preventive',
    notes: 'IEC 61511 certified loop (independent sensor, safety PLC, and shutoff valve) with periodic proof testing.'
  },
  {
    layer: 'Safety Instrumented Function (SIF) – SIL 2',
    pfd: '0.01 (0.001–0.01)',
    rrf: '100 – 1,000',
    category: 'SIS / Preventive',
    notes: 'Requires higher architectural fault tolerance (e.g. 1oo2 voting) and strict proof-test coverage.'
  },
  {
    layer: 'Safety Instrumented Function (SIF) – SIL 3',
    pfd: '0.001 (0.0001–0.001)',
    rrf: '1,000 – 10,000',
    category: 'SIS / Preventive',
    notes: 'High-integrity redundant SIS (e.g. 1oo2D / 2oo3); avoid if inherently safer design is practical.'
  },
  {
    layer: 'Pressure Relief Valve (PSV) / Rupture Disc',
    pfd: '0.01',
    rrf: '100',
    category: 'Mechanical / Preventive',
    notes: 'Must be properly sized for the worst-case scenario, non-plugging, and inspected on schedule.'
  },
  {
    layer: 'Physical Containment / Dike / Bund',
    pfd: '0.01',
    rrf: '100',
    category: 'Passive / Mitigative',
    notes: 'Credits liquid spill containment only (does NOT prevent toxic vapor cloud or indoor overpressure).'
  },
  {
    layer: 'Blast Wall / Flame Arrestor / Fireproofing',
    pfd: '0.01 – 0.1',
    rrf: '10 – 100',
    category: 'Passive / Mitigative',
    notes: 'Must be designed for the credible overpressure/flame speed and inspected periodically.'
  },
  {
    layer: 'Closed Flare / Scrubber / Dump System',
    pfd: '0.01 – 0.1',
    rrf: '10 – 100',
    category: 'Mitigative',
    notes: 'Credit only if header/scrubber has verified capacity for the relief load.'
  },
  {
    layer: 'Check Valve / Excess Flow Valve',
    pfd: '0.1',
    rrf: '10',
    category: 'Mechanical',
    notes: 'Single check valve max 0.1 (two independent in series = 0.01 only in clean service).'
  },
  {
    layer: 'Deluge / Water Spray / Fire Protection',
    pfd: '0.1',
    rrf: '10',
    category: 'Active / Mitigative',
    notes: 'Reduces consequence escalation (e.g. BLEVE/domino effect) but does NOT prevent initial LOPC.'
  }
];

const SIL_REQUIREMENTS_TABLE = [
  { rrf: '< 1 (or <= 1)', sil: 'Not Required (Tolerable)', pfdTarget: 'N/A — Risk <= RTF', action: 'Document existing IPLs; no additional SIF needed.', color: '#15803d', bg: '#dcfce7' },
  { rrf: '1 to < 10', sil: '< 1 (Admin / Non-SIS / BPCS)', pfdTarget: '0.1 – 1.0', action: 'Add 1 simple IPL (e.g., independent alarm, SOP, or mechanical check).', color: '#0369a1', bg: '#e0f2fe' },
  { rrf: '10 to < 100', sil: 'SIL 1', pfdTarget: '0.01 – 0.1', action: 'Implement SIL 1 SIF or two independent 0.1 IPLs / PSV (0.01).', color: '#b45309', bg: '#fef3c7' },
  { rrf: '100 to < 1,000', sil: 'SIL 2', pfdTarget: '0.001 – 0.01', action: 'Implement SIL 2 SIF (1oo2 / redundant hardware) or re-design.', color: '#c2410c', bg: '#ffedd5' },
  { rrf: '1,000 to < 10,000', sil: 'SIL 3', pfdTarget: '0.0001 – 0.001', action: 'Implement SIL 3 SIF + consider Inherently Safer Design (ISD).', color: '#b91c1c', bg: '#fee2e2' },
  { rrf: '>= 10,000', sil: 'SIL 4 (Process Re-design)', pfdTarget: '< 0.0001', action: 'SIL 4 is discouraged in process plants; redesign process/equipment.', color: '#7f1d1d', bg: '#fecaca' }
];

const CONDITIONAL_MODIFIERS = [
  {
    name: 'POI (Probability of Ignition)',
    symbol: 'POI / Pe',
    typical: '0.01 – 1.0 (Default: 1.0)',
    guidance: 'Probability that a flammable release ignites. Use 1.0 for toxic releases, materials above auto-ignition temp (AIT), pyrophorics, or large releases (>50 kg/s). Typical flammable vapor releases in classified zones range 0.05 – 0.3.'
  },
  {
    name: 'Time at Risk (Exposure)',
    symbol: 'Pt',
    typical: '0.01 – 1.0 (Default: 1.0)',
    guidance: 'Fraction of time the hazardous condition exists: Pt = (Operating Hours at Risk per Year) / 8760. Continuous plants = 1.0; batch step active 4 hrs/week = (4 × 52) / 8760 ≈ 0.024.'
  },
  {
    name: 'Occupancy (Personnel Presence)',
    symbol: 'Po',
    typical: '0.05 – 1.0 (Default: 1.0)',
    guidance: 'Fraction of time personnel are present in the hazard impact zone: Po = (Hours Occupied per Day) / 24. Continuously manned control room/area = 1.0; tank farm visited 1 hr/shift = 3/24 = 0.125. Use 1.0 for environmental/asset consequences.'
  }
];

const SEVEN_IPL_RULES = [
  { title: '1. Specificity', desc: 'The IPL must be specifically designed to prevent or mitigate the exact scenario consequence being analyzed.' },
  { title: '2. Independence', desc: 'Must be completely independent from the Initiating Event and every other credited IPL (no shared sensor, logic solver, valve, or operator).' },
  { title: '3. Dependability', desc: 'Must reliably reduce the scenario frequency by at least a factor of 10 (PFD <= 0.1) with documented failure data.' },
  { title: '4. Auditability', desc: 'Must be subject to regular functional testing, inspection, calibration, and audit records (MOC-controlled).' },
  { title: '5. Effectiveness', desc: 'Response time and capacity must be fast/large enough to stop the hazard before the consequence occurs.' },
  { title: '6. Management of Change', desc: 'Any bypass, setpoint change, or decommissioning requires formal MOC review and compensating measures.' },
  { title: '7. Common-Cause Check', desc: 'Verify utilities (power, instrument air) or extreme conditions (fire, freezing) cannot simultaneously disable the IE and IPL.' }
];

const formatCalcFreq = (val) => {
  if (!isFinite(val) || val === 0) return '0';
  if (Math.abs(val) < 0.0001 || Math.abs(val) >= 100000) return val.toExponential(2);
  return parseFloat(val.toFixed(6)).toString();
};

export default function LopaHelpModal({ isOpen, onClose, initialTab = 'workflow' }) {
  const [activeTab, setActiveTab] = useState(initialTab || 'workflow');

  // Interactive LOPA Quick Calculator State
  const [calc, setCalc] = useState({
    ief: '0.1',
    poi: '0.1',
    timeAtRisk: '1',
    occupancy: '1',
    ipl1: '0.1',
    ipl2: '0.01',
    ipl3: '1',
    rtf: '0.00001'
  });

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'workflow');
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const iefNum = parseFloat(calc.ief) || 0;
  const poiNum = parseFloat(calc.poi) || 1;
  const timeNum = parseFloat(calc.timeAtRisk) || 1;
  const occNum = parseFloat(calc.occupancy) || 1;
  const ipl1Num = parseFloat(calc.ipl1) || 1;
  const ipl2Num = parseFloat(calc.ipl2) || 1;
  const ipl3Num = parseFloat(calc.ipl3) || 1;
  const rtfNum = parseFloat(calc.rtf) || 0;

  const mef = iefNum * poiNum * timeNum * occNum * ipl1Num * ipl2Num * ipl3Num;
  const rrf = (mef > 0 && rtfNum > 0) ? (mef / rtfNum) : 0;

  const getCalcSilBadge = (r) => {
    if (!r || r <= 1) return { label: 'Tolerable (No SIL Required)', bg: '#dcfce7', color: '#15803d' };
    if (r < 10) return { label: 'SIL <1 (Admin / Non-SIS IPL)', bg: '#e0f2fe', color: '#0369a1' };
    if (r < 100) return { label: 'Target: SIL 1', bg: '#fef3c7', color: '#b45309' };
    if (r < 1000) return { label: 'Target: SIL 2', bg: '#ffedd5', color: '#c2410c' };
    if (r < 10000) return { label: 'Target: SIL 3', bg: '#fee2e2', color: '#b91c1c' };
    return { label: 'Target: SIL 4 (Redesign)', bg: '#fecaca', color: '#7f1d1d' };
  };

  const silBadge = getCalcSilBadge(rrf);

  return (
    <div className="api754-modal-overlay" onClick={onClose}>
      <div className="api754-modal-card" style={{ maxWidth: '1040px' }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="api754-modal-header">
          <div>
            <h2 className="api754-header-title">
              <span>📘</span> LOPA Methodology, CCPS / IEC 61511 Reference &amp; Calculator
            </h2>
            <p className="api754-header-subtitle">
              Layer of Protection Analysis — Initiating Events (IEF), Conditional Modifiers (POI), IPL Independence, RRF, Target SIL &amp; Worksheet Guide
            </p>
          </div>
          <button type="button" className="api754-close-btn" onClick={onClose} title="Close">
            ×
          </button>
        </div>

        {/* Tabs */}
        <div className="api754-tabs-strip">
          <button
            type="button"
            className={`api754-tab-btn ${activeTab === 'workflow' ? 'active' : ''}`}
            onClick={() => setActiveTab('workflow')}
          >
            <span>🧭</span> Overview &amp; Workflow
          </button>
          <button
            type="button"
            className={`api754-tab-btn ${activeTab === 'ief' ? 'active' : ''}`}
            onClick={() => setActiveTab('ief')}
          >
            <span>⚡</span> Initiating Events (IEF)
          </button>
          <button
            type="button"
            className={`api754-tab-btn ${activeTab === 'formulas' ? 'active' : ''}`}
            onClick={() => setActiveTab('formulas')}
          >
            <span>🧮</span> Formulas, POI &amp; SIL
          </button>
          <button
            type="button"
            className={`api754-tab-btn ${activeTab === 'ipl' ? 'active' : ''}`}
            onClick={() => setActiveTab('ipl')}
          >
            <span>🛡️</span> IPL Rules &amp; PFD Table
          </button>
          <button
            type="button"
            className={`api754-tab-btn ${activeTab === 'calculator' ? 'active' : ''}`}
            onClick={() => setActiveTab('calculator')}
          >
            <span>🧪</span> Live Quick Calculator
          </button>
        </div>

        {/* Body */}
        <div className="api754-modal-body">
          {/* TAB 1: WORKFLOW & WORKSHEET GUIDE */}
          {activeTab === 'workflow' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: '#f0f9ff', padding: '16px 20px', borderRadius: '12px', border: '1px solid #bae6fd' }}>
                <h3 style={{ margin: '0 0 8px 0', fontSize: '1rem', fontWeight: '800', color: '#0369a1' }}>
                  What is LOPA (Layer of Protection Analysis)?
                </h3>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#0f172a', lineHeight: 1.6 }}>
                  LOPA is a <strong>semi-quantitative risk assessment method</strong> (CCPS / IEC 61511) used after qualitative HAZOP/PHA to verify whether existing independent safeguards (<strong>IPLs</strong>) reduce the frequency of a high-consequence scenario below the organization&apos;s <strong>Risk Tolerance Frequency (RTF)</strong>. If a risk gap remains (<strong>RRF &gt; 1</strong>), LOPA determines the required <strong>Target SIL</strong> or additional protection layers.
                </p>
              </div>

              <div className="api754-diagnostic-card" style={{ background: '#ffffff', borderColor: '#cbd5e1' }}>
                <div className="api754-diagnostic-header" style={{ borderColor: '#e2e8f0' }}>
                  <h3 className="api754-diagnostic-title" style={{ color: '#1e3a8a' }}>
                    <span>📋</span> 7-Step Worksheet Execution Guide
                  </h3>
                </div>
                <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '0.84rem', lineHeight: '1.75', color: '#1e293b' }}>
                  <li>
                    <strong>Flag Scenario in PHA Worksheet:</strong> Check the <strong>LOPA</strong> box on any high-severity / high-risk consequence row in PHA Worksheet. Use <strong>⚙️ MAPPING</strong> to customize which PHA fields map to Scenario, IE, IPL, and Severity.
                  </li>
                  <li>
                    <strong>Set Initiating Event Frequency (IEF):</strong> Enter annual failure rate (events/yr, e.g., <code>0.1</code> for once in 10 years). Refer to the <em>Initiating Events (IEF)</em> tab for CCPS benchmarks.
                  </li>
                  <li>
                    <strong>Apply Conditional Modifiers (CM):</strong> Enter <strong>POI</strong> (Probability of Ignition), <strong>Time at Risk</strong>, and <strong>Occupancy</strong> (leave at <code>1</code> for conservative analysis or non-flammable/continuous cases).
                  </li>
                  <li>
                    <strong>Manage IPLs (Editable, Fetchable &amp; Addable):</strong> Each IPL has a unique ID (<code>IPL-1</code>, <code>IPL-2</code>...). Edit text/PFD inline, click <strong>📥 Fetch</strong> to pull Safeguards (<code>SG#</code>) or BowTie Barriers (<code>PB#/MB#</code>), or click <strong>+ Add IPL</strong> to stack multiple independent layers.
                  </li>
                  <li>
                    <strong>Apply Risk Tolerance Frequency (RTF):</strong> Click <strong>🎯</strong> inside the Tolerance cell or configure your plant matrix via <strong>🎯 MATRIX</strong> to auto-fill RTF by Severity.
                  </li>
                  <li>
                    <strong>Evaluate RRF &amp; Target SIL:</strong> The sheet auto-calculates <code>MEF</code> and <code>RRF = MEF / RTF</code>. If <code>RRF &gt; 1</code> (highlighted red), click <strong>⚡</strong> to apply the suggested Target SIL.
                  </li>
                  <li>
                    <strong>Close Gap with Recommendations &amp; Remarks:</strong> Add proposed SIFs / Recommendations (numbered <code>LR1, LR2...</code>, synced automatically with the <strong>LOPA</strong> tab in Recommendations Registry) and document assumptions in <strong>Remarks</strong>.
                  </li>
                </ol>
              </div>

              <div className="api754-trigger-grid">
                <div className="api754-trigger-card">
                  <div className="api754-trigger-title"><span>↔️</span> Adjustable Column Widths</div>
                  <div className="api754-trigger-desc">
                    Drag the vertical divider on the right edge of any table header to widen or shrink columns. Saved automatically in browser storage; click <strong>↺ RESET WIDTHS</strong> anytime.
                  </div>
                </div>
                <div className="api754-trigger-card">
                  <div className="api754-trigger-title"><span>⚡</span> Standard vs CCPS / IEC Format</div>
                  <div className="api754-trigger-desc">
                    Switch between <strong>Standard (PSM)</strong> labels and <strong>CCPS / IEC 61511</strong> industrial notation (<code>IEF</code>, <code>POI</code>, <code>MEF</code>, <code>RTF</code>, <code>FMF</code>, <code>Target SIL</code>).
                  </div>
                </div>
                <div className="api754-trigger-card">
                  <div className="api754-trigger-title"><span>📥</span> Export Ready (CSV &amp; PDF)</div>
                  <div className="api754-trigger-desc">
                    Export the complete LOPA worksheet—including unique <code>IPL-#</code>, <code>LR#</code> numbers, POI modifiers, RRF, Target SIL, and Remarks—to Landscape PDF or CSV.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: INITIATING EVENTS (IEF) */}
          {activeTab === 'ief' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ background: '#fffbeb', padding: '14px 18px', borderRadius: '10px', border: '1px solid #fde68a' }}>
                <strong style={{ fontSize: '0.86rem', color: '#92400e' }}>
                  CCPS Guidelines for Initiating Event Frequencies (IEF, per year):
                </strong>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#78350f', lineHeight: 1.55 }}>
                  An Initiating Event (IE) is the minimum combination of events or failures that starts the accident sequence.
                  <strong> Important Rule:</strong> Do NOT apply conditional modifiers to the IE itself if they are already baked into historical failure data, and NEVER double-count the initiating device as an IPL.
                </p>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="api754-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Initiating Event Description</th>
                      <th style={{ textAlign: 'center' }}>Typical IEF (/yr)</th>
                      <th>Engineering Basis &amp; Application Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {INITIATING_EVENT_TABLE.map((row, idx) => (
                      <tr key={idx}>
                        <td><span style={{ fontWeight: 700, color: '#1e3a8a' }}>{row.category}</span></td>
                        <td style={{ fontWeight: 600 }}>{row.event}</td>
                        <td style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 800, color: '#b45309' }}>{row.typicalIef}</td>
                        <td style={{ color: '#475569' }}>{row.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: FORMULAS, POI & SIL */}
          {activeTab === 'formulas' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div style={{ background: '#0f172a', color: '#f8fafc', padding: '16px 20px', borderRadius: '10px', fontFamily: 'monospace', fontSize: '0.84rem', lineHeight: 1.9 }}>
                <div><strong style={{ color: '#38bdf8' }}>MEF (Mitigated Event Frequency):</strong> IEF &times; POI &times; Time at Risk &times; Occupancy &times; (IPL<sub>1</sub> PFD &times; IPL<sub>2</sub> PFD &times; &hellip;)</div>
                <div><strong style={{ color: '#34d399' }}>RRF (Risk Reduction Factor):</strong> MEF &divide; RTF (Tolerance)</div>
                <div><strong style={{ color: '#fbbf24' }}>FMF (Final Mitigated Freq):</strong> MEF &times; (Rec<sub>1</sub> PFD &times; Rec<sub>2</sub> PFD &times; &hellip;)</div>
                <div><strong style={{ color: '#c084fc' }}>Residual RRF:</strong> FMF &divide; RTF &nbsp;&nbsp;|&nbsp;&nbsp; <strong>Goal:</strong> Residual RRF &le; 1.0 (or FMF &le; RTF)</div>
              </div>

              {/* Worked Numerical Example */}
              <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '10px', padding: '14px 18px' }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#166534', marginBottom: '6px' }}>
                  📐 Worked Example: Solvent Tank Overfill → Vapor Cloud Ignition
                </div>
                <div style={{ fontSize: '0.81rem', color: '#14532d', lineHeight: 1.65 }}>
                  <strong>Given:</strong> Level Control Failure (<code>IEF = 0.1 / yr</code>), Flammable release ignition (<code>POI = 0.1</code>), Continuous operation (<code>Pt = 1.0</code>), Manned area (<code>Po = 0.5</code>), Existing IPLs: High Level Alarm + Operator (<code>PFD = 0.1</code>) &amp; Overflow Check (<code>PFD = 1.0</code>, not independent). Target <code>RTF = 1e-5 / yr</code>.<br />
                  <strong>Calculation:</strong> <code>MEF = 0.1 &times; 0.1 &times; 1.0 &times; 0.5 &times; 0.1 = 5.0 &times; 10<sup>-4</sup> / yr</code>.<br />
                  <strong>Risk Gap:</strong> <code>RRF = 5.0 &times; 10<sup>-4</sup> / 1.0 &times; 10<sup>-5</sup> = 50</code> &rarr; Requires <strong>SIL 1</strong> (Target PFD &le; 0.02, e.g., independent LAHH SIS trip with PFD = <code>0.01</code>).<br />
                  <strong>With Recommendation:</strong> <code>FMF = 5.0 &times; 10<sup>-4</sup> &times; 0.01 = 5.0 &times; 10<sup>-6</sup> / yr</code> &rarr; <code>Residual RRF = 0.5 (&le; 1.0)</code> &rarr; <strong>Tolerable!</strong>
                </div>
              </div>

              <div>
                <h4 style={{ margin: '0 0 8px 0', fontSize: '0.92rem', color: '#0f172a' }}>Conditional Modifiers (CM) — POI, Time at Risk &amp; Occupancy</h4>
                <table className="api754-table">
                  <thead>
                    <tr>
                      <th>Modifier</th>
                      <th>Symbol</th>
                      <th>Typical Range</th>
                      <th>Engineering Guidance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CONDITIONAL_MODIFIERS.map((cm, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700 }}>{cm.name}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{cm.symbol}</td>
                        <td>{cm.typical}</td>
                        <td style={{ color: '#475569' }}>{cm.guidance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 style={{ margin: '0 0 8px 0', fontSize: '0.92rem', color: '#0f172a' }}>IEC 61511 SIL Classification &amp; Required Actions</h4>
                <table className="api754-table">
                  <thead>
                    <tr>
                      <th>Calculated RRF</th>
                      <th>Target SIL Level</th>
                      <th>Target PFDavg</th>
                      <th>Recommended Engineering Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SIL_REQUIREMENTS_TABLE.map((row, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700 }}>{row.rrf}</td>
                        <td>
                          <span style={{ background: row.bg, color: row.color, padding: '2px 8px', borderRadius: '6px', fontWeight: 700 }}>
                            {row.sil}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{row.pfdTarget}</td>
                        <td style={{ color: '#475569' }}>{row.action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: IPL RULES & PFD TABLE */}
          {activeTab === 'ipl' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '0.92rem', fontWeight: '800', color: '#1e3a8a' }}>
                  7 Mandatory CCPS Criteria for Any Independent Protection Layer (IPL):
                </h4>
                <div className="api754-trigger-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                  {SEVEN_IPL_RULES.map((rule, idx) => (
                    <div key={idx} className="api754-trigger-card" style={{ padding: '12px' }}>
                      <div className="api754-trigger-title" style={{ fontSize: '0.82rem', color: '#0369a1' }}>{rule.title}</div>
                      <div className="api754-trigger-desc" style={{ fontSize: '0.78rem' }}>{rule.desc}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 style={{ margin: '0 0 8px 0', fontSize: '0.92rem', color: '#0f172a' }}>Typical Protection Layer PFD &amp; RRF Values</h4>
                <div style={{ overflowX: 'auto' }}>
                  <table className="api754-table">
                    <thead>
                      <tr>
                        <th>Protection Layer Type</th>
                        <th>Category</th>
                        <th style={{ textAlign: 'center' }}>Typical PFD</th>
                        <th style={{ textAlign: 'center' }}>RRF Credit</th>
                        <th>Independence &amp; Audit Requirements</th>
                      </tr>
                    </thead>
                    <tbody>
                      {IPL_REFERENCE_TABLE.map((item, idx) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 700 }}>{item.layer}</td>
                          <td><span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>{item.category}</span></td>
                          <td style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 800, color: '#0369a1' }}>{item.pfd}</td>
                          <td style={{ textAlign: 'center', fontWeight: 700 }}>{item.rrf}</td>
                          <td style={{ color: '#475569' }}>{item.notes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: INTERACTIVE LIVE CALCULATOR */}
          {activeTab === 'calculator' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: '#f8fafc', padding: '14px 18px', borderRadius: '10px', border: '1px solid #cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>Interactive LOPA What-If Sandbox</strong>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Test frequencies, POI, and IPL credits before entering them into your worksheet.</div>
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="api754-tab-btn"
                    style={{ background: '#e0f2fe', color: '#0369a1', fontSize: '0.75rem', padding: '5px 10px' }}
                    onClick={() => setCalc({ ief: '0.1', poi: '0.1', timeAtRisk: '1', occupancy: '0.5', ipl1: '0.1', ipl2: '1', ipl3: '1', rtf: '0.00001' })}
                  >
                    Preset: Flammable Overfill
                  </button>
                  <button
                    type="button"
                    className="api754-tab-btn"
                    style={{ background: '#fef3c7', color: '#92400e', fontSize: '0.75rem', padding: '5px 10px' }}
                    onClick={() => setCalc({ ief: '0.1', poi: '1', timeAtRisk: '1', occupancy: '1', ipl1: '0.1', ipl2: '0.01', ipl3: '1', rtf: '0.00001' })}
                  >
                    Preset: Toxic / Runaway
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
                {[
                  { key: 'ief', label: 'IEF (per year)', hint: 'e.g. 0.1' },
                  { key: 'poi', label: 'POI (Prob. of Ignition)', hint: '0.01 – 1.0' },
                  { key: 'timeAtRisk', label: 'Time at Risk (Pt)', hint: '0.01 – 1.0' },
                  { key: 'occupancy', label: 'Occupancy (Po)', hint: '0.1 – 1.0' },
                  { key: 'ipl1', label: 'IPL 1 PFD', hint: 'e.g. 0.1 (BPCS/Alarm)' },
                  { key: 'ipl2', label: 'IPL 2 PFD', hint: 'e.g. 0.01 (PSV)' },
                  { key: 'ipl3', label: 'IPL 3 PFD', hint: '1 if unused' },
                  { key: 'rtf', label: 'RTF (Tolerance / yr)', hint: 'e.g. 0.00001 (1e-5)' }
                ].map(f => (
                  <div key={f.key} style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px 12px' }}>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '4px', textTransform: 'uppercase' }}>
                      {f.label}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={calc[f.key]}
                      onChange={(e) => setCalc(prev => ({ ...prev, [f.key]: e.target.value }))}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #fcd34d', background: '#fffdf5', fontWeight: 700, fontSize: '0.9rem', boxSizing: 'border-box' }}
                    />
                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '3px' }}>{f.hint}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '10px', padding: '14px' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0369a1', textTransform: 'uppercase' }}>Mitigated Event Freq (MEF)</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', fontFamily: 'monospace', marginTop: '4px' }}>
                    {formatCalcFreq(mef)} / yr
                  </div>
                </div>
                <div style={{ background: rrf > 1 ? '#fef2f2' : '#f0fdf4', border: `1px solid ${rrf > 1 ? '#fca5a5' : '#86efac'}`, borderRadius: '10px', padding: '14px' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: rrf > 1 ? '#b91c1c' : '#15803d', textTransform: 'uppercase' }}>Risk Reduction Factor (RRF)</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: rrf > 1 ? '#b91c1c' : '#15803d', fontFamily: 'monospace', marginTop: '4px' }}>
                    {rrf ? (rrf >= 100 ? rrf.toFixed(0) : rrf.toFixed(2)) : '—'}
                  </div>
                </div>
                <div style={{ background: silBadge.bg, border: '1px solid rgba(0,0,0,0.08)', borderRadius: '10px', padding: '14px' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: silBadge.color, textTransform: 'uppercase' }}>SIL Assessment</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 800, color: silBadge.color, marginTop: '6px' }}>
                    {silBadge.label}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="api754-modal-footer">
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Reference: CCPS Guidelines for Layer of Protection Analysis (LOPA) &amp; IEC 61511 / ANSI/ISA-84
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#1e3a8a',
              color: '#ffffff',
              border: 'none',
              padding: '8px 20px',
              borderRadius: '8px',
              fontWeight: '700',
              fontSize: '0.84rem',
              cursor: 'pointer'
            }}
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
}
