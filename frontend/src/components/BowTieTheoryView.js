import React from 'react';
import './BowTieTheoryView.css';

const CORE_ELEMENTS = [
  {
    num: '1',
    title: 'Hazard',
    position: 'Top of the Knot',
    color: 'amber',
    description:
      'An operation, energy source, or material with the inherent potential to cause harm if containment or control is lost.'
  },
  {
    num: '2',
    title: 'Top Event (Initiating Event)',
    position: 'Center "Knot"',
    color: 'red',
    description:
      'The critical point where control over the hazard is lost—before severe impacts unfold (e.g., pipe rupture or toxic gas release).'
  },
  {
    num: '3',
    title: 'Threats (Potential Causes)',
    position: 'Left Wing',
    color: 'blue',
    description:
      'Credible initiating mechanisms or failures capable of triggering the Top Event (e.g., corrosion, overpressure, or mechanical impact).'
  },
  {
    num: '4',
    title: 'Preventive Barriers',
    position: 'Left Side (Proactive)',
    color: 'cyan',
    description:
      'Safeguards positioned between threats and the Top Event to block escalation before loss of control occurs (e.g., relief valves, interlocks, scheduled inspections).'
  },
  {
    num: '5',
    title: 'Consequences',
    position: 'Right Wing',
    color: 'rose',
    description:
      'Potential adverse outcomes—safety, environmental, or asset impacts—if the Top Event escalates unchecked (e.g., fire, explosion, toxic exposure).'
  },
  {
    num: '6',
    title: 'Mitigative Barriers',
    position: 'Right Side (Reactive)',
    color: 'orange',
    description:
      'Controls deployed after the Top Event to limit escalation and reduce consequence severity (e.g., fire suppression, gas detection, emergency evacuation).'
  }
];

const WORKSHEET_GENERAL_FIELDS = [
  { item: 'Plant / Unit', desc: 'Operating facility or process unit identifier' },
  { item: 'Process Area', desc: 'Specific section or node within the unit' },
  { item: 'Equipment / System', desc: 'Primary vessel, piping, or system under review' },
  { item: 'Bow-Tie No.', desc: 'Unique document control reference number' },
  { item: 'Hazard', desc: 'Source of potential harm (energy, chemical, or condition)' },
  { item: 'Top Event', desc: 'Point where control over the hazard is lost' },
  { item: 'Prepared By / Team Leader', desc: 'Facilitator and multidisciplinary study team' },
  { item: 'Date / P&ID Ref / Rev No.', desc: 'Study date, drawing reference, and revision status' }
];

const LIFECYCLE_LINKS = [
  { name: 'PHA', detail: 'Process Hazard Analysis scenarios & deviations' },
  { name: 'LOPA', detail: 'Layer of Protection Analysis & IPL verification' },
  { name: 'SCE Register', detail: 'Safety Critical Equipment tracking' },
  { name: 'Mechanical Integrity', detail: 'Inspection, testing & preventive maintenance' },
  { name: 'Emergency Response Plan', detail: 'Mitigative recovery & evacuation readiness' },
  { name: 'MOC', detail: 'Management of Change impact reviews' }
];

const BowTieTheoryView = ({ onBackToHub }) => {
  return (
    <div className="bowtie-theory-page">
      {/* Hero Banner */}
      <div className="bowtie-theory-hero">
        <div className="bowtie-theory-hero-text">
          <span className="bowtie-theory-kicker">PSM Methodology &amp; Reference Guide</span>
          <h1>🎀 Bow-Tie Analysis — Theory &amp; Framework</h1>
          <p>
            Bow-Tie Analysis is a visual Process Hazard Analysis (PHA) methodology that merges{' '}
            <strong>Fault Tree Analysis (FTA)</strong> on the left with{' '}
            <strong>Event Tree Analysis (ETA)</strong> on the right into one unified risk framework.
            It maps how a hazard can escalate into an unwanted event and its resulting impacts,
            alongside the safeguards that prevent or limit harm.
          </p>
          <p>
            Named for its distinctive bow-tie geometry—narrowing at a central critical event and
            branching outward to causes on the left and outcomes on the right—it stands out as a
            single diagram that displays both <strong>proactive (preventive)</strong> and{' '}
            <strong>reactive (mitigative)</strong> controls together. This makes it especially
            effective for managing <strong>Major Accident Hazards (MAHs)</strong> and pinpointing{' '}
            <strong>Safety Critical Equipment (SCE)</strong> and{' '}
            <strong>Safety Critical Tasks (SCT)</strong>.
          </p>
        </div>
        {onBackToHub && (
          <div className="bowtie-theory-hero-actions">
            <button type="button" className="btn-bowtie-primary" onClick={onBackToHub}>
              ← Back to BowTie Hub
            </button>
          </div>
        )}
      </div>

      {/* Section 1: Full-Width Conceptual Diagram */}
      <section className="bowtie-theory-card">
        <div className="bowtie-theory-card-header">
          <h2>Structure of the Bow-Tie Diagram</h2>
          <span>Read from left to right: Prevention (left) → Top Event (knot) → Recovery (right)</span>
        </div>
        <div className="bowtie-diagram-card bowtie-cy-preview-bg">
          <div className="bowtie-diagram-wings-label">
            <span className="wing-prev">◀ PROACTIVE / PREVENTION (Fault Tree Side)</span>
            <span className="wing-rec">REACTIVE / RECOVERY (Event Tree Side) ▶</span>
          </div>
          <svg
            viewBox="0 0 1060 390"
            className="bowtie-theory-svg"
            role="img"
            aria-label="Bow-Tie conceptual diagram matching the app's generated BowTie style"
          >
            <defs>
              <linearGradient id="btRedGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ef4444" />
                <stop offset="100%" stopColor="#b91c1c" />
              </linearGradient>
              <linearGradient id="btBlueGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b82f6" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
              <linearGradient id="btPurpleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#6d28d9" />
              </linearGradient>
              <linearGradient id="btAmberGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>
              <marker id="btArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker id="btArrowEf" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
              </marker>
            </defs>

            {/* Hazard Box (Top) */}
            <rect x="445" y="10" width="170" height="46" rx="8" fill="#fef08a" stroke="#eab308" strokeWidth="2.5" />
            <text x="530" y="30" textAnchor="middle" fontSize="12" fontWeight="700" fill="#854d0e">(1) Hazard</text>
            <text x="530" y="46" textAnchor="middle" fontSize="10" fill="#713f12">Source of Potential Harm</text>
            <line x1="530" y1="56" x2="530" y2="106" stroke="#94a3b8" strokeWidth="3" strokeDasharray="5,4" markerEnd="url(#btArrowEf)" />

            {/* Orthogonal Taxi Main Edges - Left Side (Threats -> Barriers -> Top Event) */}
            {/* Row 1 Left */}
            <line x1="175" y1="115" x2="226" y2="115" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />
            <path d="M 370 115 L 415 115 L 415 178 L 456 178" fill="none" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />

            {/* Row 2 Left */}
            <line x1="175" y1="255" x2="226" y2="255" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />
            <path d="M 370 255 L 415 255 L 415 192 L 456 192" fill="none" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />

            {/* Orthogonal Taxi Main Edges - Right Side (Top Event -> Barriers -> Consequences) */}
            {/* Row 1 Right */}
            <path d="M 600 178 L 645 178 L 645 115 L 686 115" fill="none" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />
            <line x1="830" y1="115" x2="881" y2="115" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />

            {/* Row 2 Right */}
            <path d="M 600 192 L 645 192 L 645 255 L 686 255" fill="none" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />
            <line x1="830" y1="255" x2="881" y2="255" stroke="#94a3b8" strokeWidth="3.5" markerEnd="url(#btArrow)" />

            {/* Escalation Factor Dashed Edges */}
            <line x1="300" y1="145" x2="300" y2="180" stroke="#cbd5e1" strokeWidth="2.5" strokeDasharray="6,4" markerEnd="url(#btArrowEf)" />
            <line x1="760" y1="285" x2="760" y2="318" stroke="#cbd5e1" strokeWidth="2.5" strokeDasharray="6,4" markerEnd="url(#btArrowEf)" />

            {/* (3) Causes / Threats - Blue Gradient Round Rects */}
            <rect x="20" y="85" width="155" height="60" rx="10" fill="url(#btBlueGrad)" stroke="#bfdbfe" strokeWidth="2" />
            <text x="97.5" y="111" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#ffffff">(3) Threat / Cause</text>
            <text x="97.5" y="129" textAnchor="middle" fontSize="10.5" fill="#dbeafe">e.g., Overpressure</text>

            <rect x="20" y="225" width="155" height="60" rx="10" fill="url(#btBlueGrad)" stroke="#bfdbfe" strokeWidth="2" />
            <text x="97.5" y="251" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#ffffff">(3) Threat / Cause</text>
            <text x="97.5" y="269" textAnchor="middle" fontSize="10.5" fill="#dbeafe">e.g., Corrosion</text>

            {/* (4) Preventive Barriers - White Round Rects with Risk Colored Borders */}
            <rect x="230" y="85" width="140" height="60" rx="10" fill="#ffffff" stroke="#10b981" strokeWidth="3" />
            <text x="300" y="111" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">(4) Preventive Barrier</text>
            <text x="300" y="128" textAnchor="middle" fontSize="10.5" fill="#475569">e.g., Relief Valve (PSV)</text>

            <rect x="230" y="225" width="140" height="60" rx="10" fill="#ffffff" stroke="#f59e0b" strokeWidth="3" />
            <text x="300" y="251" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">(4) Preventive Barrier</text>
            <text x="300" y="268" textAnchor="middle" fontSize="10.5" fill="#475569">e.g., Thickness Check</text>

            {/* Escalation Factor under Left Barrier */}
            <rect x="232" y="184" width="136" height="46" rx="9" fill="url(#btAmberGrad)" stroke="#fde68a" strokeWidth="2" />
            <text x="300" y="204" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">Degradation Factor</text>
            <text x="300" y="219" textAnchor="middle" fontSize="9.5" fill="#fef3c7">e.g., Valve Fouling</text>

            {/* (2) Top Event - Red Gradient Circle */}
            <circle cx="530" cy="185" r="70" fill="url(#btRedGrad)" stroke="#fca5a5" strokeWidth="4" />
            <text x="530" y="176" textAnchor="middle" fontSize="14.5" fontWeight="800" fill="#ffffff">(2) Top Event</text>
            <text x="530" y="196" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#fee2e2">Loss of Control</text>
            <text x="530" y="212" textAnchor="middle" fontSize="10" fill="#fecaca">(e.g., Pipe Rupture)</text>

            {/* (6) Mitigative Barriers - White Round Rects with Risk Colored Borders */}
            <rect x="690" y="85" width="140" height="60" rx="10" fill="#ffffff" stroke="#f97316" strokeWidth="3" />
            <text x="760" y="111" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">(6) Mitigative Barrier</text>
            <text x="760" y="128" textAnchor="middle" fontSize="10.5" fill="#475569">e.g., Gas Detection</text>

            <rect x="690" y="225" width="140" height="60" rx="10" fill="#ffffff" stroke="#ef4444" strokeWidth="3" />
            <text x="760" y="251" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">(6) Mitigative Barrier</text>
            <text x="760" y="268" textAnchor="middle" fontSize="10.5" fill="#475569">e.g., Fire Deluge</text>

            {/* Escalation Factor under Right Barrier */}
            <rect x="692" y="322" width="136" height="46" rx="9" fill="url(#btAmberGrad)" stroke="#fde68a" strokeWidth="2" />
            <text x="760" y="342" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">Degradation Factor</text>
            <text x="760" y="357" textAnchor="middle" fontSize="9.5" fill="#fef3c7">e.g., Nozzle Blockage</text>

            {/* (5) Consequences - Purple Gradient Round Rects */}
            <rect x="885" y="85" width="155" height="60" rx="10" fill="url(#btPurpleGrad)" stroke="#ddd6fe" strokeWidth="2" />
            <text x="962.5" y="111" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#ffffff">(5) Consequence</text>
            <text x="962.5" y="129" textAnchor="middle" fontSize="10.5" fill="#ede9fe">e.g., Toxic Exposure</text>

            <rect x="885" y="225" width="155" height="60" rx="10" fill="url(#btPurpleGrad)" stroke="#ddd6fe" strokeWidth="2" />
            <text x="962.5" y="251" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#ffffff">(5) Consequence</text>
            <text x="962.5" y="269" textAnchor="middle" fontSize="10.5" fill="#ede9fe">e.g., Fire / Asset Damage</text>
          </svg>
        </div>
      </section>

      {/* Section 2: Core Elements & Barrier Assurance */}
      <section className="bowtie-theory-card">
        <div className="bowtie-theory-card-header">
          <h2>Core Elements &amp; Barrier Assurance</h2>
          <span>Six structural building blocks plus ongoing safeguard reliability controls</span>
        </div>
        <div className="bowtie-elements-grid-full">
          {CORE_ELEMENTS.map((el) => (
            <div key={el.num} className={`bowtie-element-card ${el.color}`}>
              <div className="bowtie-element-top">
                <span className="bowtie-element-num">{el.num}</span>
                <div>
                  <div className="bowtie-element-title">{el.title}</div>
                  <div className="bowtie-element-pos">{el.position}</div>
                </div>
              </div>
              <p>{el.description}</p>
            </div>
          ))}
        </div>

        <div className="bowtie-assurance-grid">
          <div className="bowtie-assurance-item">
            <h4>Barrier Degradation Factors</h4>
            <p>
              Conditions or human/equipment vulnerabilities (such as corrosion, bypassed
              interlocks, fouled sensors, or operator fatigue) that can weaken a barrier&apos;s
              effectiveness over time.
            </p>
          </div>
          <div className="bowtie-assurance-item">
            <h4>Barrier Assurance Measures</h4>
            <p>
              Ongoing verification activities—including scheduled inspections, functional proof
              testing, preventive maintenance, and compliance audits—that confirm safeguards remain
              reliable.
            </p>
          </div>
        </div>
      </section>

      {/* Section 3: Standard Bow-Tie Worksheet Structure */}
      <section className="bowtie-theory-card">
        <div className="bowtie-theory-card-header">
          <h2>Standard Bow-Tie Worksheet Structure</h2>
          <span>How Bow-Tie theory is documented for engineering review and auditability</span>
        </div>

        <div className="bowtie-worksheet-tables">
          <div>
            <h4 className="bowtie-ws-subtitle">General Information</h4>
            <table className="bowtie-ws-table">
              <thead>
                <tr>
                  <th style={{ width: '38%' }}>Item</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {WORKSHEET_GENERAL_FIELDS.map((row) => (
                  <tr key={row.item}>
                    <td><strong>{row.item}</strong></td>
                    <td>{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h4 className="bowtie-ws-subtitle">Bow-Tie Analysis Worksheet</h4>
            <div style={{ overflowX: 'auto' }}>
              <table className="bowtie-ws-table">
                <thead>
                  <tr>
                    <th>Threat (Cause)</th>
                    <th>Preventive Barrier</th>
                    <th>Top Event</th>
                    <th>Mitigative Barrier</th>
                    <th>Consequence</th>
                    <th>Barrier Owner</th>
                    <th>Barrier Verification</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Overpressure / Corrosion</td>
                    <td>Pressure Relief Valve / Thickness Check</td>
                    <td>Loss of Containment</td>
                    <td>Gas Detection / Deluge System</td>
                    <td>Toxic Release / Fire</td>
                    <td>Operations / Maintenance</td>
                    <td>Annual Proof Test &amp; Inspection</td>
                  </tr>
                  <tr>
                    <td className="ws-muted">Initiating cause...</td>
                    <td className="ws-muted">Proactive safeguard...</td>
                    <td className="ws-muted">Central event...</td>
                    <td className="ws-muted">Reactive safeguard...</td>
                    <td className="ws-muted">Potential impact...</td>
                    <td className="ws-muted">Responsible role...</td>
                    <td className="ws-muted">Assurance activity...</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Facility Lifecycle Integration */}
      <section className="bowtie-theory-card">
        <div className="bowtie-theory-card-header">
          <h2>Major Accident Hazard (MAH) &amp; Lifecycle Integration</h2>
          <span>Keeping barriers effective across the full facility lifecycle</span>
        </div>
        <p className="bowtie-theory-lead">
          Bow-Tie analyses should be developed and kept current for all Major Accident Hazard (MAH)
          scenarios—such as toxic gas releases, reactor runaways, or fire and explosion events—and
          linked directly to core site Process Safety Management (PSM) programs:
        </p>
        <div className="bowtie-lifecycle-grid">
          {LIFECYCLE_LINKS.map((link) => (
            <div key={link.name} className="bowtie-lifecycle-card">
              <div className="bowtie-lifecycle-name">✓ {link.name}</div>
              <div className="bowtie-lifecycle-detail">{link.detail}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default BowTieTheoryView;
