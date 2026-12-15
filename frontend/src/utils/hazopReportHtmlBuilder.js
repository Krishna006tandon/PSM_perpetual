// Builds a complete, print-ready A4 HTML document for the HAZOP Report
// Includes Cover Page, Running Header (Perpetual Logo + Study Title + Client Logo),
// Running Footer, Main Report Sections (1-7 + References), and Attachments (01-11).

const esc = (val) => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const nl2br = (val) => esc(val).replace(/\n/g, '<br/>');

const getMatrixCellColor = (score) => {
  if (score >= 15) return { bg: '#ff0000', text: '#ffffff' };
  if (score >= 9) return { bg: '#ffc000', text: '#0f172a' };
  if (score >= 4) return { bg: '#4472c4', text: '#ffffff' };
  return { bg: '#92d050', text: '#0f172a' };
};

const buildHazopFlowchartSvg = () => `
<svg viewBox="0 0 640 760" style="width:100%;max-width:520px;height:auto;display:block;margin:10px auto;" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="fcArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#146c6c"/>
    </marker>
  </defs>
  <style>
    .fc-box { fill: #0e5a5a; stroke: #0a4242; stroke-width: 1.5; rx: 6; ry: 6; }
    .fc-txt { fill: #ffffff; font-family: 'Segoe UI', Arial, sans-serif; font-size: 11.5px; font-weight: 600; text-anchor: middle; dominant-baseline: middle; }
    .fc-lbl { fill: #0e5a5a; font-family: 'Segoe UI', Arial, sans-serif; font-size: 10.5px; font-weight: 700; }
    .fc-line { stroke: #146c6c; stroke-width: 1.8; fill: none; marker-end: url(#fcArrow); }
  </style>

  <!-- Start -->
  <rect x="235" y="10" width="150" height="30" rx="15" ry="15" fill="#0e5a5a"/>
  <text x="310" y="25" class="fc-txt">Start</text>
  <line x1="310" y1="40" x2="310" y2="58" class="fc-line"/>

  <!-- Explain overall design -->
  <rect x="175" y="60" width="270" height="30" class="fc-box"/>
  <text x="310" y="75" class="fc-txt">Explain overall design</text>
  <line x1="310" y1="90" x2="310" y2="108" class="fc-line"/>

  <!-- Select a part -->
  <rect x="175" y="110" width="270" height="30" class="fc-box"/>
  <text x="310" y="125" class="fc-txt">Select a part / study node</text>
  <line x1="310" y1="140" x2="310" y2="158" class="fc-line"/>

  <!-- Examine and agree design intent -->
  <rect x="175" y="160" width="270" height="30" class="fc-box"/>
  <text x="310" y="175" class="fc-txt">Examine and agree design intent</text>
  <line x1="310" y1="190" x2="310" y2="208" class="fc-line"/>

  <!-- Identify relevant elements -->
  <rect x="175" y="210" width="270" height="30" class="fc-box"/>
  <text x="310" y="225" class="fc-txt">Identify relevant elements</text>
  <line x1="310" y1="240" x2="310" y2="258" class="fc-line"/>

  <!-- Sub-divide -->
  <rect x="145" y="260" width="330" height="34" class="fc-box"/>
  <text x="310" y="277" class="fc-txt">Identify sub-divisions / characteristics</text>
  <line x1="310" y1="294" x2="310" y2="312" class="fc-line"/>

  <!-- Select an element -->
  <rect x="175" y="314" width="270" height="30" class="fc-box"/>
  <text x="310" y="329" class="fc-txt">Select an element / parameter</text>
  <line x1="310" y1="344" x2="310" y2="362" class="fc-line"/>

  <!-- Select a guide word -->
  <rect x="175" y="364" width="270" height="30" class="fc-box"/>
  <text x="310" y="379" class="fc-txt">Select a guide word</text>
  <line x1="310" y1="394" x2="310" y2="412" class="fc-line"/>

  <!-- Apply guide word -->
  <rect x="145" y="414" width="330" height="36" class="fc-box"/>
  <text x="310" y="432" class="fc-txt">Apply guide word to obtain deviation</text>
  <line x1="310" y1="450" x2="310" y2="468" class="fc-line"/>

  <!-- Is deviation credible? -->
  <rect x="215" y="470" width="190" height="32" class="fc-box"/>
  <text x="310" y="486" class="fc-txt">Is deviation credible?</text>

  <!-- Yes branch to right -->
  <line x1="405" y1="486" x2="468" y2="486" class="fc-line"/>
  <text x="432" y="478" class="fc-lbl">Yes</text>
  <rect x="470" y="458" width="155" height="62" class="fc-box"/>
  <text x="547" y="474" class="fc-txt">Investigate causes,</text>
  <text x="547" y="489" class="fc-txt">consequences, safeguards</text>
  <text x="547" y="504" class="fc-txt">&amp; document</text>
  <path d="M 547 520 L 547 542 L 456 542" class="fc-line"/>

  <!-- No branch down -->
  <line x1="310" y1="502" x2="310" y2="524" class="fc-line"/>
  <text x="322" y="516" class="fc-lbl">No</text>

  <!-- Check 1 -->
  <rect x="165" y="526" width="290" height="32" class="fc-box"/>
  <text x="310" y="542" class="fc-txt">All guideword combinations checked?</text>
  <path d="M 165 542 L 105 542 L 105 432 L 143 432" class="fc-line"/>
  <text x="124" y="535" class="fc-lbl">No</text>
  <line x1="310" y1="558" x2="310" y2="576" class="fc-line"/>
  <text x="322" y="570" class="fc-lbl">Yes</text>

  <!-- Check 2 -->
  <rect x="165" y="578" width="290" height="32" class="fc-box"/>
  <text x="310" y="594" class="fc-txt">All guidewords applied to element?</text>
  <path d="M 165 594 L 82 594 L 82 379 L 173 379" class="fc-line"/>
  <text x="124" y="587" class="fc-lbl">No</text>
  <line x1="310" y1="610" x2="310" y2="628" class="fc-line"/>
  <text x="322" y="622" class="fc-lbl">Yes</text>

  <!-- Check 3 -->
  <rect x="165" y="630" width="290" height="32" class="fc-box"/>
  <text x="310" y="646" class="fc-txt">Have all elements been examined?</text>
  <path d="M 165 646 L 58 646 L 58 329 L 173 329" class="fc-line"/>
  <text x="124" y="639" class="fc-lbl">No</text>
  <line x1="310" y1="662" x2="310" y2="680" class="fc-line"/>
  <text x="322" y="674" class="fc-lbl">Yes</text>

  <!-- Check 4 -->
  <rect x="165" y="682" width="290" height="32" class="fc-box"/>
  <text x="310" y="698" class="fc-txt">Have all parts / nodes been examined?</text>
  <path d="M 165 698 L 34 698 L 34 125 L 173 125" class="fc-line"/>
  <text x="124" y="691" class="fc-lbl">No</text>
  <line x1="310" y1="714" x2="310" y2="728" class="fc-line"/>
  <text x="322" y="724" class="fc-lbl">Yes</text>

  <!-- Stop -->
  <rect x="235" y="730" width="150" height="26" rx="13" ry="13" fill="#0e5a5a"/>
  <text x="310" y="743" class="fc-txt">Stop</text>
</svg>
`;

const buildRiskMatrixHtml = () => {
  const likelihoods = [
    { level: 1, name: 'Highly unlikely', desc: 'Never heard of in the Industry' },
    { level: 2, name: 'Unlikely', desc: 'Heard in Industry 10⁻³–10⁻⁴/yr.' },
    { level: 3, name: 'Possible', desc: 'Happened in the Org. 10⁻²–10⁻³/yr.' },
    { level: 4, name: 'Likely', desc: 'Happened at the Site >10⁻²/yr.' },
    { level: 5, name: 'Almost Certain', desc: 'Has happened at the site >1/yr.' }
  ];

  const rows = [5, 4, 3, 2, 1].map((s, idx) => {
    const cells = [1, 2, 3, 4, 5].map((l) => {
      const score = s * l;
      const c = getMatrixCellColor(score);
      return `<td style="background:${c.bg};color:${c.text};font-weight:700;text-align:center;font-size:12px;">${score}</td>`;
    }).join('');
    return `
      <tr>
        ${idx === 0 ? `<th rowspan="5" class="rm-axis-v">Consequence<br/>Rating</th>` : ''}
        <th class="rm-num">${s}</th>
        ${cells}
      </tr>
    `;
  }).join('');

  return `
    <div style="margin:14px 0;">
      <table class="rm-table">
        <thead>
          <tr>
            <th colspan="2" rowspan="2" style="background:#f8fafc;"></th>
            <th colspan="5" style="background:#fef08a;color:#0f172a;text-align:center;font-size:11px;">
              Risk Assessment Matrix<br/>(Risk Ranking = Consequence Rating × Probability Rating)
            </th>
          </tr>
        </thead>
        <tbody>
          ${rows}
          <tr>
            <th colspan="2" rowspan="3" style="background:#cbd5e1;color:#0f172a;text-align:center;font-size:10.5px;">Probability<br/>Rating</th>
            ${likelihoods.map(l => `<th class="rm-num">${l.level}</th>`).join('')}
          </tr>
          <tr>
            ${likelihoods.map(l => `<th style="background:#cbd5e1;color:#0f172a;font-size:10px;">${l.name}</th>`).join('')}
          </tr>
          <tr>
            ${likelihoods.map(l => `<td style="background:#e2e8f0;color:#334155;font-size:8.5px;text-align:center;">${l.desc}</td>`).join('')}
          </tr>
        </tbody>
      </table>
      <div style="display:flex;justify-content:center;gap:18px;margin-top:8px;font-size:10px;font-weight:600;color:#334155;">
        <span><span style="display:inline-block;width:10px;height:10px;background:#ff0000;vertical-align:middle;margin-right:4px;"></span>Risk level 1 (Intolerable)</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:#ffc000;vertical-align:middle;margin-right:4px;"></span>Risk level 2 (Undesirable)</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:#4472c4;vertical-align:middle;margin-right:4px;"></span>Risk level 3 (Tolerable with controls)</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:#92d050;vertical-align:middle;margin-right:4px;"></span>Risk level 4 (Tolerable As is)</span>
      </div>
    </div>
  `;
};

const buildSummaryTableHtml = (summaryStats, tableLabel) => {
  const { totalNodes, totalDeviations, inherent, residual, totalRecommendations } = summaryStats;
  return `
    <p class="table-caption">${esc(tableLabel)}</p>
    <table class="hazop-tbl summary-tbl">
      <thead>
        <tr>
          <th rowspan="2">Nodes</th>
          <th rowspan="2">Deviations</th>
          <th colspan="4">Inherent Risk</th>
          <th colspan="4">Residual Risk</th>
          <th rowspan="2">Recommendations</th>
        </tr>
        <tr>
          <th style="background:#ff0000;color:#ffffff;">Intolerable</th>
          <th style="background:#ffc000;color:#0f172a;">Undesirable</th>
          <th style="background:#4472c4;color:#ffffff;">Tolerable<br/>with controls</th>
          <th style="background:#92d050;color:#0f172a;">Tolerable<br/>as is</th>
          <th style="background:#ff0000;color:#ffffff;">Intolerable</th>
          <th style="background:#ffc000;color:#0f172a;">Undesirable</th>
          <th style="background:#4472c4;color:#ffffff;">Tolerable<br/>with controls</th>
          <th style="background:#92d050;color:#0f172a;">Tolerable<br/>as is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${totalNodes}</td>
          <td>${totalDeviations}</td>
          <td>${inherent.intolerable}</td>
          <td>${inherent.undesirable}</td>
          <td>${inherent.tolerableControls}</td>
          <td>${inherent.tolerableAsIs}</td>
          <td>${residual.intolerable}</td>
          <td>${residual.undesirable}</td>
          <td>${residual.tolerableControls}</td>
          <td>${residual.tolerableAsIs}</td>
          <td>${totalRecommendations}</td>
        </tr>
      </tbody>
    </table>
  `;
};

const buildRecommendationsRowsHtml = (recommendations) => {
  if (!recommendations || recommendations.length === 0) {
    return `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:14px;">No recommendations recorded for this study.</td></tr>`;
  }
  return recommendations.map((rec) => `
    <tr>
      <td style="text-align:center;">${rec.srNo}</td>
      <td style="text-align:center;font-weight:700;">${esc(rec.recNo)}</td>
      <td style="text-align:center;font-weight:700;background:${rec.inherentRisk.bg};color:${rec.inherentRisk.text};">${esc(rec.inherentRisk.score || '-')}</td>
      <td style="text-align:center;font-weight:700;background:${rec.mitigatedRisk.bg};color:${rec.mitigatedRisk.text};">${esc(rec.mitigatedRisk.score || '-')}</td>
      <td>${nl2br(rec.recommendation)}</td>
      <td style="text-align:center;">${esc(rec.typeOfChange)}</td>
      <td style="text-align:center;font-weight:700;background:${rec.residualRisk.bg};color:${rec.residualRisk.text};">${esc(rec.residualRisk.score || '-')}</td>
    </tr>
  `).join('');
};

const buildAttendanceTablesHtml = (teamMembers, meetingDates) => {
  const dates = Array.isArray(meetingDates) && meetingDates.length > 0 ? meetingDates : ['Session 1'];
  const CHUNK_SIZE = 8;
  const chunks = [];
  for (let i = 0; i < dates.length; i += CHUNK_SIZE) {
    chunks.push({
      startIdx: i,
      dates: dates.slice(i, i + CHUNK_SIZE)
    });
  }

  return chunks.map((chunk, chunkIdx) => `
    ${chunks.length > 1 ? `
      <p class="att-sub" style="margin-top:${chunkIdx === 0 ? '6px' : '16px'};">
        Session Dates (${chunk.startIdx + 1} – ${chunk.startIdx + chunk.dates.length} of ${dates.length})
      </p>
    ` : ''}
    <table class="hazop-tbl" style="margin-bottom:14px;page-break-inside:avoid;">
      <thead>
        <tr>
          <th style="width:7%;">Sr. No.</th>
          <th style="min-width:150px;width:28%;text-align:left;">Name</th>
          ${chunk.dates.map(d => `<th style="font-size:8pt;white-space:nowrap;padding:5px 4px;">${esc(d)}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${teamMembers.length > 0 ? teamMembers.map(tm => `
          <tr>
            <td style="text-align:center;">${tm.srNo}</td>
            <td style="font-weight:500;">${esc(tm.fullName)}</td>
            ${chunk.dates.map(d => {
              const present = d === 'Session 1' && (!meetingDates || meetingDates.length === 0)
                ? true
                : Boolean(tm.attendanceDates?.[d]);
              return `<td style="text-align:center;font-weight:700;color:${present ? '#065f46' : '#94a3b8'};">${present ? 'P' : '-'}</td>`;
            }).join('')}
          </tr>
        `).join('') : `<tr><td colspan="${2 + chunk.dates.length}" style="text-align:center;color:#64748b;">No attendance records found.</td></tr>`}
      </tbody>
    </table>
  `).join('');
};

export function getDefaultReportTexts(reportData = {}) {
  const study = reportData.study || {};
  const summaryStats = reportData.summaryStats || {
    totalNodes: 0,
    totalDeviations: 0,
    totalScenarios: 0,
    totalRecommendations: 0
  };
  const studyTitle = study.studyName || 'HAZOP Study';
  const clientName = study.clientName || study.facility || 'Client Organization';
  const siteLocation = study.siteLocation || study.facility || '';
  const plantUnit = study.plantUnit || '';
  const phaType = study.phaType || 'HAZOP';

  return {
    disclaimerText:
`COPYRIGHT RESERVED
The information and design details in this document are the property of Perpetual Solutions and/or its associates. Except as provided below the document is issued on the strict condition that except with the written permission of Perpetual Solutions, it must not be reproduced, copied or communicated to any third party, nor be used for any purpose other than that stated in the enquiry, order or contract with which it is issued. The reservation of copyright in this document extends from each date appearing thereon and in respect of the subject matter as it appeared at that relevant date.

LEGAL DISCLAIMER
Limitation of Liability:
The consulting services provided by Perpetual Solutions ("Perpetual") are performed in accordance with generally accepted industry practices, standards, and guidelines. The findings, observations, recommendations, and conclusions are based on the information, documents, data, drawings, and inputs made available by the Client at the time of the study.

Perpetual does not warrant the completeness or accuracy of information provided by the Client and shall not be responsible for any consequences arising from incorrect, incomplete, or subsequently changed information, or from the Client's interpretation or implementation of the recommendations.

To the extent permitted by applicable law, Perpetual shall not be liable for any indirect, incidental, special, punitive, or consequential loss, including loss of production, revenue, or profit, arising out of or in connection with the services.

The Client remains responsible for the final engineering decisions, implementation of recommendations, operational controls, and compliance with applicable statutory and safety requirements.

Applicability:
The terms and conditions stated in the applicable quotation/proposal issued by Perpetual shall form an integral part of this disclaimer. In case of any conflict, the mutually agreed contractual terms shall prevail.`,

    executiveSummary:
`A ${phaType} Study (${studyTitle}) was conducted for ${clientName}${plantUnit ? ` at the ${plantUnit}` : ''}${siteLocation ? `, ${siteLocation}` : ''}. The study was carried out through a systematic review of the process, operating conditions, Process Flow Diagrams (PFDs), Piping and Instrumentation Diagrams (P&IDs), existing safeguards, and operating procedures.

The team reviewed the identified process nodes to assess potential deviations from intended operating conditions, their possible causes, consequences, existing safeguards, and recommendations wherever considered necessary.

Existing safeguards were reviewed for the identified deviations, and additional recommendations were developed wherever deemed necessary by the study team. The safeguards mentioned in this report should be verified after the workshop and implemented at an appropriate time to ensure integrity.`,

    clientIntro:
`${clientName}${siteLocation ? `, located at ${siteLocation},` : ''} operates industrial manufacturing facilities focused on reliable, safe, and sustainable process operations. The facility emphasizes integrated manufacturing, process innovation, quality, occupational health and safety, and environmental management across all plant units.`,

    perpetualIntro:
`Perpetual Solutions is an engineering and consulting firm offering integrated services across four key pillars: Process Safety Management (PSM), Sustainability & Energy Management, Process Engineering, and Training & Competency Development, along with Software solutions.

With experience serving clients across India and international markets, Perpetual Solutions supports organisations across diverse industrial sectors in strengthening process safety, improving operational performance, and advancing sustainability objectives. Through its technical expertise, practical engineering approach, and technology-driven solutions, the company helps clients address complex industrial challenges and enhance safety, reliability, and operational excellence.`,

    studyBackground:
`The ${phaType} study was undertaken as part of the systematic process safety review to identify potential hazards and operability issues associated with the process, equipment, utilities, and operating activities. The study used a structured, team-based methodology to examine possible deviations from intended process conditions, identify their potential causes and consequences, evaluate the adequacy of existing safeguards, and recommend additional measures where required to mitigate identified risks.

The study was carried out using the relevant process documentation, PFDs, P&IDs, operating information, and input from the plant team to strengthen process safety, ensure operational reliability, and support safe plant operation.`,

    reportPurpose:
`This report documents the ${phaType} study methodology, systems and nodes reviewed, identified deviations, potential causes and consequences, existing safeguards, risk assessments, and recommendations arising from the study. It provides a structured record of the team's findings and proposed actions to support risk reduction and continual improvement in process safety.

The report is intended to assist ${clientName} in reviewing the identified scenarios, evaluating the recommendations, and determining appropriate follow-up actions in accordance with its established procedures and risk management practices.`,

    objective:
`The objective of the ${phaType} Study (${studyTitle}) is to systematically identify potential hazards and operability issues at ${clientName}${plantUnit ? ` (${plantUnit})` : ''}. The study aims to:
• Identify potential deviations from intended process conditions and operating parameters.
• Examine potential causes and consequences of identified deviations.
• Review the adequacy of existing safeguards and risk control measures.
• Identify additional recommendations, wherever required, to enhance process safety and mitigate identified risks.
• Support safe operation through systematic hazard identification and risk assessment.`,

    scope:
`The scope of the ${phaType} Study covers a systematic review of the process, equipment, operating parameters, and associated safeguards for ${studyTitle}. The study includes:
• Review of relevant process documents, PFDs, P&IDs, operating information, and process descriptions.
• Identification of potential process deviations using the ${phaType} methodology across ${summaryStats.totalNodes} defined study nodes.
• Assessment of potential causes and consequences associated with identified deviations.
• Review of existing safety systems, instrumentation, alarms, interlocks, operating procedures, and other safeguards.
• Evaluation of identified risks using the applicable 5×5 Risk Assessment Matrix and documentation of actionable recommendations for follow-up.`,

    processDescription:
`The ${studyTitle} at ${clientName}${plantUnit ? ` (${plantUnit})` : ''} covers the designated process sections, reaction/transfer operations, associated utilities, safety instrumentation, and mitigation systems as depicted in the applicable PFDs and P&IDs.`,

    conclusionsText:
`The ${phaType} study was conducted systematically across ${summaryStats.totalNodes} nodes and ${summaryStats.totalScenarios} evaluated scenarios at ${clientName}. Potential deviations associated with the process equipment, utilities, instrumentation, and operating practices were examined during the study.

The recommendations arising from the study shall be reviewed and addressed by the concerned departments within the agreed timelines. Implementation of recommendations shall be tracked with appropriate verification and documentation of closure.`,

    referencesText:
`Hazard and Operability Studies (HAZOP Studies) – Application Guide. British Standard BS IEC 61882.
AIChE/CCPS Guidelines for Hazard Evaluation Procedures (Hazard Identification and Risk Analysis Framework).
Piping & Instrumentation Diagrams (P&IDs)
Process Flow Diagrams (PFDs)
5×5 Risk Matrix`
  };
}

export function buildHazopReportHtml(reportData, options = {}) {
  const {
    study = {},
    revisions = [],
    teamMembers = [],
    meetingDates = [],
    documents = { all: [], pfds: [], pids: [], reports: [] },
    nodes = [],
    worksheetRows = [],
    recommendations = [],
    nodeMarkedPids = [],
    riskCriteria = {},
    summaryStats = {
      totalNodes: 0,
      totalDeviations: 0,
      totalScenarios: 0,
      inherent: { intolerable: 0, undesirable: 0, tolerableControls: 0, tolerableAsIs: 0 },
      residual: { intolerable: 0, undesirable: 0, tolerableControls: 0, tolerableAsIs: 0 },
      totalRecommendations: 0
    }
  } = reportData || {};

  const cfg = study.reportConfig || {};
  const frontendOrigin = options.frontendOrigin || window.location.origin;
  const backendOrigin = options.backendOrigin || options.assetOrigin || window.location.origin;
  const renderedPidPages = options.renderedPidPages || {};
  const perpetualLogoUrl = `${frontendOrigin}/perpetual-logo.png`;
  const clientLogoUrl = study.clientLogoPath ? `${backendOrigin}${study.clientLogoPath}` : '';

  const studyTitle = study.studyName || 'HAZOP Study Report';
  const clientName = study.clientName || study.facility || 'Client Organization';
  const siteLocation = study.siteLocation || study.facility || '';
  const plantUnit = study.plantUnit || '';
  const phaType = study.phaType || 'HAZOP';
  const docNo = cfg.documentNo || `PS/${phaType}/${new Date().getFullYear()}`;
  const revNo = cfg.revisionNo || (revisions[revisions.length - 1]?.revision ? `Rev. ${revisions[revisions.length - 1].revision}` : 'Rev. 00');
  const docStatus = cfg.documentStatus || 'Draft HAZOP Report';
  const reportDate = cfg.reportDate || new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const preparedBy = cfg.preparedBy || study.studyCoordinator || '';
  const reviewedBy = cfg.reviewedBy || study.facilitator || '';
  const approvedBy = cfg.approvedBy || '';
  const reasonForIssue = cfg.reasonForIssue || 'Issued for Client Review';
  const copyrightText = cfg.copyrightText || `Copyright © Perpetual Solutions ${new Date().getFullYear()}`;

  const baseSections = options.sections || {
    cover: true,
    disclaimer: true,
    docControl: true,
    toc: true,
    abbreviations: true,
    executiveSummary: true,
    introduction: true,
    objective: true,
    scope: true,
    methodology: true,
    teamAndWorkshop: true,
    plantDescription: true,
    conclusions: true,
    references: true,
    att01: true,
    att02: true,
    att03: true,
    att04: true,
    att05: true,
    att06: true,
    att07: true,
    att08: true,
    att09: true,
    att10: true,
    att11: true
  };

  const mode = options.mode || 'full'; // 'full' | 'main' | 'att01'..'att11'
  const sections = { ...baseSections };
  if (mode === 'main') {
    for (let i = 1; i <= 11; i++) {
      sections[`att${String(i).padStart(2, '0')}`] = false;
    }
  } else if (mode.startsWith('att')) {
    Object.keys(sections).forEach((k) => {
      sections[k] = k === mode;
    });
  }

  const severityLevels = (riskCriteria.severityLevels && riskCriteria.severityLevels.length > 0)
    ? [...riskCriteria.severityLevels].sort((a, b) => b.level - a.level)
    : [];
  const likelihoodLevels = (riskCriteria.likelihoodLevels && riskCriteria.likelihoodLevels.length > 0)
    ? [...riskCriteria.likelihoodLevels].sort((a, b) => b.level - a.level)
    : [];

  const revRows = revisions.length > 0
    ? revisions.map(r => `
        <tr>
          <td style="text-align:center;">${esc(r.revision || '00')}</td>
          <td style="text-align:center;">${esc(r.startDate || r.endDate || '')}</td>
          <td style="text-align:center;">${esc(r.changesMade || reasonForIssue)}</td>
          <td style="text-align:center;">${esc(r.changedBy || preparedBy)}</td>
          <td style="text-align:center;">${esc(r.reviewBy || reviewedBy)}</td>
          <td style="text-align:center;">${esc(r.approvedBy || approvedBy)}</td>
        </tr>
      `).join('')
    : `
        <tr>
          <td style="text-align:center;">00</td>
          <td style="text-align:center;">${esc(new Date().toLocaleDateString('en-GB'))}</td>
          <td style="text-align:center;">${esc(reasonForIssue)}</td>
          <td style="text-align:center;">${esc(preparedBy)}</td>
          <td style="text-align:center;">${esc(reviewedBy)}</td>
          <td style="text-align:center;">${esc(approvedBy)}</td>
        </tr>
      `;

  const workshopDatesDisplay = meetingDates.length > 0
    ? meetingDates.join(', ')
    : (study.createdAt ? new Date(study.createdAt).toLocaleDateString('en-GB') : 'N/A');

  const momEntries = study.momData ? Object.entries(study.momData).filter(([, v]) => v && String(v).trim() !== '') : [];

  const defaults = getDefaultReportTexts(reportData);
  const defaultDisclaimer = defaults.disclaimerText;
  const defaultPerpetualIntro = defaults.perpetualIntro;
  const defaultBackground = defaults.studyBackground;
  const defaultPurpose = defaults.reportPurpose;
  const defaultConclusions = defaults.conclusionsText;
  const defaultReferences = defaults.referencesText.split('\n').map(s => s.trim()).filter(Boolean);

  const refItems = (cfg.referencesText && cfg.referencesText.trim())
    ? cfg.referencesText.split('\n').map(s => s.trim()).filter(Boolean)
    : defaultReferences;

  const mainReportBody = `
    ${sections.disclaimer ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">CONFIDENTIALITY &amp; LEGAL DISCLAIMER</h1>
        <div class="disclaimer-box">
          <p>${nl2br(cfg.disclaimerText && cfg.disclaimerText.trim() ? cfg.disclaimerText : defaultDisclaimer)}</p>
        </div>
      </div>
    ` : ''}

    ${sections.docControl ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">DOCUMENT CONTROL SHEET</h1>
        <table class="hazop-tbl doc-ctrl-tbl">
          <thead>
            <tr><th style="width:28%;">Particular</th><th>Details</th></tr>
          </thead>
          <tbody>
            <tr><td><strong>Client</strong></td><td>${esc(clientName)}</td></tr>
            <tr><td><strong>Site Location</strong></td><td>${esc(siteLocation)}</td></tr>
            <tr><td><strong>Project / Study</strong></td><td>${esc(study.projectName || studyTitle)}</td></tr>
            <tr><td><strong>Document Title</strong></td><td>${esc(phaType)} Study Report — ${esc(studyTitle)}</td></tr>
            <tr><td><strong>Document No.</strong></td><td>${esc(docNo)}</td></tr>
            <tr><td><strong>Revision No.</strong></td><td>${esc(revNo)}</td></tr>
            <tr><td><strong>Date</strong></td><td>${esc(reportDate)}</td></tr>
            <tr><td><strong>Prepared By</strong></td><td>${esc(preparedBy || 'HAZOP Scribe')}</td></tr>
            <tr><td><strong>Reviewed By</strong></td><td>${esc(reviewedBy || 'HAZOP Chairman')}</td></tr>
            <tr><td><strong>Approved By</strong></td><td>${esc(approvedBy || 'Project Head')}</td></tr>
            <tr><td><strong>Document Status</strong></td><td>${esc(docStatus)}</td></tr>
          </tbody>
        </table>

        <table class="hazop-tbl" style="margin-top:22px;">
          <thead>
            <tr>
              <th>REV. NO.</th>
              <th>DATE</th>
              <th>REASON FOR ISSUE</th>
              <th>PREPARED BY</th>
              <th>VERIFIED BY</th>
              <th>APPROVED BY</th>
            </tr>
          </thead>
          <tbody>
            ${revRows}
            <tr><td style="height:22px;"></td><td></td><td></td><td></td><td></td><td></td></tr>
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.toc ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">TABLE OF CONTENTS</h1>
        <div class="toc-list">
          <div class="toc-item major"><span>1. INTRODUCTION</span></div>
          <div class="toc-item sub"><span>1.1 About ${esc(clientName)}</span></div>
          <div class="toc-item sub"><span>1.2 About Perpetual Solutions</span></div>
          <div class="toc-item sub"><span>1.3 Background of the ${esc(phaType)} Study</span></div>
          <div class="toc-item sub"><span>1.4 Purpose of the Report</span></div>
          <div class="toc-item major"><span>2. OBJECTIVE OF STUDY</span></div>
          <div class="toc-item major"><span>3. SCOPE OF THE STUDY</span></div>
          <div class="toc-item major"><span>4. METHODOLOGY</span></div>
          <div class="toc-item sub"><span>4.1 Guidewords and Deviations</span></div>
          <div class="toc-item sub"><span>4.2 Cause</span></div>
          <div class="toc-item sub"><span>4.3 Consequence</span></div>
          <div class="toc-item sub"><span>4.4 Risk Ranking (Severity, Likelihood &amp; 5×5 Risk Matrix)</span></div>
          <div class="toc-item sub"><span>4.5 Safeguards &amp; IPL Classification</span></div>
          <div class="toc-item sub"><span>4.6 Recommendations</span></div>
          <div class="toc-item sub"><span>4.7 Software Used</span></div>
          <div class="toc-item major"><span>5. ${esc(phaType)} TEAM &amp; WORKSHOP DETAILS</span></div>
          <div class="toc-item sub"><span>5.1 Study Team</span></div>
          <div class="toc-item sub"><span>5.2 Workshop Details</span></div>
          <div class="toc-item major"><span>6. PLANT / PROCESS DESCRIPTION</span></div>
          <div class="toc-item sub"><span>6.2 List of Nodes &amp; P&amp;IDs</span></div>
          <div class="toc-item major"><span>7. CONCLUSIONS AND RECOMMENDATIONS</span></div>
        </div>

        <h1 class="sec-main-title" style="margin-top:24px;">LIST OF TABLES &amp; FIGURES</h1>
        <div class="toc-list">
          <div class="toc-item"><span>Table 1 – ${esc(phaType)} Study Summary</span></div>
          <div class="toc-item"><span>Table 2 – Parameters and Guidewords / Deviations</span></div>
          <div class="toc-item"><span>Table 3 – Determining EHS Risk Severity Level</span></div>
          <div class="toc-item"><span>Table 4 – Determining EHS Risk Likelihood</span></div>
          <div class="toc-item"><span>Table 5 – Acceptance Criteria</span></div>
          <div class="toc-item"><span>Table 6 – Classification of Typical Safeguards</span></div>
          <div class="toc-item"><span>Table 7 – Study Team Members</span></div>
          <div class="toc-item"><span>Table 8 – Workshop Details</span></div>
          <div class="toc-item"><span>Table 9 – Node List</span></div>
          <div class="toc-item"><span>Table 10 – ${esc(phaType)} Study Summary</span></div>
          <div class="toc-item"><span>Table 11 – List of Recommendations</span></div>
          <div class="toc-item"><span>Figure 1 – Flowchart of ${esc(phaType)} Study</span></div>
          <div class="toc-item"><span>Figure 2 – 5×5 Risk Matrix</span></div>
        </div>

        <h1 class="sec-main-title" style="margin-top:20px;">LIST OF ATTACHMENTS</h1>
        <div class="toc-list">
          ${sections.att01 ? `<div class="toc-item"><strong>Attachment 01 – Study Team Members</strong></div>` : ''}
          ${sections.att02 ? `<div class="toc-item"><strong>Attachment 02 – Team Attendance Record</strong></div>` : ''}
          ${sections.att03 ? `<div class="toc-item"><strong>Attachment 03 – Drawing &amp; Reference Documents</strong></div>` : ''}
          ${sections.att04 ? `<div class="toc-item"><strong>Attachment 04 – Node List</strong></div>` : ''}
          ${sections.att05 ? `<div class="toc-item"><strong>Attachment 05 – ${esc(phaType)} Worksheet</strong></div>` : ''}
          ${sections.att06 ? `<div class="toc-item"><strong>Attachment 06 – Recommendations</strong></div>` : ''}
          ${sections.att07 ? `<div class="toc-item"><strong>Attachment 07 – Risk Matrix</strong></div>` : ''}
          ${sections.att08 ? `<div class="toc-item"><strong>Attachment 08 – ${esc(phaType)} Flowchart</strong></div>` : ''}
          ${sections.att09 ? `<div class="toc-item"><strong>Attachment 09 – Attendance Sheet</strong></div>` : ''}
          ${sections.att10 ? `<div class="toc-item"><strong>Attachment 10 – Node Marked P&amp;IDs (${nodeMarkedPids.length})</strong></div>` : ''}
          ${sections.att11 ? `<div class="toc-item"><strong>Attachment 11 – MOM (Workshop Minutes)</strong></div>` : ''}
        </div>
      </div>
    ` : ''}

    ${sections.abbreviations ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">ABBREVIATIONS</h1>
        <table class="hazop-tbl">
          <thead>
            <tr><th style="width:28%;">Abbreviations</th><th>Meaning</th></tr>
          </thead>
          <tbody>
            <tr><td style="text-align:center;">HAZOP</td><td>Hazard And Operability Study</td></tr>
            <tr><td style="text-align:center;">DCS</td><td>Distributed Control System</td></tr>
            <tr><td style="text-align:center;">ESD</td><td>Emergency Shutdown</td></tr>
            <tr><td style="text-align:center;">FAH / FAL</td><td>Flow Alarm High / Flow Alarm Low</td></tr>
            <tr><td style="text-align:center;">HSE</td><td>Health Safety Environment</td></tr>
            <tr><td style="text-align:center;">LAH / LAHH / LAL</td><td>Level Alarm High / High High / Low</td></tr>
            <tr><td style="text-align:center;">LIC</td><td>Level Indicating Controller</td></tr>
            <tr><td style="text-align:center;">LO / LC</td><td>Lock Open / Lock Close</td></tr>
            <tr><td style="text-align:center;">NRV</td><td>Non-Return Valve</td></tr>
            <tr><td style="text-align:center;">P&amp;ID</td><td>Piping and Instrumentation Diagram</td></tr>
            <tr><td style="text-align:center;">PAH / PAHH / PAL</td><td>Pressure Alarm High / High High / Low</td></tr>
            <tr><td style="text-align:center;">PFD</td><td>Process Flow Diagram</td></tr>
            <tr><td style="text-align:center;">PHA</td><td>Process Hazard Analysis</td></tr>
            <tr><td style="text-align:center;">PM</td><td>Preventive Maintenance</td></tr>
            <tr><td style="text-align:center;">PSM</td><td>Process Safety Management</td></tr>
            <tr><td style="text-align:center;">PSV / TSV</td><td>Pressure Safety Valve / Thermal Safety Valve</td></tr>
            <tr><td style="text-align:center;">SOP / SMP</td><td>Standard Operating Procedure / Standard Maintenance Procedure</td></tr>
            <tr><td style="text-align:center;">TAH / TAHH / TAL</td><td>Temperature Alarm High / High High / Low</td></tr>
            <tr><th colspan="2" style="background:#e2e8f0;color:#0f172a;text-align:left;">HAZOP Terminologies / Abbreviations used in Worksheet</th></tr>
            <tr><td style="text-align:center;">CAT</td><td>Category (PEAR)</td></tr>
            <tr><td style="text-align:center;">P / E / A / R</td><td>People (Health &amp; Safety) / Environment / Asset / Reputation</td></tr>
            <tr><td style="text-align:center;">S / L</td><td>Severity Ranking / Likelihood Ranking</td></tr>
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.executiveSummary ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">EXECUTIVE SUMMARY</h1>
        <p>${nl2br(study.executiveSummary && study.executiveSummary.trim() ? study.executiveSummary : defaults.executiveSummary)}</p>
        <ul>
          <li>IEC 61882 – Hazard and Operability Studies – Application guide</li>
          <li>AIChE / CCPS Guidelines for Hazard Evaluation Procedures</li>
        </ul>
        <p>The summary of the ${esc(phaType)} outcome is shown in Table 1 below.</p>
        ${buildSummaryTableHtml(summaryStats, `Table 1 - ${phaType} Study Summary`)}
      </div>
    ` : ''}

    ${sections.introduction ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">1. INTRODUCTION</h1>
        <h2 class="sec-sub-title">1.1 About ${esc(clientName)}</h2>
        <p>${nl2br(cfg.clientIntro && cfg.clientIntro.trim() ? cfg.clientIntro : defaults.clientIntro)}</p>

        <h2 class="sec-sub-title">1.2 About Perpetual Solutions</h2>
        <p>${nl2br(cfg.perpetualIntro && cfg.perpetualIntro.trim() ? cfg.perpetualIntro : defaultPerpetualIntro)}</p>

        <h2 class="sec-sub-title">1.3 Background of the ${esc(phaType)} Study</h2>
        <p>${nl2br(cfg.studyBackground && cfg.studyBackground.trim() ? cfg.studyBackground : defaultBackground)}</p>

        <h2 class="sec-sub-title">1.4 Purpose of the Report</h2>
        <p>${nl2br(cfg.reportPurpose && cfg.reportPurpose.trim() ? cfg.reportPurpose : defaultPurpose)}</p>
      </div>
    ` : ''}

    ${sections.objective ? `
      <div class="section-block">
        <h1 class="sec-main-title">2. OBJECTIVE OF STUDY</h1>
        <p>${nl2br(study.objective && study.objective.trim() ? study.objective : defaults.objective)}</p>
      </div>
    ` : ''}

    ${sections.scope ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">3. SCOPE OF THE STUDY</h1>
        <p>${nl2br(study.scope && study.scope.trim() ? study.scope : defaults.scope)}</p>
      </div>
    ` : ''}

    ${sections.methodology ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">4. METHODOLOGY</h1>
        <p>The Process Hazards Analysis (PHA) was conducted primarily using the "${esc(phaType)}" technique. An experienced team leader systematically guides the multidisciplinary team through the plant design using fixed guidewords combined with process parameters to identify deviations from intended design intent:</p>
        <ul>
          <li>Choose study node and define design intent</li>
          <li>Apply a deviation (parameter + guideword)</li>
          <li>Brainstorm credible causes and ultimate consequences</li>
          <li>Qualitatively assess Inherent, Mitigated, and Residual risk</li>
          <li>Identify existing safeguards and recommend risk-reduction measures where warranted</li>
        </ul>
        <p class="table-caption">Figure 1 – Flowchart of ${esc(phaType)} Study</p>
        ${buildHazopFlowchartSvg()}
      </div>

      <div class="section-block page-break-after">
        <h2 class="sec-sub-title">4.1 Guidewords and Deviations</h2>
        <p>During the study, guidewords are systematically applied to relevant process parameters to identify deviations from intended design and operating conditions.</p>
        <p class="table-caption">Table 2 - Parameters and Guidewords / Deviations used for HAZOP</p>
        <table class="hazop-tbl">
          <thead><tr><th>Parameter</th><th>Guideword</th><th>Deviation</th></tr></thead>
          <tbody>
            <tr><td rowspan="4" style="text-align:center;font-weight:700;">Flow</td><td style="text-align:center;">No / Less</td><td style="text-align:center;">No / Less Flow</td></tr>
            <tr><td style="text-align:center;">More</td><td style="text-align:center;">More Flow</td></tr>
            <tr><td style="text-align:center;">Reverse</td><td style="text-align:center;">Reverse Flow</td></tr>
            <tr><td style="text-align:center;">Mis-directed</td><td style="text-align:center;">Misdirected Flow</td></tr>
            <tr><td rowspan="2" style="text-align:center;font-weight:700;">Level</td><td style="text-align:center;">Low</td><td style="text-align:center;">Low Level</td></tr>
            <tr><td style="text-align:center;">High</td><td style="text-align:center;">High Level</td></tr>
            <tr><td rowspan="2" style="text-align:center;font-weight:700;">Pressure</td><td style="text-align:center;">High</td><td style="text-align:center;">High Pressure</td></tr>
            <tr><td style="text-align:center;">Low</td><td style="text-align:center;">Low Pressure</td></tr>
            <tr><td rowspan="2" style="text-align:center;font-weight:700;">Temperature</td><td style="text-align:center;">High</td><td style="text-align:center;">High Temperature</td></tr>
            <tr><td style="text-align:center;">Low</td><td style="text-align:center;">Low Temperature</td></tr>
            <tr><td rowspan="6" style="text-align:center;font-weight:700;">Others</td><td style="text-align:center;">-</td><td style="text-align:center;">Leak / Rupture</td></tr>
            <tr><td style="text-align:center;">-</td><td style="text-align:center;">Start-up / Shutdown</td></tr>
            <tr><td style="text-align:center;">-</td><td style="text-align:center;">Maintenance</td></tr>
            <tr><td style="text-align:center;">-</td><td style="text-align:center;">Corrosion</td></tr>
            <tr><td style="text-align:center;">-</td><td style="text-align:center;">Operability</td></tr>
            <tr><td style="text-align:center;">-</td><td style="text-align:center;">Composition</td></tr>
          </tbody>
        </table>

        <h2 class="sec-sub-title" style="margin-top:16px;">4.2 Cause &amp; 4.3 Consequence</h2>
        <p><strong>Cause:</strong> A potential reason or initiating event (equipment failure, instrument malfunction, human error, or utility loss) that leads to a deviation.</p>
        <p><strong>Consequence:</strong> The credible outcome resulting from a deviation considering People, Environment, Asset, and Reputation impacts.</p>
      </div>

      <div class="section-block page-break-after">
        <h2 class="sec-sub-title">4.4 Risk Ranking</h2>
        <p>Risk ranking was carried out at three stages: <strong>Initial/Inherent Risk (I-Risk)</strong> without safeguards, <strong>Mitigated Risk (M-Risk)</strong> with existing safeguards, and <strong>Residual Risk (R-Risk)</strong> after recommendations (Risk = L × S, 1 to 25).</p>
        <p class="table-caption">Table 3 - Determining EHS Risk Severity Level – Guidance Criteria</p>
        <table class="hazop-tbl">
          <thead>
            <tr><th style="width:10%;">Rating</th><th>People Injury</th><th>Asset Losses</th><th>Environment Impact</th><th>Reputation</th></tr>
          </thead>
          <tbody>
            ${severityLevels.map(sl => {
              const c = sl.consequences || {};
              return `
                <tr>
                  <td style="text-align:center;font-weight:700;">${sl.level}</td>
                  <td>${esc(c.People || c.Safety || sl.name || '')}</td>
                  <td>${esc(c.Asset || c['Asset/Production'] || '')}</td>
                  <td>${esc(c.Environment || '')}</td>
                  <td>${esc(c.Reputation || sl.description || '')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <p class="table-caption" style="margin-top:14px;">Table 4 - Determining EHS Risk Likelihood – Guidance Criteria</p>
        <table class="hazop-tbl">
          <thead><tr><th style="width:10%;">Level</th><th style="width:18%;">Likelihood</th><th>Description</th><th style="width:20%;">Frequency</th></tr></thead>
          <tbody>
            ${likelihoodLevels.map(ll => `
              <tr>
                <td style="text-align:center;font-weight:700;">${ll.level}</td>
                <td style="font-weight:600;">${esc(ll.name)}</td>
                <td>${esc(ll.description)}</td>
                <td style="text-align:center;">${esc(ll.frequency)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="section-block page-break-after">
        <h2 class="sec-sub-title">4.4.3 Risk Matrix and Acceptance Criteria</h2>
        <p class="table-caption">Table 5 – Acceptance Criteria</p>
        <table class="hazop-tbl">
          <thead><tr><th>Risk Category</th><th>Risk Ranking</th><th>Risk Definitions</th><th>Recommendations Criteria</th></tr></thead>
          <tbody>
            <tr><td style="background:#ff0000;color:#fff;font-weight:700;">Risk level 1</td><td style="text-align:center;">16 to 25</td><td>Intolerable</td><td style="background:#ff0000;color:#fff;">Develop recommendations to bring risk immediately to level 3 or 4</td></tr>
            <tr><td style="background:#ffc000;font-weight:700;">Risk level 2</td><td style="text-align:center;">9 to 12</td><td>Undesirable (Needs Action)</td><td style="background:#ffc000;">Develop recommendations to bring risk to level 3 or 4</td></tr>
            <tr><td style="background:#4472c4;color:#fff;font-weight:700;">Risk level 3</td><td style="text-align:center;">4 to 8</td><td>Tolerable with controls</td><td style="background:#4472c4;color:#fff;">Team may suggest recommendations to bring risk to level 4</td></tr>
            <tr><td style="background:#92d050;font-weight:700;">Risk level 4</td><td style="text-align:center;">1 to 3</td><td>Tolerable As is</td><td style="background:#92d050;">Opportunity for improvement</td></tr>
          </tbody>
        </table>
        ${buildRiskMatrixHtml()}
        <p class="table-caption" style="text-align:center;">Figure 2 – 5×5 Risk Matrix</p>
      </div>

      <div class="section-block page-break-after">
        <h2 class="sec-sub-title">4.5 Safeguards &amp; IPL Criteria</h2>
        <p>Existing design features, instrumentation, and procedures were evaluated against CCPS LOPA Independent Protection Layer (IPL) criteria (<strong>Effective, Independent, Dependable, Auditable</strong>).</p>
        <p class="table-caption">Table 6 - Classification of Typical Safeguards</p>
        <table class="hazop-tbl">
          <thead><tr><th>Safeguard Type</th><th>Examples</th><th>IPL Credit</th></tr></thead>
          <tbody>
            <tr><td>Passive</td><td>PSV, rupture disc, dump tank</td><td>Yes</td></tr>
            <tr><td>Active – instrumented</td><td>HH pressure or temperature interlock (independent sensor, logic &amp; final element)</td><td>Yes</td></tr>
            <tr><td>Active – operator response</td><td>Alarm with a defined, timely response</td><td>Yes, if independent</td></tr>
            <tr><td>Detection only</td><td>Indication, alarms without a defined response</td><td>No</td></tr>
            <tr><td>Administrative</td><td>SOPs, training, PPE</td><td>No</td></tr>
          </tbody>
        </table>

        <h2 class="sec-sub-title" style="margin-top:16px;">4.6 Recommendations</h2>
        <p>Recommendations were raised wherever the Modified Risk was unacceptable, preferring engineering controls (instrumentation, alarms, interlocks) supported by administrative measures (SOPs, training, maintenance).</p>

        <h2 class="sec-sub-title" style="margin-top:14px;">4.7 Software Used</h2>
        <p><strong>${esc(cfg.softwareUsed || 'PS-MagnaShield')}</strong> was used to conduct and document the PHA study for <strong>${esc(clientName)}</strong>, systematically recording deviations, causes, consequences, safeguards, risk rankings, and recommendations.</p>
      </div>
    ` : ''}

    ${sections.teamAndWorkshop ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">5. ${esc(phaType)} TEAM &amp; WORKSHOP DETAILS</h1>
        <h2 class="sec-sub-title">5.1 Study Team</h2>
        <p class="table-caption">Table 7 - ${esc(phaType)} Team Members</p>
        <table class="hazop-tbl">
          <thead><tr><th style="width:7%;">SN</th><th>Name</th><th>Role / Department</th><th>Company</th></tr></thead>
          <tbody>
            ${teamMembers.length > 0 ? teamMembers.map(tm => `
              <tr>
                <td style="text-align:center;">${tm.srNo}</td>
                <td>${esc(tm.fullName)}</td>
                <td>${esc([tm.role, tm.discipline].filter(Boolean).join(' — '))}</td>
                <td>${esc(tm.company || clientName)}</td>
              </tr>
            `).join('') : `<tr><td colspan="4" style="text-align:center;color:#64748b;">No team members recorded.</td></tr>`}
          </tbody>
        </table>

        <h2 class="sec-sub-title" style="margin-top:18px;">5.2 Workshop Details</h2>
        <p class="table-caption">Table 8 – Workshop Details</p>
        <table class="hazop-tbl doc-ctrl-tbl">
          <thead><tr><th style="width:30%;">Particular</th><th>Details</th></tr></thead>
          <tbody>
            <tr><td><strong>Client</strong></td><td>${esc(clientName)}</td></tr>
            <tr><td><strong>Plant Location</strong></td><td>${esc(siteLocation)}</td></tr>
            <tr><td><strong>Study Type</strong></td><td>${esc(phaType)} Study</td></tr>
            <tr><td><strong>Workshop Date(s)</strong></td><td>${esc(workshopDatesDisplay)}</td></tr>
            <tr><td><strong>Venue</strong></td><td>${esc(cfg.workshopVenue || plantUnit || siteLocation)}</td></tr>
            <tr><td><strong>Study Leader</strong></td><td>${esc(reviewedBy || study.facilitator || study.studyCoordinator)}</td></tr>
            <tr><td><strong>Documentation Software</strong></td><td>${esc(cfg.softwareUsed || 'PS-MagnaShield')}</td></tr>
            <tr><td><strong>Systems Covered</strong></td><td>${esc(cfg.systemsCovered || studyTitle)}</td></tr>
            <tr><td><strong>Total P&amp;IDs / Documents</strong></td><td>${documents.pids.length || documents.all.length || nodeMarkedPids.length}</td></tr>
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.plantDescription ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">6. PLANT / PROCESS DESCRIPTION</h1>
        <p>${nl2br(cfg.processDescription && cfg.processDescription.trim() ? cfg.processDescription : defaults.processDescription)}</p>

        <h2 class="sec-sub-title" style="margin-top:16px;">6.2 LIST OF NODES &amp; P&amp;IDs</h2>
        <p>There are a total of <strong>${nodes.length}</strong> nodes considered for this study:</p>
        <p class="table-caption">Table 9 – Node List</p>
        <table class="hazop-tbl">
          <thead><tr><th style="width:8%;">Node No</th><th style="width:20%;">Node Description</th><th>Node Intent / Boundary</th><th style="width:22%;">P&amp;ID / Equipment</th></tr></thead>
          <tbody>
            ${nodes.length > 0 ? nodes.map(n => `
              <tr>
                <td style="text-align:center;font-weight:700;">${esc(n.nodeNumber)}</td>
                <td style="font-weight:600;">${esc(n.description)}</td>
                <td>${nl2br(n.intention || n.boundary || '')}</td>
                <td style="font-size:10px;">${esc(n.pidRefs || n.boundary || '')}</td>
              </tr>
            `).join('') : `<tr><td colspan="4" style="text-align:center;color:#64748b;">No nodes defined yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.conclusions ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">7. CONCLUSIONS AND RECOMMENDATIONS</h1>
        <p>${nl2br(cfg.conclusionsText && cfg.conclusionsText.trim() ? cfg.conclusionsText : defaultConclusions)}</p>
        ${buildSummaryTableHtml(summaryStats, `Table 10 - ${phaType} Study Summary`)}

        <p class="table-caption" style="margin-top:16px;">Table 11 - List of Recommendations</p>
        <table class="hazop-tbl">
          <thead>
            <tr>
              <th style="width:6%;">Sr. No.</th>
              <th style="width:8%;">REC NO</th>
              <th style="width:10%;">INHERENT RISK</th>
              <th style="width:10%;">MITIGATED RISK</th>
              <th>RECOMMENDATION</th>
              <th style="width:16%;">TYPE OF CHANGE</th>
              <th style="width:10%;">RESIDUAL RISK</th>
            </tr>
          </thead>
          <tbody>
            ${buildRecommendationsRowsHtml(recommendations)}
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.references ? `
      <div class="section-block page-break-after">
        <h1 class="sec-main-title">REFERENCES</h1>
        <ul>
          ${refItems.map(item => `<li>${esc(item)}</li>`).join('')}
        </ul>
        <div style="text-align:center;margin-top:120px;font-weight:700;color:#0e5a5a;letter-spacing:1px;">
          ..........END OF THE MAIN REPORT..........
        </div>
      </div>
    ` : ''}

    ${sections.att01 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 01 – Study Team Members</h1>
        <table class="hazop-tbl">
          <thead><tr><th style="width:8%;">Sr. No.</th><th>Name</th><th>Department / Role</th><th>Company</th></tr></thead>
          <tbody>
            ${teamMembers.length > 0 ? teamMembers.map(tm => `
              <tr>
                <td style="text-align:center;">${tm.srNo}</td>
                <td>${esc(tm.fullName)}</td>
                <td>${esc([tm.role, tm.discipline].filter(Boolean).join(' — '))}</td>
                <td>${esc(tm.company || clientName)}</td>
              </tr>
            `).join('') : `<tr><td colspan="4" style="text-align:center;color:#64748b;">No team members recorded.</td></tr>`}
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.att02 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 02 – Team Attendance Record</h1>
        <p style="font-size:11px;font-weight:700;">(P) Present &nbsp;&nbsp;&nbsp; (-) Unavailable &nbsp;&nbsp;&nbsp; | &nbsp;&nbsp;&nbsp; Total Sessions: ${meetingDates.length || 1}</p>
        ${buildAttendanceTablesHtml(teamMembers, meetingDates)}
      </div>
    ` : ''}

    ${sections.att03 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 03 – Drawing &amp; Reference Documents</h1>
        ${documents.pfds.length > 0 ? `
          <h3 class="att-sub">A. Process Flow Diagrams (PFD)</h3>
          <table class="hazop-tbl">
            <thead><tr><th style="width:8%;">Sr. No.</th><th style="width:24%;">Document ID</th><th>Document Name</th><th style="width:10%;">Rev. No</th></tr></thead>
            <tbody>${documents.pfds.map((d, i) => `<tr><td style="text-align:center;">${i + 1}</td><td>${esc(d.drawingId)}</td><td>${esc(d.description || d.originalFileName)}</td><td style="text-align:center;">${esc(d.revision)}</td></tr>`).join('')}</tbody>
          </table>
        ` : ''}
        ${documents.pids.length > 0 ? `
          <h3 class="att-sub">B. Piping and Instrumentation Diagrams (P&amp;ID)</h3>
          <table class="hazop-tbl">
            <thead><tr><th style="width:8%;">Sr. No.</th><th style="width:24%;">Document ID</th><th>Document Name</th><th style="width:10%;">Rev. No</th></tr></thead>
            <tbody>${documents.pids.map((d, i) => `<tr><td style="text-align:center;">${i + 1}</td><td>${esc(d.drawingId)}</td><td>${esc(d.description || d.originalFileName)}</td><td style="text-align:center;">${esc(d.revision)}</td></tr>`).join('')}</tbody>
          </table>
        ` : ''}
        ${documents.reports.length > 0 || documents.all.length === 0 ? `
          <h3 class="att-sub">C. Reference Documents &amp; Reports</h3>
          <table class="hazop-tbl">
            <thead><tr><th style="width:8%;">Sr. No.</th><th style="width:24%;">Document ID / Type</th><th>Document Name</th><th style="width:12%;">Rev / Date</th></tr></thead>
            <tbody>
              ${documents.reports.length > 0
                ? documents.reports.map((d, i) => `<tr><td style="text-align:center;">${i + 1}</td><td>${esc(d.drawingId || d.documentType)}</td><td>${esc(d.description || d.originalFileName)}</td><td style="text-align:center;">${esc(d.revision)}</td></tr>`).join('')
                : `<tr><td colspan="4" style="text-align:center;color:#64748b;">No reference documents uploaded.</td></tr>`}
            </tbody>
          </table>
        ` : ''}
      </div>
    ` : ''}

    ${sections.att04 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 04 – Node List</h1>
        <table class="hazop-tbl">
          <thead><tr><th style="width:8%;">Node No</th><th style="width:20%;">Node Description</th><th>Node Intent</th><th style="width:22%;">P&amp;ID</th></tr></thead>
          <tbody>
            ${nodes.length > 0 ? nodes.map(n => `
              <tr>
                <td style="text-align:center;font-weight:700;">${esc(n.nodeNumber)}</td>
                <td style="font-weight:600;">${esc(n.description)}</td>
                <td>${nl2br(n.intention || n.boundary || '')}</td>
                <td style="font-size:10px;">${esc(n.pidRefs || '')}</td>
              </tr>
            `).join('') : `<tr><td colspan="4" style="text-align:center;color:#64748b;">No nodes recorded.</td></tr>`}
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.att05 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 05 – ${esc(phaType)} Worksheet</h1>
        <table class="hazop-tbl worksheet-tbl">
          <thead>
            <tr>
              <th style="width:5%;">Node</th>
              <th style="width:11%;">Deviation</th>
              <th style="width:13%;">Cause</th>
              <th style="width:16%;">Consequence</th>
              <th style="width:7%;">IR (RR)</th>
              <th style="width:16%;">Existing Safeguards</th>
              <th style="width:7%;">MR (RR)</th>
              <th style="width:18%;">Recommendation</th>
              <th style="width:7%;">RR</th>
            </tr>
          </thead>
          <tbody>
            ${worksheetRows.length > 0 ? worksheetRows.map(r => `
              <tr>
                <td style="text-align:center;font-weight:700;">${esc(r.nodeNumber)}</td>
                <td>${esc(r.deviation)}</td>
                <td>${nl2br(r.cause)}</td>
                <td>${nl2br(r.consequencesUltimate || r.consequencesImmediate)}</td>
                <td style="text-align:center;font-weight:700;background:${r.inherentRR.bg};color:${r.inherentRR.text};">${esc(r.inherentRR.score || '-')}</td>
                <td>${nl2br(r.presentProtection)}</td>
                <td style="text-align:center;font-weight:700;background:${r.mitigatedRR.bg};color:${r.mitigatedRR.text};">${esc(r.mitigatedRR.score || '-')}</td>
                <td>${r.recommendationNo ? `<strong>${esc(r.recommendationNo)}:</strong> ` : ''}${nl2br(r.additionalProtection)}</td>
                <td style="text-align:center;font-weight:700;background:${r.residualRR.bg};color:${r.residualRR.text};">${esc(r.residualRR.score || '-')}</td>
              </tr>
            `).join('') : `<tr><td colspan="9" style="text-align:center;color:#64748b;padding:16px;">No PHA worksheet scenarios recorded.</td></tr>`}
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.att06 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 06 – Recommendations</h1>
        <table class="hazop-tbl">
          <thead>
            <tr>
              <th style="width:6%;">Sr. No.</th>
              <th style="width:8%;">REC NO</th>
              <th style="width:10%;">INHERENT RISK</th>
              <th style="width:10%;">MITIGATED RISK</th>
              <th>RECOMMENDATION</th>
              <th style="width:16%;">TYPE OF CHANGE</th>
              <th style="width:10%;">RESIDUAL RISK</th>
            </tr>
          </thead>
          <tbody>${buildRecommendationsRowsHtml(recommendations)}</tbody>
        </table>
      </div>
    ` : ''}

    ${sections.att07 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 07 – Risk Matrix</h1>
        ${buildRiskMatrixHtml()}
      </div>
    ` : ''}

    ${sections.att08 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 08 – ${esc(phaType)} Flowchart</h1>
        ${buildHazopFlowchartSvg()}
      </div>
    ` : ''}

    ${sections.att09 ? `
      <div class="section-block page-break-after">
        <h1 class="att-title">Attachment 09 – Attendance Sheet</h1>
        <p>Workshop Date(s): <strong>${esc(workshopDatesDisplay)}</strong> | Total Participants: <strong>${teamMembers.length}</strong></p>
        <table class="hazop-tbl">
          <thead><tr><th style="width:8%;">Sr. No.</th><th>Name</th><th>Discipline / Role</th><th>Company</th><th>Signature / Status</th></tr></thead>
          <tbody>
            ${teamMembers.length > 0 ? teamMembers.map(tm => `
              <tr>
                <td style="text-align:center;">${tm.srNo}</td>
                <td>${esc(tm.fullName)}</td>
                <td>${esc([tm.role, tm.discipline].filter(Boolean).join(' — '))}</td>
                <td>${esc(tm.company || clientName)}</td>
                <td style="text-align:center;">Present</td>
              </tr>
            `).join('') : `<tr><td colspan="5" style="text-align:center;color:#64748b;">No attendance data available.</td></tr>`}
          </tbody>
        </table>
      </div>
    ` : ''}

    ${sections.att10 ? `
      <div class="section-block ${mode === 'att10' ? '' : 'page-break-after'}">
        ${mode === 'att10' ? '' : '<h1 class="att-title">Attachment 10 – Node Marked P&amp;IDs</h1>'}
        ${nodeMarkedPids.length === 0 ? `<p style="color:#64748b;">No Node Marked P&amp;IDs uploaded in Nodes Registry yet.</p>` : nodeMarkedPids.map((pid, idx) => {
          const fileUrl = `${backendOrigin}${pid.attachmentPath}`;
          const isImg = (pid.mimeType || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(pid.originalFileName || '');
          const pdfPageImgs = renderedPidPages[String(pid._id)] || [];

          if (mode === 'att10') {
            if (isImg) {
              return `<div class="pid-fullpage-sheet"><img src="${esc(fileUrl)}" alt="${esc(pid.title)}" class="pid-fullpage-img" /></div>`;
            }
            if (pdfPageImgs.length > 0) {
              return pdfPageImgs.map((pgImg, pgIdx) =>
                `<div class="pid-fullpage-sheet"><img src="${pgImg}" alt="${esc(pid.title)} Page ${pgIdx + 1}" class="pid-fullpage-img" /></div>`
              ).join('');
            }
            return `<div class="pid-pdf-ref">📄 Loading PDF drawing: ${esc(pid.originalFileName)}...</div>`;
          }

          return `
            <div class="pid-attachment-card">
              <div class="pid-attachment-meta">
                <strong>${idx + 1}. ${esc(pid.title || pid.originalFileName)}</strong>
                <span>${pid.nodeNumber ? `Node ${esc(pid.nodeNumber)} | ` : ''}${pid.pidNumber ? `P&ID: ${esc(pid.pidNumber)} | ` : ''}${esc(pid.originalFileName)}</span>
              </div>
              ${isImg
                ? `<img src="${esc(fileUrl)}" alt="${esc(pid.title)}" class="pid-preview-img" />`
                : pdfPageImgs.length > 0
                  ? pdfPageImgs.map((pgImg, pgIdx) => `
                      <div style="margin-bottom:10px;page-break-inside:avoid;">
                        ${pdfPageImgs.length > 1 ? `<div style="font-size:8.5pt;color:#64748b;margin-bottom:4px;">Page ${pgIdx + 1} of ${pdfPageImgs.length}</div>` : ''}
                        <img src="${pgImg}" alt="${esc(pid.title)} Page ${pgIdx + 1}" class="pid-preview-img" />
                      </div>
                    `).join('')
                  : `<div class="pid-pdf-ref">📄 Rendering PDF pages for ${esc(pid.originalFileName)}... (click Refresh if needed)</div>`
              }
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}

    ${sections.att11 ? `
      <div class="section-block">
        <h1 class="att-title">Attachment 11 – MOM (HAZOP Workshop)</h1>
        ${momEntries.length > 0 ? `
          <table class="hazop-tbl">
            <thead><tr><th style="width:28%;">Topic / Section</th><th>Minutes / Notes</th></tr></thead>
            <tbody>
              ${momEntries.map(([k, v]) => `<tr><td><strong>${esc(k)}</strong></td><td>${nl2br(v)}</td></tr>`).join('')}
            </tbody>
          </table>
        ` : `<p style="color:#64748b;">No MOM notes recorded for this study yet.</p>`}
      </div>
    ` : ''}
  `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(studyTitle)} - ${esc(phaType)} Report</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm 14mm 14mm;
      @bottom-right {
        content: "Page " counter(page) " | " counter(pages);
        font-family: 'Segoe UI', Arial, sans-serif;
        font-size: 9pt;
        color: #64748b;
      }
    }
    ${sections.cover ? `
    @page :first {
      margin: 0;
      @bottom-right { content: ""; }
    }
    ` : ''}
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Segoe UI', Calibri, Arial, sans-serif;
      color: #0f172a;
      font-size: 10.5pt;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    /* Cover Page */
    .cover-page {
      width: 100%;
      min-height: 296mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
      page-break-after: always;
    }
    .cover-banner {
      height: 135mm;
      background: linear-gradient(135deg, #0f172a 0%, #164e63 50%, #0e7490 100%);
      position: relative;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      padding: 28px;
      color: #ffffff;
      overflow: hidden;
    }
    .cover-banner-overlay {
      text-align: center;
      background: rgba(15, 23, 42, 0.55);
      border: 1px solid rgba(255,255,255,0.25);
      border-radius: 10px;
      padding: 18px 28px;
      backdrop-filter: blur(4px);
    }
    .cover-badge {
      font-size: 10pt;
      letter-spacing: 2px;
      text-transform: uppercase;
      color: #67e8f9;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .cover-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px 36px;
    }
    .cover-main-title {
      font-size: 20pt;
      font-weight: 800;
      color: #0e6b6b;
      letter-spacing: 0.5px;
      margin: 0 0 6px 0;
    }
    .cover-sub-title {
      font-size: 13pt;
      font-weight: 600;
      color: #0e6b6b;
      margin: 0 0 28px 0;
    }
    .cover-prepared {
      font-size: 11pt;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .cover-client {
      font-size: 16pt;
      font-weight: 800;
      color: #0e6b6b;
      margin: 0 0 6px 0;
    }
    .cover-location {
      font-size: 10pt;
      color: #334155;
      max-width: 440px;
      margin-bottom: 24px;
    }
    .cover-logos-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 32px;
      margin-top: 8px;
    }
    .cover-logo-box {
      text-align: center;
    }
    .cover-logo-box img {
      max-height: 60px;
      max-width: 170px;
      object-fit: contain;
    }
    .cover-bottom-bar {
      height: 10px;
      background: #0e6b6b;
      width: 100%;
    }

    /* Running Header/Footer Table Layout */
    .report-shell-table {
      width: 100%;
      border-collapse: collapse;
    }
    .report-shell-table thead { display: table-header-group; }
    .report-shell-table tfoot { display: table-footer-group; }

    .running-header {
      width: 100%;
      border: 1px solid #334155;
      border-collapse: collapse;
      margin-bottom: 12px;
    }
    .running-header td {
      border: 1px solid #334155;
      padding: 6px 10px;
      vertical-align: middle;
    }
    .rh-left { width: 22%; text-align: left; }
    .rh-center { width: 56%; text-align: center; font-weight: 800; font-size: 10pt; text-transform: uppercase; color: #0f172a; }
    .rh-right { width: 22%; text-align: right; }
    .rh-logo { max-height: 42px; max-width: 125px; object-fit: contain; }
    .rh-client-fallback { font-size: 9pt; font-weight: 700; color: #0e6b6b; }

    .running-footer {
      border-top: 1px solid #94a3b8;
      padding-top: 5px;
      margin-top: 10px;
      display: flex;
      justify-content: space-between;
      font-size: 8.5pt;
      color: #334155;
    }

    /* Content Styling */
    .section-block {
      padding: 4px 2px;
    }
    .page-break-after {
      page-break-after: always;
    }
    .sec-main-title {
      text-align: center;
      color: #0e6b6b;
      font-size: 15pt;
      font-weight: 800;
      margin: 6px 0 14px 0;
      text-transform: uppercase;
    }
    .sec-sub-title {
      color: #0e6b6b;
      font-size: 11.5pt;
      font-weight: 700;
      margin: 14px 0 6px 0;
    }
    .att-title {
      text-align: center;
      font-size: 14pt;
      font-weight: 800;
      color: #0f172a;
      text-decoration: underline;
      margin: 4px 0 14px 0;
    }
    .att-sub {
      font-size: 10.5pt;
      font-weight: 700;
      color: #0e6b6b;
      margin: 12px 0 6px 0;
    }
    .disclaimer-box {
      border: 1.5px solid #334155;
      padding: 16px 20px;
      font-size: 9.8pt;
      line-height: 1.55;
    }
    .disclaimer-box h4 {
      text-align: center;
      margin: 8px 0 6px 0;
      font-size: 10.5pt;
      color: #0f172a;
    }

    .table-caption {
      text-align: center;
      font-weight: 700;
      font-size: 10pt;
      color: #0f172a;
      margin: 10px 0 6px 0;
    }
    .hazop-tbl {
      width: 100%;
      border-collapse: collapse;
      font-size: 9pt;
      margin-bottom: 10px;
    }
    .hazop-tbl th {
      background: #146c6c;
      color: #ffffff;
      border: 1px solid #1e293b;
      padding: 6px 7px;
      font-weight: 700;
      text-align: center;
    }
    .hazop-tbl td {
      border: 1px solid #334155;
      padding: 5px 7px;
      vertical-align: top;
    }
    .hazop-tbl tr { page-break-inside: avoid; }
    .doc-ctrl-tbl th { text-align: left; }
    .summary-tbl td { text-align: center; font-weight: 700; font-size: 10pt; }
    .worksheet-tbl { font-size: 8pt; }
    .worksheet-tbl th, .worksheet-tbl td { padding: 4px 5px; }

    /* Risk Matrix Table */
    .rm-table {
      width: 100%;
      max-width: 560px;
      margin: 0 auto;
      border-collapse: collapse;
    }
    .rm-table th, .rm-table td {
      border: 1px solid #334155;
      padding: 5px 6px;
    }
    .rm-axis-v {
      background: #cbd5e1;
      color: #0f172a;
      font-size: 9.5pt;
      text-align: center;
      width: 70px;
    }
    .rm-num {
      background: #cbd5e1;
      color: #0f172a;
      text-align: center;
      font-weight: 700;
      font-size: 10pt;
      width: 28px;
    }

    /* TOC */
    .toc-list { font-size: 10pt; line-height: 1.75; }
    .toc-item.major { font-weight: 700; margin-top: 4px; }
    .toc-item.sub { padding-left: 22px; color: #334155; }

    /* Attachment 10 P&IDs */
    .pid-attachment-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 14px;
      page-break-inside: avoid;
    }
    .pid-attachment-meta {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 9.5pt;
      margin-bottom: 8px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
    }
    .pid-preview-img {
      max-width: 100%;
      max-height: 210mm;
      display: block;
      margin: 0 auto;
      object-fit: contain;
    }
    .pid-fullpage-sheet {
      page-break-after: always;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4mm;
    }
    .pid-fullpage-sheet:last-child {
      page-break-after: auto;
    }
    .pid-fullpage-img {
      width: 100%;
      max-height: 270mm;
      object-fit: contain;
      display: block;
    }
    .pid-pdf-ref {
      font-size: 9.5pt;
      color: #1e40af;
      background: #eff6ff;
      padding: 8px 10px;
      border-radius: 4px;
    }

    @media screen {
      body { background: #e2e8f0; padding: 16px; }
      .cover-page, .report-shell-table {
        max-width: 210mm;
        margin: 0 auto 18px auto;
        background: #ffffff;
        box-shadow: 0 4px 16px rgba(15,23,42,0.12);
      }
      .report-shell-table > tbody > tr > td {
        padding: 0 14mm 12mm 14mm;
      }
      .report-shell-table > thead > tr > th,
      .report-shell-table > tfoot > tr > td {
        padding: 8mm 14mm 4mm 14mm;
      }
    }
  </style>
</head>
<body>
  ${sections.cover ? `
    <div class="cover-page">
      <div class="cover-banner">
        <div class="cover-banner-overlay">
          <div class="cover-badge">Process Safety Management • ${esc(phaType)} Report</div>
          <div style="font-size:13pt;font-weight:700;">${esc(docNo)} &nbsp;|&nbsp; ${esc(revNo)}</div>
        </div>
      </div>

      <div class="cover-body">
        <h1 class="cover-main-title">HAZARD AND OPERABILITY STUDY</h1>
        <div class="cover-sub-title">${esc(studyTitle)}</div>

        <div class="cover-prepared">Prepared for</div>
        <div class="cover-client">${esc(clientName)}</div>
        ${siteLocation ? `<div class="cover-location">${esc(siteLocation)}</div>` : ''}

        <div class="cover-prepared" style="margin-top:10px;">Submitted by</div>
        <div class="cover-logos-row">
          <div class="cover-logo-box">
            <img src="${esc(perpetualLogoUrl)}" alt="Perpetual Solutions" />
          </div>
          ${clientLogoUrl ? `
            <div class="cover-logo-box">
              <img src="${esc(clientLogoUrl)}" alt="${esc(clientName)}" />
            </div>
          ` : ''}
        </div>
      </div>

      <div class="cover-bottom-bar"></div>
    </div>
  ` : ''}

  ${mode === 'att10' ? `
    <div style="background:#ffffff;">
      ${mainReportBody}
    </div>
  ` : `
  <table class="report-shell-table">
    <thead>
      <tr>
        <th>
          <table class="running-header">
            <tr>
              <td class="rh-left">
                <img src="${esc(perpetualLogoUrl)}" alt="Perpetual Solutions" class="rh-logo" />
              </td>
              <td class="rh-center">${esc(studyTitle)}</td>
              <td class="rh-right">
                ${clientLogoUrl
                  ? `<img src="${esc(clientLogoUrl)}" alt="${esc(clientName)}" class="rh-logo" />`
                  : `<span class="rh-client-fallback">${esc(clientName)}</span>`}
              </td>
            </tr>
          </table>
        </th>
      </tr>
    </thead>
    <tfoot>
      <tr>
        <td>
          <div class="running-footer">
            <span>${esc(copyrightText)}</span>
            <span>${esc(docNo)} | ${esc(revNo)}</span>
          </div>
        </td>
      </tr>
    </tfoot>
    <tbody>
      <tr>
        <td>
          ${mainReportBody}
        </td>
      </tr>
    </tbody>
  </table>
  `}
</body>
</html>`;
}
