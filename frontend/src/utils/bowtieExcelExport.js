import ExcelJS from 'exceljs';
import { renderBowTieDiagramPng } from './bowtieDiagramCanvas';
import { buildBowTieNumberMaps } from './bowtieNumbering';

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
};

function styleCell(cell, { bg, fg = 'FF0F172A', bold = false, align = 'left' } = {}) {
  if (bg) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
  }
  cell.font = { name: 'Calibri', size: 11, bold, color: { argb: fg } };
  cell.alignment = { vertical: 'middle', horizontal: align, wrapText: true };
  cell.border = THIN_BORDER;
}

const S_TITLE = { bg: 'FF0F172A', fg: 'FFFFFFFF', bold: true, align: 'left' };
const S_META_LBL = { bg: 'FFE2E8F0', fg: 'FF1E293B', bold: true, align: 'left' };
const S_META_VAL = { bg: 'FFFFFFFF', fg: 'FF0F172A', bold: false, align: 'left' };

const S_HDR_BLUE = { bg: 'FF1D4ED8', fg: 'FFFFFFFF', bold: true, align: 'center' };
const S_CELL_BLUE = { bg: 'FFDBEAFE', fg: 'FF1E3A8A', bold: true, align: 'left' };
const S_CELL_LBLUE = { bg: 'FFEFF6FF', fg: 'FF0F172A', bold: false, align: 'left' };

const S_HDR_RED = { bg: 'FFDC2626', fg: 'FFFFFFFF', bold: true, align: 'center' };
const S_CELL_RED = { bg: 'FFFEE2E2', fg: 'FF991B1B', bold: true, align: 'left' };

const S_HDR_PURPLE = { bg: 'FF7C3AED', fg: 'FFFFFFFF', bold: true, align: 'center' };
const S_CELL_PURPLE = { bg: 'FFF3E8FF', fg: 'FF5B21B6', bold: true, align: 'left' };

const S_HDR_AMBER = { bg: 'FFD97706', fg: 'FFFFFFFF', bold: true, align: 'center' };
const S_CELL_AMBER = { bg: 'FFFEF3C7', fg: 'FF92400E', bold: true, align: 'center' };

const S_HDR_TEAL = { bg: 'FF0D9488', fg: 'FFFFFFFF', bold: true, align: 'center' };
const S_CELL_LTEAL = { bg: 'FFF0FDFA', fg: 'FF0F172A', bold: false, align: 'left' };

const S_HDR_SLATE = { bg: 'FF1E293B', fg: 'FFFFFFFF', bold: true, align: 'center' };
const S_CELL_SLATE = { bg: 'FFF8FAFC', fg: 'FF0F172A', bold: false, align: 'left' };
const S_PLAIN = { bg: 'FFFFFFFF', fg: 'FF0F172A', bold: false, align: 'left' };
const S_CENTER = { bg: 'FFFFFFFF', fg: 'FF0F172A', bold: false, align: 'center' };

export async function exportBowTieExcel(targetBowtie, study = {}) {
  if (!targetBowtie) return;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'PSM Perpetual';
  wb.created = new Date();

  const todayStr = new Date().toISOString().split('T')[0];
  const studyTitle = study.studyName || study.title || 'PHA Study';
  const plantName = [study.facility, study.plantUnit].filter(Boolean).join(' - ') || study.plant || '';
  const studyType = study.phaType || study.studyType || 'HAZOP / PHA';
  const defaultRiskOwner = targetBowtie.riskOwnerName || study.owner || study.studyCoordinator || '';

  const barriers = targetBowtie.barriers || [];
  const causeBarriers = barriers.filter(b => b.barrier_type === 'cause');
  const consBarriers = barriers.filter(b => b.barrier_type === 'consequence');
  const numberMaps = buildBowTieNumberMaps(barriers, targetBowtie);
  const numberMap = numberMaps.byBarrierId;

  // =========================================================================
  // 1. BOW TIE (Graphical Bow-Tie Diagram embedded as crisp PNG)
  // =========================================================================
  const diagWs = wb.addWorksheet('Bow Tie', { views: [{ showGridLines: false }] });
  const diagTitleCell = diagWs.getCell(1, 1);
  diagTitleCell.value = `BOW-TIE DIAGRAM — ${targetBowtie.eventName || 'Top Event'}`;
  diagTitleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F172A' } };

  try {
    const png = renderBowTieDiagramPng(targetBowtie);
    if (png && png.base64) {
      const imageId = wb.addImage({
        base64: png.base64,
        extension: 'png'
      });
      const maxWidth = 1400;
      const scale = png.width > maxWidth ? maxWidth / png.width : 1;
      diagWs.addImage(imageId, {
        tl: { col: 0.2, row: 1.5 },
        ext: {
          width: Math.round(png.width * scale),
          height: Math.round(png.height * scale)
        }
      });
    }
  } catch (err) {
    console.error('Failed to render Bow-Tie diagram image for Excel:', err);
  }

  // =========================================================================
  // 2. BOW-TIE OVERVIEW
  // =========================================================================
  const overviewWs = wb.addWorksheet('Bow-Tie Overview');
  overviewWs.columns = [{ width: 38 }, { width: 72 }];

  const ovHdr = overviewWs.addRow(['BOW-TIE ANALYSIS OVERVIEW', '']);
  overviewWs.mergeCells(1, 1, 1, 2);
  styleCell(ovHdr.getCell(1), S_TITLE);
  styleCell(ovHdr.getCell(2), S_TITLE);
  ovHdr.height = 24;

  const overviewRows = [
    ['Study Title', studyTitle],
    ['Plant / Facility', plantName],
    ['Study Type', studyType],
    ['Company Code', study.companyCode || ''],
    ['Date', todayStr],
    ['Section / Node', targetBowtie.section || 'General'],
    ['Top Event (Consequence)', targetBowtie.eventName || ''],
    ['Hazard Description', targetBowtie.hazardDescription || ''],
    ['Risk Owner Name', defaultRiskOwner],
    ['Initial Risk Rating', Number(targetBowtie.riskRating) || 0],
    ['Total Cause / Threat Barriers (PB)', causeBarriers.length],
    ['Total Consequence / Mitigative Barriers (MB)', consBarriers.length]
  ];
  overviewRows.forEach(([lbl, val]) => {
    const row = overviewWs.addRow([lbl, val]);
    styleCell(row.getCell(1), S_META_LBL);
    styleCell(row.getCell(2), lbl.includes('Top Event') ? S_CELL_RED : S_META_VAL);
    row.height = 22;
  });

  // =========================================================================
  // 3. RISK MAPPING (Cause/Threat [Blue] -> PB -> Top Event [Red] -> Risk -> MB -> Final Effect [Purple])
  // =========================================================================
  const rmWs = wb.addWorksheet('Risk Mapping');
  const rmHeaderSpec = [
    { label: 'Sr. No', style: S_HDR_SLATE, width: 8 },
    { label: 'Cause / Threat', style: S_HDR_BLUE, width: 30 },
    { label: 'Preventive Barrier (PB)', style: S_HDR_BLUE, width: 34 },
    { label: 'PB Tag No', style: S_HDR_BLUE, width: 14 },
    { label: 'PB Owner', style: S_HDR_BLUE, width: 18 },
    { label: 'Escalation Factor (PB)', style: S_HDR_SLATE, width: 22 },
    { label: 'Escalation Control (PB)', style: S_HDR_SLATE, width: 22 },
    { label: 'Available / New', style: S_HDR_SLATE, width: 14 },
    { label: 'Type (Engg/Adm)', style: S_HDR_SLATE, width: 14 },
    { label: 'Top Event / Consequence', style: S_HDR_RED, width: 32 },
    { label: 'C', style: S_HDR_AMBER, width: 6 },
    { label: 'P', style: S_HDR_AMBER, width: 6 },
    { label: 'R (C×P)', style: S_HDR_AMBER, width: 9 },
    { label: 'Mitigative Barrier (MB)', style: S_HDR_TEAL, width: 34 },
    { label: 'MB Tag No', style: S_HDR_TEAL, width: 14 },
    { label: 'MB Owner', style: S_HDR_TEAL, width: 18 },
    { label: 'Final Effect / Consequence', style: S_HDR_PURPLE, width: 30 },
    { label: 'Final C', style: S_HDR_AMBER, width: 8 },
    { label: 'Final P', style: S_HDR_AMBER, width: 8 },
    { label: 'Final R', style: S_HDR_AMBER, width: 9 },
    { label: 'Recommendation for New Barrier', style: S_HDR_SLATE, width: 34 },
    { label: 'Rec C', style: S_HDR_SLATE, width: 7 },
    { label: 'Rec P', style: S_HDR_SLATE, width: 7 },
    { label: 'Rec R', style: S_HDR_SLATE, width: 7 }
  ];
  rmWs.columns = rmHeaderSpec.map(h => ({ width: h.width }));

  const rmBanner = rmWs.addRow(['TEMPLATE - 1 (Risk Mapping)']);
  rmWs.mergeCells(1, 1, 1, 24);
  for (let c = 1; c <= 24; c++) styleCell(rmBanner.getCell(c), S_TITLE);
  rmBanner.height = 24;

  const rmMeta = rmWs.addRow([
    'Top Event:', targetBowtie.eventName || '',
    'Hazard:', targetBowtie.hazardDescription || '',
    'Risk Owner:', defaultRiskOwner
  ]);
  styleCell(rmMeta.getCell(1), S_META_LBL);
  styleCell(rmMeta.getCell(2), S_CELL_RED);
  styleCell(rmMeta.getCell(3), S_META_LBL);
  styleCell(rmMeta.getCell(4), S_META_VAL);
  styleCell(rmMeta.getCell(5), S_META_LBL);
  styleCell(rmMeta.getCell(6), S_META_VAL);
  rmWs.addRow([]);

  const rmHdrRow = rmWs.addRow(rmHeaderSpec.map(h => h.label));
  rmHeaderSpec.forEach((h, idx) => styleCell(rmHdrRow.getCell(idx + 1), h.style));
  rmHdrRow.height = 28;

  const rmDataStartRow = rmHdrRow.number + 1;
  const unbarrieredThreats = (numberMaps.threatBranches || [])
    .filter(br => !br.items || br.items.length === 0)
    .map(br => ({ isUnbarriered: true, branchNo: br.branchNo, name: br.name }));
  const unbarrieredCons = (numberMaps.consBranches || [])
    .filter(br => !br.items || br.items.length === 0)
    .map(br => ({ isUnbarriered: true, branchNo: br.branchNo, name: br.name }));

  const causeDisplayItems = [...causeBarriers, ...unbarrieredThreats];
  const consDisplayItems = [...consBarriers, ...unbarrieredCons];
  const maxRows = Math.max(causeDisplayItems.length, consDisplayItems.length, 1);

  for (let i = 0; i < maxRows; i++) {
    const cbItem = causeDisplayItems[i] || null;
    const mbItem = consDisplayItems[i] || null;
    const cb = cbItem && !cbItem.isUnbarriered ? cbItem : null;
    const mb = mbItem && !mbItem.isUnbarriered ? mbItem : null;
    const cbNums = cb ? numberMap.get(String(cb._id)) : null;
    const mbNums = mb ? numberMap.get(String(mb._id)) : null;
    const recText = [cb?.recommendation, mb?.recommendation].filter(Boolean).join(' | ');
    const recC = mb?.c_rec || cb?.c_rec || '';
    const recP = mb?.p_rec || cb?.p_rec || '';
    const recR = mb?.r_rec || cb?.r_rec || '';

    const causeLabel = cb
      ? `${cbNums?.branchNo ? `[${cbNums.branchNo}] ` : ''}${cb.threat_or_consequence_name || 'Threat'}`
      : (cbItem?.isUnbarriered ? `[${cbItem.branchNo}] ${cbItem.name}` : '');
    const consLabel = mb
      ? `${mbNums?.branchNo ? `[${mbNums.branchNo}] ` : ''}${mb.threat_or_consequence_name || 'Final Effect'}`
      : (mbItem?.isUnbarriered ? `[${mbItem.branchNo}] ${mbItem.name}` : '');

    const row = rmWs.addRow([
      i + 1,
      causeLabel,
      cb ? `${cbNums?.barrierNo ? `[${cbNums.barrierNo}] ` : ''}${(cb.pb || []).join('; ')}` : '',
      cb ? (cb.pb_tag_no || []).join(', ') : '',
      cb ? (cb.barrier_owner || []).join(', ') : '',
      cb ? (cb.escalation_factor || '') : '',
      cb ? (cb.escalation_control || '') : '',
      cb ? (cb.available_new || 'Available') : '',
      cb ? (cb.type || 'Engg') : '',
      targetBowtie.eventName || '',
      cb ? (cb.c || 0) : '',
      cb ? (cb.p || 0) : '',
      cb ? (cb.r || 0) : '',
      mb ? `${mbNums?.barrierNo ? `[${mbNums.barrierNo}] ` : ''}${(mb.pb || []).join('; ')}` : '',
      mb ? (mb.pb_tag_no || []).join(', ') : '',
      mb ? (mb.barrier_owner || []).join(', ') : '',
      consLabel,
      mb ? (mb.c || 0) : '',
      mb ? (mb.p || 0) : '',
      mb ? (mb.r || 0) : '',
      recText,
      recC,
      recP,
      recR
    ]);

    const colStyles = [
      S_CENTER, S_CELL_BLUE, S_CELL_LBLUE, S_CELL_LBLUE, S_CELL_LBLUE,
      S_CELL_SLATE, S_CELL_SLATE, S_CELL_SLATE, S_CELL_SLATE,
      S_CELL_RED, S_CELL_AMBER, S_CELL_AMBER, S_CELL_AMBER,
      S_CELL_LTEAL, S_CELL_LTEAL, S_CELL_LTEAL, S_CELL_PURPLE,
      S_CELL_AMBER, S_CELL_AMBER, S_CELL_AMBER,
      S_PLAIN, S_CENTER, S_CENTER, S_CENTER
    ];
    colStyles.forEach((st, idx) => styleCell(row.getCell(idx + 1), st));
    row.height = 30;
  }

  // Merge Top Event (Red, Col 10) vertically across all rows
  if (maxRows > 1) {
    rmWs.mergeCells(rmDataStartRow, 10, rmDataStartRow + maxRows - 1, 10);
  }
  // Merge consecutive identical Cause / Threat (Blue, Col 2)
  let grpStart = 0;
  for (let i = 1; i <= causeBarriers.length; i++) {
    const prevName = (causeBarriers[i - 1]?.threat_or_consequence_name || '').trim();
    const currName = i < causeBarriers.length ? (causeBarriers[i]?.threat_or_consequence_name || '').trim() : null;
    if (currName !== prevName || currName === null) {
      if (i - 1 > grpStart && prevName) {
        rmWs.mergeCells(rmDataStartRow + grpStart, 2, rmDataStartRow + i - 1, 2);
      }
      grpStart = i;
    }
  }

  // =========================================================================
  // 4. BARRIER HEALTH CHECK
  // =========================================================================
  const hcWs = wb.addWorksheet('Barrier Health Check');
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
  hcWs.columns = hcHeaders.map(h => ({ width: h.width }));

  const hcMeta1 = hcWs.addRow(['Plant Name', plantName, 'Top Event', targetBowtie.eventName || '']);
  styleCell(hcMeta1.getCell(1), S_META_LBL);
  styleCell(hcMeta1.getCell(2), S_META_VAL);
  styleCell(hcMeta1.getCell(3), S_META_LBL);
  styleCell(hcMeta1.getCell(4), S_CELL_RED);

  const hcMeta2 = hcWs.addRow(['Date:', todayStr, '', '', '', '', 'PACA Rule:', 'BAD if any of G to J column is N, Else Good']);
  styleCell(hcMeta2.getCell(1), S_META_LBL);
  styleCell(hcMeta2.getCell(2), S_META_VAL);
  styleCell(hcMeta2.getCell(7), S_META_LBL);
  styleCell(hcMeta2.getCell(8), S_META_VAL);

  const hcTitle = hcWs.addRow(['Barrier Health Check']);
  hcWs.mergeCells(3, 1, 3, 15);
  for (let c = 1; c <= 15; c++) styleCell(hcTitle.getCell(c), S_TITLE);
  hcTitle.height = 24;

  const hcHdrRow = hcWs.addRow(hcHeaders.map(h => h.label));
  hcHeaders.forEach((_, idx) => styleCell(hcHdrRow.getCell(idx + 1), S_HDR_SLATE));
  hcHdrRow.height = 30;

  const orderedBarriers = [...causeBarriers, ...consBarriers];
  let sn = 1;
  orderedBarriers.forEach(b => {
    const elements = (b.pb && b.pb.length > 0) ? b.pb : [''];
    elements.forEach((desc, idx) => {
      const tag = (b.pb_tag_no && b.pb_tag_no[idx]) ? b.pb_tag_no[idx] : '';
      const owner = (b.barrier_owner && b.barrier_owner[idx]) ? b.barrier_owner[idx] : '';
      const saved = (b.health_checks && b.health_checks[idx]) ? b.health_checks[idx] : {};

      const checks = [
        saved.procedure_available,
        saved.accountability_defined,
        saved.competency_defined,
        saved.assurance_defined
      ];
      let cachedHealth = saved.health_status || '';
      if (checks.some(v => v === 'N')) cachedHealth = 'BAD';
      else if (checks.some(v => v === 'Y')) cachedHealth = 'Good';

      const typeLabel = b.barrier_type === 'cause' ? 'Preventive' : 'Mitigative';
      const typeStyle = b.barrier_type === 'cause' ? S_CELL_LBLUE : S_CELL_LTEAL;

      const nums = numberMap.get(String(b._id));
      const fallbackSn = sn++;
      const uniqueCode = nums?.barrierNo ? (elements.length > 1 ? `${nums.barrierNo}.${idx + 1}` : nums.barrierNo) : fallbackSn;

      const row = hcWs.addRow([
        uniqueCode,
        desc || 'Barrier',
        tag,
        owner,
        typeLabel,
        saved.frequency || '12 Months',
        saved.procedure_available || '',
        saved.accountability_defined || '',
        saved.competency_defined || '',
        saved.assurance_defined || '',
        saved.observations || '',
        '',
        saved.audit_date || '',
        saved.audit_status || 'Pending',
        saved.post_audit_action || ''
      ]);

      const rNum = row.number;
      row.getCell(12).value = {
        formula: `IF(OR(G${rNum}="N",H${rNum}="N",I${rNum}="N",J${rNum}="N"),"BAD",IF(OR(G${rNum}="Y",H${rNum}="Y",I${rNum}="Y",J${rNum}="Y"),"Good",""))`,
        result: cachedHealth
      };

      [
        S_CENTER, S_PLAIN, S_CENTER, S_PLAIN, typeStyle,
        S_CENTER, S_CENTER, S_CENTER, S_CENTER, S_CENTER,
        S_PLAIN, cachedHealth === 'BAD' ? S_CELL_RED : S_CENTER,
        S_CENTER, S_CENTER, S_PLAIN
      ].forEach((st, cIdx) => styleCell(row.getCell(cIdx + 1), st));
      row.height = 24;
    });
  });

  // =========================================================================
  // 5. RECOMMENDATIONS & ACTIONS (HAZOP-style under Bow-Tie)
  // =========================================================================
  const actWs = wb.addWorksheet('Recommendations & Actions');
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
  actWs.columns = actHeaders.map(h => ({ width: h.width }));

  const actMeta1 = actWs.addRow(['Plant Name', plantName, 'Top Event', targetBowtie.eventName || '']);
  styleCell(actMeta1.getCell(1), S_META_LBL);
  styleCell(actMeta1.getCell(2), S_META_VAL);
  styleCell(actMeta1.getCell(3), S_META_LBL);
  styleCell(actMeta1.getCell(4), S_CELL_RED);

  const actMeta2 = actWs.addRow(['Date:', todayStr, 'Risk Owner:', defaultRiskOwner]);
  styleCell(actMeta2.getCell(1), S_META_LBL);
  styleCell(actMeta2.getCell(2), S_META_VAL);
  styleCell(actMeta2.getCell(3), S_META_LBL);
  styleCell(actMeta2.getCell(4), S_META_VAL);

  const actImp = actWs.addRow(['Imp. :- Execute every action through MOC.']);
  actWs.mergeCells(3, 1, 3, 10);
  for (let c = 1; c <= 10; c++) styleCell(actImp.getCell(c), S_CELL_AMBER);
  actImp.height = 22;

  const actHdrRow = actWs.addRow(actHeaders.map(h => h.label));
  actHeaders.forEach((_, idx) => styleCell(actHdrRow.getCell(idx + 1), S_HDR_SLATE));
  actHdrRow.height = 26;

  let actSn = 1;
  const seenRecKeys = new Set();
  orderedBarriers.forEach(b => {
    const bType = b.barrier_type === 'cause' ? 'Preventive (PB)' : 'Mitigative (MB)';
    const typeStyle = b.barrier_type === 'cause' ? S_CELL_LBLUE : S_CELL_LTEAL;
    const tags = (b.pb_tag_no || []).join(', ');

    if (b.recommendation && b.recommendation.trim() !== '') {
      const normKey = `RM|${bType}|${b.recommendation.trim().toLowerCase()}`;
      if (!seenRecKeys.has(normKey)) {
        seenRecKeys.add(normKey);
        const row = actWs.addRow([
          actSn++,
          'Risk Mapping',
          bType,
          b.threat_or_consequence_name || '',
          tags,
          b.recommendation.trim(),
          b.action_by || '',
          b.target_completion ? b.target_completion.split('T')[0] : '',
          b.status || 'Open',
          b.remark || ''
        ]);
        [S_CENTER, S_PLAIN, typeStyle, S_PLAIN, S_CENTER, S_PLAIN, S_PLAIN, S_CENTER, S_CENTER, S_PLAIN]
          .forEach((st, idx) => styleCell(row.getCell(idx + 1), st));
        row.height = 24;
      }
    }

    (b.health_checks || []).forEach((hc, idx) => {
      if (hc && hc.post_audit_action && hc.post_audit_action.trim() !== '') {
        const elTag = (b.pb_tag_no && b.pb_tag_no[idx]) ? b.pb_tag_no[idx] : tags;
        const normKey = `HC|${bType}|${elTag}|${hc.post_audit_action.trim().toLowerCase()}`;
        if (!seenRecKeys.has(normKey)) {
          seenRecKeys.add(normKey);
          const row = actWs.addRow([
            actSn++,
            'Barrier Health Check',
            bType,
            b.threat_or_consequence_name || '',
            elTag,
            hc.post_audit_action.trim(),
            hc.action_by || '',
            hc.target_completion || '',
            hc.audit_status || 'Pending',
            hc.remark || ''
          ]);
          [S_CENTER, S_PLAIN, typeStyle, S_PLAIN, S_CENTER, S_PLAIN, S_PLAIN, S_CENTER, S_CENTER, S_PLAIN]
            .forEach((st, idx) => styleCell(row.getCell(idx + 1), st));
          row.height = 24;
        }
      }
    });
  });

  // Trigger browser download
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bowtie-${(targetBowtie.eventName || 'analysis').replace(/\s+/g, '_')}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
