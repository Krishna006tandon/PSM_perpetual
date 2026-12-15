import * as XLSX from 'xlsx-js-style';

const BORDER_THIN = {
  top: { style: 'thin', color: { rgb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } }
};

const makeStyle = (bgHex, fgHex = '0F172A', bold = false, align = 'left') => ({
  fill: bgHex ? { patternType: 'solid', fgColor: { rgb: bgHex } } : undefined,
  font: { name: 'Calibri', sz: 11, bold, color: { rgb: fgHex } },
  alignment: { vertical: 'center', horizontal: align, wrapText: true },
  border: BORDER_THIN
});

const HEADER_BLUE = makeStyle('1D4ED8', 'FFFFFF', true, 'center');
const CELL_BLUE = makeStyle('DBEAFE', '1E3A8A', true, 'left');
const CELL_LIGHT_BLUE = makeStyle('EFF6FF', '0F172A', false, 'left');

const HEADER_RED = makeStyle('DC2626', 'FFFFFF', true, 'center');
const CELL_RED = makeStyle('FEE2E2', '991B1B', true, 'left');

const HEADER_PURPLE = makeStyle('7C3AED', 'FFFFFF', true, 'center');
const CELL_PURPLE = makeStyle('F3E8FF', '5B21B6', true, 'left');

const HEADER_AMBER = makeStyle('D97706', 'FFFFFF', true, 'center');
const CELL_AMBER = makeStyle('FEF3C7', '92400E', true, 'center');

const HEADER_TEAL = makeStyle('0D9488', 'FFFFFF', true, 'center');
const CELL_LIGHT_TEAL = makeStyle('F0FDFA', '0F172A', false, 'left');

const HEADER_SLATE = makeStyle('1E293B', 'FFFFFF', true, 'center');
const CELL_SLATE = makeStyle('F8FAFC', '0F172A', false, 'left');
const CELL_PLAIN = makeStyle('FFFFFF', '0F172A', false, 'left');
const CELL_CENTER = makeStyle('FFFFFF', '0F172A', false, 'center');
const TITLE_STYLE = makeStyle('0F172A', 'FFFFFF', true, 'left');
const META_LABEL = makeStyle('E2E8F0', '1E293B', true, 'left');
const META_VAL = makeStyle('FFFFFF', '0F172A', false, 'left');

function setCell(ws, r, c, value, style, formula = null) {
  const addr = XLSX.utils.encode_cell({ r, c });
  if (formula) {
    ws[addr] = { t: 's', f: formula, s: style };
  } else if (typeof value === 'number') {
    ws[addr] = { t: 'n', v: value, s: style };
  } else {
    ws[addr] = { t: 's', v: value ?? '', s: style };
  }
}

export function exportBowTieExcel(targetBowtie, study = {}) {
  if (!targetBowtie) return;

  const wb = XLSX.utils.book_new();
  const todayStr = new Date().toISOString().split('T')[0];
  const barriers = targetBowtie.barriers || [];
  const causeBarriers = barriers.filter(b => b.barrier_type === 'cause');
  const consBarriers = barriers.filter(b => b.barrier_type === 'consequence');

  // =========================================================================
  // 1. BOW-TIE OVERVIEW (Worksheet format ahead of Risk Mapping & Health Check)
  // =========================================================================
  const overviewWs = {};
  const overviewRows = [
    ['BOW-TIE ANALYSIS OVERVIEW', ''],
    ['Study Title', study.title || 'PHA Study'],
    ['Plant Name', study.plant || ''],
    ['Study Type', study.studyType || 'HAZOP / PHA'],
    ['Company Code', study.companyCode || ''],
    ['Date', todayStr],
    ['Section / Node', targetBowtie.section || 'General'],
    ['Top Event (Consequence)', targetBowtie.eventName || ''],
    ['Hazard Description', targetBowtie.hazardDescription || ''],
    ['Risk Owner Name', targetBowtie.riskOwnerName || ''],
    ['Initial Risk Rating', Number(targetBowtie.riskRating) || 0],
    ['Total Cause / Threat Barriers (PB)', causeBarriers.length],
    ['Total Consequence / Mitigative Barriers (MB)', consBarriers.length]
  ];
  overviewRows.forEach((row, rIdx) => {
    if (rIdx === 0) {
      setCell(overviewWs, rIdx, 0, row[0], TITLE_STYLE);
      setCell(overviewWs, rIdx, 1, '', TITLE_STYLE);
    } else {
      setCell(overviewWs, rIdx, 0, row[0], META_LABEL);
      const valStyle = row[0].includes('Top Event') ? CELL_RED : META_VAL;
      setCell(overviewWs, rIdx, 1, row[1], valStyle);
    }
  });
  overviewWs['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
  overviewWs['!cols'] = [{ wch: 36 }, { wch: 70 }];
  overviewWs['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: overviewRows.length - 1, c: 1 } });
  XLSX.utils.book_append_sheet(wb, overviewWs, 'Bow-Tie Overview');

  // =========================================================================
  // 2. RISK MAPPING (Cause/Threat [Blue] -> PB -> Top Event [Red] -> Risk -> MB -> Final Effect [Purple])
  // =========================================================================
  const rmWs = {};
  let rPtr = 0;

  // Metadata banner
  setCell(rmWs, rPtr, 0, 'TEMPLATE - 1 (Risk Mapping)', TITLE_STYLE);
  for (let c = 1; c < 24; c++) setCell(rmWs, rPtr, c, '', TITLE_STYLE);
  rPtr++;

  setCell(rmWs, rPtr, 0, 'Top Event:', META_LABEL);
  setCell(rmWs, rPtr, 1, targetBowtie.eventName || '', CELL_RED);
  setCell(rmWs, rPtr, 2, 'Hazard:', META_LABEL);
  setCell(rmWs, rPtr, 3, targetBowtie.hazardDescription || '', META_VAL);
  setCell(rmWs, rPtr, 4, 'Risk Owner:', META_LABEL);
  setCell(rmWs, rPtr, 5, targetBowtie.riskOwnerName || '', META_VAL);
  rPtr += 2;

  const rmHeaders = [
    { label: 'Sr. No', style: HEADER_SLATE, width: 8 },
    { label: 'Cause / Threat', style: HEADER_BLUE, width: 30 },
    { label: 'Preventive Barrier (PB)', style: HEADER_BLUE, width: 34 },
    { label: 'PB Tag No', style: HEADER_BLUE, width: 14 },
    { label: 'PB Owner', style: HEADER_BLUE, width: 18 },
    { label: 'Escalation Factor (PB)', style: HEADER_SLATE, width: 22 },
    { label: 'Escalation Control (PB)', style: HEADER_SLATE, width: 22 },
    { label: 'Available / New', style: HEADER_SLATE, width: 14 },
    { label: 'Type (Engg/Adm)', style: HEADER_SLATE, width: 14 },
    { label: 'Top Event / Consequence', style: HEADER_RED, width: 32 },
    { label: 'C', style: HEADER_AMBER, width: 6 },
    { label: 'P', style: HEADER_AMBER, width: 6 },
    { label: 'R (C×P)', style: HEADER_AMBER, width: 9 },
    { label: 'Mitigative Barrier (MB)', style: HEADER_TEAL, width: 34 },
    { label: 'MB Tag No', style: HEADER_TEAL, width: 14 },
    { label: 'MB Owner', style: HEADER_TEAL, width: 18 },
    { label: 'Final Effect / Consequence', style: HEADER_PURPLE, width: 30 },
    { label: 'Final C', style: HEADER_AMBER, width: 8 },
    { label: 'Final P', style: HEADER_AMBER, width: 8 },
    { label: 'Final R', style: HEADER_AMBER, width: 9 },
    { label: 'Recommendation for New Barrier', style: HEADER_SLATE, width: 34 },
    { label: 'Rec C', style: HEADER_SLATE, width: 7 },
    { label: 'Rec P', style: HEADER_SLATE, width: 7 },
    { label: 'Rec R', style: HEADER_SLATE, width: 7 }
  ];

  rmHeaders.forEach((h, cIdx) => setCell(rmWs, rPtr, cIdx, h.label, h.style));
  rPtr++;

  const maxRows = Math.max(causeBarriers.length, consBarriers.length, 1);
  for (let i = 0; i < maxRows; i++) {
    const cb = causeBarriers[i] || null;
    const mb = consBarriers[i] || null;
    const recText = [cb?.recommendation, mb?.recommendation].filter(Boolean).join(' | ');
    const recC = mb?.c_rec || cb?.c_rec || '';
    const recP = mb?.p_rec || cb?.p_rec || '';
    const recR = mb?.r_rec || cb?.r_rec || '';

    setCell(rmWs, rPtr, 0, i + 1, CELL_CENTER);
    setCell(rmWs, rPtr, 1, cb ? (cb.threat_or_consequence_name || 'Threat') : '', CELL_BLUE);
    setCell(rmWs, rPtr, 2, cb ? (cb.pb || []).join('; ') : '', CELL_LIGHT_BLUE);
    setCell(rmWs, rPtr, 3, cb ? (cb.pb_tag_no || []).join(', ') : '', CELL_LIGHT_BLUE);
    setCell(rmWs, rPtr, 4, cb ? (cb.barrier_owner || []).join(', ') : '', CELL_LIGHT_BLUE);
    setCell(rmWs, rPtr, 5, cb ? (cb.escalation_factor || '') : '', CELL_SLATE);
    setCell(rmWs, rPtr, 6, cb ? (cb.escalation_control || '') : '', CELL_SLATE);
    setCell(rmWs, rPtr, 7, cb ? (cb.available_new || 'Available') : '', CELL_SLATE);
    setCell(rmWs, rPtr, 8, cb ? (cb.type || 'Engg') : '', CELL_SLATE);
    setCell(rmWs, rPtr, 9, targetBowtie.eventName || '', CELL_RED);
    setCell(rmWs, rPtr, 10, cb ? (cb.c || 0) : '', CELL_AMBER);
    setCell(rmWs, rPtr, 11, cb ? (cb.p || 0) : '', CELL_AMBER);
    setCell(rmWs, rPtr, 12, cb ? (cb.r || 0) : '', CELL_AMBER);
    setCell(rmWs, rPtr, 13, mb ? (mb.pb || []).join('; ') : '', CELL_LIGHT_TEAL);
    setCell(rmWs, rPtr, 14, mb ? (mb.pb_tag_no || []).join(', ') : '', CELL_LIGHT_TEAL);
    setCell(rmWs, rPtr, 15, mb ? (mb.barrier_owner || []).join(', ') : '', CELL_LIGHT_TEAL);
    setCell(rmWs, rPtr, 16, mb ? (mb.threat_or_consequence_name || 'Final Effect') : '', CELL_PURPLE);
    setCell(rmWs, rPtr, 17, mb ? (mb.c || 0) : '', CELL_AMBER);
    setCell(rmWs, rPtr, 18, mb ? (mb.p || 0) : '', CELL_AMBER);
    setCell(rmWs, rPtr, 19, mb ? (mb.r || 0) : '', CELL_AMBER);
    setCell(rmWs, rPtr, 20, recText, CELL_PLAIN);
    setCell(rmWs, rPtr, 21, recC, CELL_CENTER);
    setCell(rmWs, rPtr, 22, recP, CELL_CENTER);
    setCell(rmWs, rPtr, 23, recR, CELL_CENTER);
    rPtr++;
  }

  rmWs['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 23 } }];
  rmWs['!cols'] = rmHeaders.map(h => ({ wch: h.width }));
  rmWs['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rPtr - 1, c: 23 } });
  XLSX.utils.book_append_sheet(wb, rmWs, 'Risk Mapping');

  // =========================================================================
  // 3. BARRIER HEALTH CHECK (Auto-populated PB & MB barriers + PACA formula)
  // =========================================================================
  const hcWs = {};
  let hRow = 0;

  setCell(hcWs, hRow, 0, 'Plant Name', META_LABEL);
  setCell(hcWs, hRow, 1, study.plant || '', META_VAL);
  setCell(hcWs, hRow, 2, 'Top Event', META_LABEL);
  setCell(hcWs, hRow, 3, targetBowtie.eventName || '', CELL_RED);
  hRow++;

  setCell(hcWs, hRow, 0, 'Date:', META_LABEL);
  setCell(hcWs, hRow, 1, todayStr, META_VAL);
  setCell(hcWs, hRow, 6, 'PACA Rule:', META_LABEL);
  setCell(hcWs, hRow, 7, 'BAD if any of G to J column is N, Else Good', META_VAL);
  hRow++;

  setCell(hcWs, hRow, 0, 'Barrier Health Check', TITLE_STYLE);
  for (let c = 1; c < 15; c++) setCell(hcWs, hRow, c, '', TITLE_STYLE);
  hRow++;

  const hcHeaders = [
    { label: 'SN', width: 6 },
    { label: 'Barrier description', width: 38 },
    { label: 'Barrier Tag No', width: 16 },
    { label: 'Barrier Owner Name', width: 20 },
    { label: 'Preventive / Mitigative', width: 18 },
    { label: 'Frequency', width: 14 },
    { label: 'Is Procedure Available (Y/N)', width: 16 },
    { label: 'Is Accountability Defined (Y/N)', width: 16 },
    { label: 'Is Competency defined (Y/N)', width: 16 },
    { label: 'Is Assurance Process Defined (Y/N)', width: 16 },
    { label: 'Observations/ Finding/ Gaps found during audits', width: 32 },
    { label: 'Health of the Barrier (Good/Bad)', width: 18 },
    { label: 'Audit Date', width: 14 },
    { label: 'Status (Completed/ Pending/ Ongoing)', width: 18 },
    { label: 'Action identified post audit (Action Required if Health is BAD)', width: 38 }
  ];
  hcHeaders.forEach((h, cIdx) => setCell(hcWs, hRow, cIdx, h.label, HEADER_SLATE));
  hRow++;

  const orderedBarriers = [...causeBarriers, ...consBarriers];
  let sn = 1;
  orderedBarriers.forEach(b => {
    const elements = (b.pb && b.pb.length > 0) ? b.pb : [''];
    elements.forEach((desc, idx) => {
      const tag = (b.pb_tag_no && b.pb_tag_no[idx]) ? b.pb_tag_no[idx] : '';
      const owner = (b.barrier_owner && b.barrier_owner[idx]) ? b.barrier_owner[idx] : '';
      const saved = (b.health_checks && b.health_checks[idx]) ? b.health_checks[idx] : {};
      const excelRowNum = hRow + 1;
      const formula = `IF(OR(G${excelRowNum}="N",H${excelRowNum}="N",I${excelRowNum}="N",J${excelRowNum}="N"),"BAD",IF(OR(G${excelRowNum}="Y",H${excelRowNum}="Y",I${excelRowNum}="Y",J${excelRowNum}="Y"),"Good",""))`;

      const typeLabel = b.barrier_type === 'cause' ? 'Preventive' : 'Mitigative';
      const typeStyle = b.barrier_type === 'cause' ? CELL_LIGHT_BLUE : CELL_LIGHT_TEAL;

      setCell(hcWs, hRow, 0, sn++, CELL_CENTER);
      setCell(hcWs, hRow, 1, desc || 'Barrier', CELL_PLAIN);
      setCell(hcWs, hRow, 2, tag, CELL_CENTER);
      setCell(hcWs, hRow, 3, owner, CELL_PLAIN);
      setCell(hcWs, hRow, 4, typeLabel, typeStyle);
      setCell(hcWs, hRow, 5, saved.frequency || '12 Months', CELL_CENTER);
      setCell(hcWs, hRow, 6, saved.procedure_available || '', CELL_CENTER);
      setCell(hcWs, hRow, 7, saved.accountability_defined || '', CELL_CENTER);
      setCell(hcWs, hRow, 8, saved.competency_defined || '', CELL_CENTER);
      setCell(hcWs, hRow, 9, saved.assurance_defined || '', CELL_CENTER);
      setCell(hcWs, hRow, 10, saved.observations || '', CELL_PLAIN);
      setCell(hcWs, hRow, 11, '', saved.health_status === 'BAD' ? CELL_RED : CELL_CENTER, formula);
      setCell(hcWs, hRow, 12, saved.audit_date || '', CELL_CENTER);
      setCell(hcWs, hRow, 13, saved.audit_status || 'Pending', CELL_CENTER);
      setCell(hcWs, hRow, 14, saved.post_audit_action || '', CELL_PLAIN);
      hRow++;
    });
  });

  hcWs['!merges'] = [{ s: { r: 2, c: 0 }, e: { r: 2, c: 14 } }];
  hcWs['!cols'] = hcHeaders.map(h => ({ wch: h.width }));
  hcWs['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(hRow - 1, 3), c: 14 } });
  XLSX.utils.book_append_sheet(wb, hcWs, 'Barrier Health Check');

  // =========================================================================
  // 4. RECOMMENDATIONS & ACTIONS (HAZOP-style under Bow-Tie)
  // =========================================================================
  const actWs = {};
  let aRow = 0;

  setCell(actWs, aRow, 0, 'Plant Name', META_LABEL);
  setCell(actWs, aRow, 1, study.plant || '', META_VAL);
  setCell(actWs, aRow, 2, 'Top Event', META_LABEL);
  setCell(actWs, aRow, 3, targetBowtie.eventName || '', CELL_RED);
  aRow++;

  setCell(actWs, aRow, 0, 'Date:', META_LABEL);
  setCell(actWs, aRow, 1, todayStr, META_VAL);
  setCell(actWs, aRow, 2, 'Risk Owner:', META_LABEL);
  setCell(actWs, aRow, 3, targetBowtie.riskOwnerName || '', META_VAL);
  aRow++;

  setCell(actWs, aRow, 0, 'Imp. :- Execute every action through MOC.', CELL_AMBER);
  for (let c = 1; c < 10; c++) setCell(actWs, aRow, c, '', CELL_AMBER);
  aRow++;

  const actHeaders = [
    { label: 'Sr. No', width: 8 },
    { label: 'Source', width: 20 },
    { label: 'Barrier Type', width: 18 },
    { label: 'Threat / Consequence', width: 28 },
    { label: 'Barrier Tag No', width: 16 },
    { label: 'Recommendation / Action', width: 45 },
    { label: 'Action By', width: 20 },
    { label: 'Target Completion', width: 16 },
    { label: 'Status', width: 14 },
    { label: 'Remark', width: 28 }
  ];
  actHeaders.forEach((h, cIdx) => setCell(actWs, aRow, cIdx, h.label, HEADER_SLATE));
  aRow++;

  let actSn = 1;
  orderedBarriers.forEach(b => {
    const bType = b.barrier_type === 'cause' ? 'Preventive (PB)' : 'Mitigative (MB)';
    const tags = (b.pb_tag_no || []).join(', ');
    if (b.recommendation && b.recommendation.trim() !== '') {
      setCell(actWs, aRow, 0, actSn++, CELL_CENTER);
      setCell(actWs, aRow, 1, 'Risk Mapping', CELL_PLAIN);
      setCell(actWs, aRow, 2, bType, b.barrier_type === 'cause' ? CELL_LIGHT_BLUE : CELL_LIGHT_TEAL);
      setCell(actWs, aRow, 3, b.threat_or_consequence_name || '', CELL_PLAIN);
      setCell(actWs, aRow, 4, tags, CELL_CENTER);
      setCell(actWs, aRow, 5, b.recommendation, CELL_PLAIN);
      setCell(actWs, aRow, 6, b.action_by || '', CELL_PLAIN);
      setCell(actWs, aRow, 7, b.target_completion ? b.target_completion.split('T')[0] : '', CELL_CENTER);
      setCell(actWs, aRow, 8, b.status || 'Open', CELL_CENTER);
      setCell(actWs, aRow, 9, b.remark || '', CELL_PLAIN);
      aRow++;
    }

    (b.health_checks || []).forEach((hc, idx) => {
      if (hc && hc.post_audit_action && hc.post_audit_action.trim() !== '') {
        const elTag = (b.pb_tag_no && b.pb_tag_no[idx]) ? b.pb_tag_no[idx] : tags;
        setCell(actWs, aRow, 0, actSn++, CELL_CENTER);
        setCell(actWs, aRow, 1, 'Barrier Health Check', CELL_PLAIN);
        setCell(actWs, aRow, 2, bType, b.barrier_type === 'cause' ? CELL_LIGHT_BLUE : CELL_LIGHT_TEAL);
        setCell(actWs, aRow, 3, b.threat_or_consequence_name || '', CELL_PLAIN);
        setCell(actWs, aRow, 4, elTag, CELL_CENTER);
        setCell(actWs, aRow, 5, hc.post_audit_action, CELL_PLAIN);
        setCell(actWs, aRow, 6, hc.action_by || '', CELL_PLAIN);
        setCell(actWs, aRow, 7, hc.target_completion || '', CELL_CENTER);
        setCell(actWs, aRow, 8, hc.audit_status || 'Pending', CELL_CENTER);
        setCell(actWs, aRow, 9, hc.remark || '', CELL_PLAIN);
        aRow++;
      }
    });
  });

  actWs['!merges'] = [{ s: { r: 2, c: 0 }, e: { r: 2, c: 9 } }];
  actWs['!cols'] = actHeaders.map(h => ({ wch: h.width }));
  actWs['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(aRow - 1, 3), c: 9 } });
  XLSX.utils.book_append_sheet(wb, actWs, 'Recommendations & Actions');

  XLSX.writeFile(wb, `bowtie-${(targetBowtie.eventName || 'analysis').replace(/\s+/g, '_')}.xlsx`);
}
