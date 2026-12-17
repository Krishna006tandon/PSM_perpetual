import * as XLSX from 'xlsx';

const cleanCellText = (raw) => {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .trim();
};

const normHeader = (s) =>
  cleanCellText(s)
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

export const stripHierarchicalPrefix = (text) => {
  const cleaned = cleanCellText(text);
  if (!cleaned) return '';
  return cleaned.replace(/^\d+(?:\.\d+)+\s*[:.-]?\s*/, '').trim();
};

export const parseRecommendationCell = (text) => {
  const cleaned = cleanCellText(text);
  if (!cleaned) return { recommendationNo: '', text: '' };

  const bracketMatch = cleaned.match(/^\[(R\d+(?:\.\d+)?)\]\s*(.*)$/is);
  if (bracketMatch) {
    return {
      recommendationNo: bracketMatch[1].toUpperCase(),
      text: bracketMatch[2].trim()
    };
  }

  const colonMatch = cleaned.match(/^(R\d+(?:\.\d+)?)\s*[:.-]\s*(.+)$/is);
  if (colonMatch) {
    return {
      recommendationNo: colonMatch[1].toUpperCase(),
      text: colonMatch[2].trim()
    };
  }

  return { recommendationNo: '', text: cleaned };
};

const parseBooleanFlag = (val) => {
  const upper = normHeader(val);
  if (!upper) return false;
  return (
    upper.includes('✓') ||
    upper.includes('✔') ||
    upper === 'YES' ||
    upper === 'TRUE' ||
    upper === '1' ||
    upper === 'Y' ||
    upper === 'LOPA' ||
    upper === 'BOWTIE'
  );
};

const parseTypeFlag = (val) => {
  const upper = normHeader(val);
  if (upper === 'P' || upper === 'PREVENTIVE') return 'P';
  if (upper === 'M' || upper === 'MITIGATIVE') return 'M';
  return '';
};

const extractNodeBannerName = (text) => {
  const cleaned = cleanCellText(text);
  if (!cleaned) return '';
  if (!/node\s*:/i.test(cleaned) && !cleaned.includes('📁')) return '';
  let name = cleaned
    .replace(/^📁\s*/g, '')
    .replace(/^NODE\s*:\s*/i, '')
    .trim();
  // Strip redundant "Node 1:" prefix added by exportToExcel so Node 1 doesn't display as "Node 1: Node 1: ..."
  name = name.replace(/^Node\s+\d+\s*:\s*/i, '').trim();
  return name || cleaned;
};

const mapHeaderColumn = (parentRaw, subRaw = '') => {
  const p = normHeader(parentRaw);
  const s = normHeader(subRaw);
  const combined = s && s !== p ? `${p} ${s}` : p;

  if (!p && !s) return null;

  if (p === 'SR.' || p === 'SR' || p === 'SR NO' || p === 'SR. NO.') return 'sr';
  if (p === 'NODE' || p === 'NODE NAME') return 'nodeName';

  if (p === 'DEVIATION (PARAM)' || p === 'PARAMETER' || p === 'PARAM') return 'parameter';
  if (p === 'DEVIATION (MATERIAL)' || p === 'PROCESS FLOW / MATERIAL' || p === 'MATERIAL') return 'processFlowMaterial';
  if (p === 'DEVIATION (EQUIPMENT)' || p === 'EQUIPMENT' || p === 'LOCATION FROM') return 'locationFrom';
  if (p === 'DEVIATION (INSTRUMENT)' || p === 'INSTRUMENT' || p === 'LOCATION TO') return 'locationTo';
  if (p === 'DEVIATION (GUIDEWORDS)' || p === 'GUIDEWORDS' || p === 'GUIDEWORD') return 'guidewords';
  if (p === 'DEVIATION') return 'deviation';

  if (p === 'CAUSE') return 'cause';

  if (
    combined === 'CONSEQUENCES IMMEDIATE' ||
    p === 'CONSEQUENCE (IMMEDIATE)' ||
    p === 'CONSEQUENCES (IMMEDIATE)' ||
    p === 'IMMEDIATE CONSEQUENCE' ||
    p === 'IMMEDIATE'
  ) {
    return 'consequencesImmediate';
  }
  if (
    combined === 'CONSEQUENCES ULTIMATE' ||
    p === 'CONSEQUENCE (ULTIMATE)' ||
    p === 'CONSEQUENCES (ULTIMATE)' ||
    p === 'ULTIMATE CONSEQUENCE' ||
    p === 'ULTIMATE'
  ) {
    return 'consequencesUltimate';
  }
  if (p === 'CONSEQUENCES' || p === 'CONSEQUENCE') return 'consequencesImmediate';

  if (p === 'CAT' || p === 'CATEGORY' || p === 'CONSEQUENCE CATEGORY') return 'consequenceCategory';

  if (combined === 'INHERENT RISK S' || p === 'INHERENT RISK S') return 'inherentRiskS';
  if (combined === 'INHERENT RISK L' || p === 'INHERENT RISK L') return 'inherentRiskL';
  if (combined === 'INHERENT RISK RR' || p === 'INHERENT RISK RR') return 'inherentRiskRR';

  if (combined === 'MITIGATED RISK S' || p === 'MITIGATED RISK S') return 'mitigatedRiskS';
  if (combined === 'MITIGATED RISK L' || p === 'MITIGATED RISK L') return 'mitigatedRiskL';
  if (combined === 'MITIGATED RISK RR' || p === 'MITIGATED RISK RR') return 'mitigatedRiskRR';

  if (combined === 'RESIDUAL RISK S' || p === 'RESIDUAL RISK S') return 'residualRiskS';
  if (combined === 'RESIDUAL RISK L' || p === 'RESIDUAL RISK L') return 'residualRiskL';
  if (combined === 'RESIDUAL RISK RR' || p === 'RESIDUAL RISK RR') return 'residualRiskRR';

  if (
    p.includes('EXISTING PROTECTION') ||
    p.includes('PRESENT / PLANNED PROTECTION') ||
    p.includes('PRESENT/PLANNED PROTECTION') ||
    p === 'SAFEGUARDS'
  ) {
    return 'presentProtection';
  }

  if (p === 'REC TYPE (P/M)' || p === 'ADDITIONAL PROTECTION TYPE' || p === 'RECOMMENDATION TYPE') {
    return 'additionalProtectionType';
  }
  if (p === 'TYPE (P/M)' || p === 'SAFEGUARD TYPE' || p === 'SAFEGUARD TYPE (P/M)') {
    return 'safeguardType';
  }

  if (
    p.includes('ADDITIONAL PROTECTION') ||
    p.includes('RECOMMENDATIONS') ||
    p === 'RECOMMENDATION'
  ) {
    return 'additionalProtection';
  }

  if (p === 'REMARKS' || p === 'REMARK') return 'remarks';
  if (p === 'STATUS') return 'status';
  if (p === 'LOPA' || p === 'LOPA REQUIRED') return 'isLopa';
  if (p === 'BOWTIE') return 'isBowtie';

  return null;
};

const isHeaderRow = (cells) => {
  const norms = cells.map((c) => normHeader(c.text));
  const hasDev = norms.some((t) => t === 'DEVIATION' || t === 'DEVIATION (PARAM)');
  const hasCauseOrCons = norms.some(
    (t) =>
      t === 'CAUSE' ||
      t === 'CONSEQUENCES' ||
      t === 'CONSEQUENCE (IMMEDIATE)' ||
      t === 'CONSEQUENCES (IMMEDIATE)'
  );
  return hasDev && hasCauseOrCons;
};

const isSubHeaderRow = (cells) => {
  const norms = cells.map((c) => normHeader(c.text)).filter(Boolean);
  if (norms.length === 0) return false;
  const subTokens = new Set(['IMMEDIATE', 'ULTIMATE', 'S', 'L', 'RR']);
  const hits = norms.filter((t) => subTokens.has(t)).length;
  return hits >= 3;
};

const buildColumnMapFromHeaders = (grid, headerIdx) => {
  const topRow = grid[headerIdx] || [];
  const nextRow = grid[headerIdx + 1];
  const hasSubHeader = Array.isArray(nextRow) && isSubHeaderRow(nextRow);
  const colCount = Math.max(topRow.length, hasSubHeader ? nextRow.length : 0);

  const colMap = [];
  for (let c = 0; c < colCount; c++) {
    const parentText = topRow[c]?.text || '';
    const subText = hasSubHeader ? (nextRow[c]?.text || '') : '';
    colMap[c] = mapHeaderColumn(parentText, subText);
  }

  return {
    colMap,
    dataStartIdx: headerIdx + (hasSubHeader ? 2 : 1)
  };
};

const expandHtmlTableToGrid = (tableEl) => {
  const trs = Array.from(tableEl.querySelectorAll('tr'));
  const grid = [];

  for (let r = 0; r < trs.length; r++) {
    if (!grid[r]) grid[r] = [];
    let colIdx = 0;
    const cells = Array.from(trs[r].children).filter(
      (el) => el.tagName === 'TD' || el.tagName === 'TH'
    );

    for (const cell of cells) {
      while (grid[r][colIdx] !== undefined) {
        colIdx++;
      }

      const rawRowspan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);
      const rowspan = Math.min(rawRowspan, trs.length - r);
      const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);

      // Preserve line breaks inside HTML cells before reading text
      const clone = cell.cloneNode(true);
      clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      const text = cleanCellText(clone.textContent || '');
      const originKey = `${r}:${colIdx}`;

      for (let dr = 0; dr < rowspan; dr++) {
        if (!grid[r + dr]) grid[r + dr] = [];
        for (let dc = 0; dc < colspan; dc++) {
          grid[r + dr][colIdx + dc] = {
            text,
            originKey,
            rowspan,
            colspan
          };
        }
      }

      colIdx += colspan;
    }
  }

  return grid;
};

const expandXlsxSheetToGrid = (sheet) => {
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  const grid = matrix.map((row, r) =>
    (row || []).map((val, c) => ({
      text: cleanCellText(val),
      originKey: `${r}:${c}`,
      rowspan: 1,
      colspan: 1
    }))
  );

  const merges = sheet['!merges'] || [];
  for (const merge of merges) {
    const startR = merge.s.r;
    const startC = merge.s.c;
    const endR = merge.e.r;
    const endC = merge.e.c;
    const topCell = grid[startR]?.[startC] || { text: '' };
    const originKey = `${startR}:${startC}`;
    const rowspan = endR - startR + 1;
    const colspan = endC - startC + 1;

    for (let r = startR; r <= endR; r++) {
      if (!grid[r]) grid[r] = [];
      for (let c = startC; c <= endC; c++) {
        grid[r][c] = {
          text: topCell.text || '',
          originKey,
          rowspan,
          colspan
        };
      }
    }
  }

  return grid;
};

const extractRowsFromGrid = (grid, colMap, dataStartIdx, defaultNodeName = '') => {
  const nodesMap = new Map(); // nodeName -> scenarios[]
  const nodeOrder = [];

  let currentNodeName = defaultNodeName || 'Imported Node 1';
  const ensureNodeBucket = (name) => {
    const key = name || 'Imported Node 1';
    if (!nodesMap.has(key)) {
      nodesMap.set(key, []);
      nodeOrder.push(key);
    }
    return nodesMap.get(key);
  };

  let seq = 0;
  const consOriginToGroup = new Map();
  const safeOriginToGroup = new Map();
  const recOriginToGroup = new Map();
  const makeGroupId = (prefix) => {
    seq += 1;
    return `${prefix}_${Date.now().toString(36)}_${seq}`;
  };

  let lastDevState = null;
  let lastCauseState = null;
  let lastConsState = null;

  for (let r = dataStartIdx; r < grid.length; r++) {
    const rowCells = grid[r] || [];
    if (rowCells.length === 0) continue;

    // Detect banner row spanning multiple columns (e.g. "📁 NODE: Node 1: Unloading of Methanol")
    const nonEmptyCells = rowCells.filter((c) => c && c.text);
    if (nonEmptyCells.length > 0) {
      const firstOrigin = nonEmptyCells[0].originKey;
      const allSameOrigin = nonEmptyCells.every((c) => c.originKey === firstOrigin);
      const bannerName = allSameOrigin ? extractNodeBannerName(nonEmptyCells[0].text) : '';
      if (bannerName) {
        currentNodeName = bannerName;
        ensureNodeBucket(currentNodeName);
        lastDevState = null;
        lastCauseState = null;
        lastConsState = null;
        continue;
      }
    }

    const rowObj = {};
    const originObj = {};
    const spanObj = {};

    for (let c = 0; c < colMap.length; c++) {
      const key = colMap[c];
      if (!key) continue;
      const cell = rowCells[c];
      if (!cell) continue;
      if (rowObj[key] === undefined || (!rowObj[key] && cell.text)) {
        rowObj[key] = cell.text;
        originObj[key] = cell.originKey;
        spanObj[key] = cell.rowspan || 1;
      }
    }

    if (cleanCellText(rowObj.nodeName)) {
      const explicitNode = extractNodeBannerName(rowObj.nodeName) || cleanCellText(rowObj.nodeName);
      if (explicitNode !== currentNodeName) {
        currentNodeName = explicitNode;
        lastDevState = null;
        lastCauseState = null;
        lastConsState = null;
      }
    }

    const srVal = cleanCellText(rowObj.sr);
    let deviation = cleanCellText(rowObj.deviation);
    let parameter = cleanCellText(rowObj.parameter);
    let processFlowMaterial = cleanCellText(rowObj.processFlowMaterial);
    let locationFrom = cleanCellText(rowObj.locationFrom);
    let locationTo = cleanCellText(rowObj.locationTo);
    let guidewords = cleanCellText(rowObj.guidewords);

    let cause = stripHierarchicalPrefix(rowObj.cause);
    let consequencesImmediate = stripHierarchicalPrefix(rowObj.consequencesImmediate);
    let consequencesUltimate = cleanCellText(rowObj.consequencesUltimate);
    let consequenceCategory = cleanCellText(rowObj.consequenceCategory);

    let inherentRiskS = cleanCellText(rowObj.inherentRiskS);
    let inherentRiskL = cleanCellText(rowObj.inherentRiskL);
    let inherentRiskRR = cleanCellText(rowObj.inherentRiskRR);

    const presentProtection = stripHierarchicalPrefix(rowObj.presentProtection);
    const safeguardType = parseTypeFlag(rowObj.safeguardType);

    let mitigatedRiskS = cleanCellText(rowObj.mitigatedRiskS);
    let mitigatedRiskL = cleanCellText(rowObj.mitigatedRiskL);
    let mitigatedRiskRR = cleanCellText(rowObj.mitigatedRiskRR);

    const recParsed = parseRecommendationCell(rowObj.additionalProtection);
    const additionalProtection = recParsed.text;
    const recommendationNo = recParsed.recommendationNo;
    const additionalProtectionType = parseTypeFlag(rowObj.additionalProtectionType);

    let residualRiskS = cleanCellText(rowObj.residualRiskS);
    let residualRiskL = cleanCellText(rowObj.residualRiskL);
    let residualRiskRR = cleanCellText(rowObj.residualRiskRR);

    const remarks = cleanCellText(rowObj.remarks);
    const status = cleanCellText(rowObj.status);
    const isLopa = parseBooleanFlag(rowObj.isLopa);
    const isBowtie = parseBooleanFlag(rowObj.isBowtie);

    const hasAnyData = Boolean(
      deviation ||
        parameter ||
        processFlowMaterial ||
        cause ||
        consequencesImmediate ||
        consequencesUltimate ||
        presentProtection ||
        additionalProtection ||
        remarks
    );
    if (!hasAnyData) continue;

    // Carry forward blank cells in unmerged CSV sub-rows
    let devOriginKey = originObj.deviation || `${r}:dev`;
    const hasExplicitDev = Boolean(srVal || deviation || parameter || processFlowMaterial);
    if (!hasExplicitDev && lastDevState) {
      deviation = lastDevState.deviation;
      parameter = lastDevState.parameter;
      processFlowMaterial = lastDevState.processFlowMaterial;
      locationFrom = lastDevState.locationFrom;
      locationTo = lastDevState.locationTo;
      guidewords = lastDevState.guidewords;
      devOriginKey = lastDevState.devOriginKey;
    } else {
      lastDevState = {
        deviation,
        parameter,
        processFlowMaterial,
        locationFrom,
        locationTo,
        guidewords,
        devOriginKey
      };
      lastCauseState = null;
      lastConsState = null;
    }

    let causeOriginKey = originObj.cause || `${r}:cause`;
    const sameDevAsLast = lastCauseState && lastCauseState.devOriginKey === devOriginKey;
    if (!cause && sameDevAsLast && (consequencesImmediate || consequencesUltimate || presentProtection || additionalProtection)) {
      cause = lastCauseState.cause;
      causeOriginKey = lastCauseState.causeOriginKey;
    } else if (cause || hasExplicitDev) {
      lastCauseState = { devOriginKey, cause, causeOriginKey };
      lastConsState = null;
    }

    // Group IDs preserved from HTML rowspan / XLSX merge origin or CSV blank-cell carry-forward
    let consequenceGroupId = '';
    const sameCauseAsLast = lastConsState && lastConsState.devOriginKey === devOriginKey && lastConsState.causeOriginKey === causeOriginKey;
    const isUnmergedSubRow =
      !consequencesImmediate &&
      !consequencesUltimate &&
      sameCauseAsLast &&
      (spanObj.consequencesImmediate || 1) === 1 &&
      Boolean(presentProtection || additionalProtection);

    if (isUnmergedSubRow) {
      consequencesImmediate = lastConsState.consequencesImmediate;
      consequencesUltimate = lastConsState.consequencesUltimate;
      consequenceCategory = consequenceCategory || lastConsState.consequenceCategory;
      inherentRiskS = inherentRiskS || lastConsState.inherentRiskS;
      inherentRiskL = inherentRiskL || lastConsState.inherentRiskL;
      inherentRiskRR = inherentRiskRR || lastConsState.inherentRiskRR;
      mitigatedRiskS = mitigatedRiskS || lastConsState.mitigatedRiskS;
      mitigatedRiskL = mitigatedRiskL || lastConsState.mitigatedRiskL;
      mitigatedRiskRR = mitigatedRiskRR || lastConsState.mitigatedRiskRR;
      residualRiskS = residualRiskS || lastConsState.residualRiskS;
      residualRiskL = residualRiskL || lastConsState.residualRiskL;
      residualRiskRR = residualRiskRR || lastConsState.residualRiskRR;
      consequenceGroupId = lastConsState.consequenceGroupId;
    } else {
      const consKeySource =
        originObj.consequencesImmediate ||
        originObj.consequencesUltimate ||
        originObj.inherentRiskS ||
        `${r}:cons`;
      consequenceGroupId = consOriginToGroup.get(consKeySource);
      if (!consequenceGroupId) {
        consequenceGroupId = makeGroupId('grp');
        consOriginToGroup.set(consKeySource, consequenceGroupId);
      }
      lastConsState = {
        devOriginKey,
        causeOriginKey,
        consequencesImmediate,
        consequencesUltimate,
        consequenceCategory,
        inherentRiskS,
        inherentRiskL,
        inherentRiskRR,
        mitigatedRiskS,
        mitigatedRiskL,
        mitigatedRiskRR,
        residualRiskS,
        residualRiskL,
        residualRiskRR,
        consequenceGroupId
      };
    }

    let safeguardGroupId = '';
    if (originObj.presentProtection && (spanObj.presentProtection || 1) > 1) {
      safeguardGroupId = safeOriginToGroup.get(originObj.presentProtection);
      if (!safeguardGroupId) {
        safeguardGroupId = makeGroupId('sgrp');
        safeOriginToGroup.set(originObj.presentProtection, safeguardGroupId);
      }
    }

    let recommendationGroupId = '';
    if (originObj.additionalProtection && (spanObj.additionalProtection || 1) > 1) {
      recommendationGroupId = recOriginToGroup.get(originObj.additionalProtection);
      if (!recommendationGroupId) {
        recommendationGroupId = makeGroupId('rec');
        recOriginToGroup.set(originObj.additionalProtection, recommendationGroupId);
      }
    }

    const bucket = ensureNodeBucket(currentNodeName);
    bucket.push({
      nodeName: currentNodeName,
      deviationOriginKey: devOriginKey,
      causeOriginKey,
      deviation,
      guidewords,
      parameter,
      processFlowMaterial,
      locationFrom,
      locationTo,
      cause,
      consequencesImmediate,
      consequencesUltimate,
      consequenceCategory,
      inherentRiskS,
      inherentRiskL,
      inherentRiskRR,
      presentProtection,
      safeguardType,
      mitigatedRiskS,
      mitigatedRiskL,
      mitigatedRiskRR,
      additionalProtection,
      recommendationNo,
      additionalProtectionType,
      residualRiskS,
      residualRiskL,
      residualRiskRR,
      remarks,
      status,
      isLopa,
      isBowtie,
      consequenceGroupId,
      ...(safeguardGroupId ? { safeguardGroupId } : {}),
      ...(recommendationGroupId ? { recommendationGroupId } : {})
    });
  }

  return nodeOrder.map((name) => ({
    nodeName: name,
    scenarios: nodesMap.get(name) || []
  }));
};

const extractMetadataFromText = (text) => {
  const meta = {
    studyName: '',
    projectName: '',
    facility: '',
    plantUnit: '',
    sheetName: ''
  };

  const wsMatch = text.match(/<x:Name>([^<]+)<\/x:Name>/i);
  if (wsMatch) meta.sheetName = cleanCellText(wsMatch[1]);

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const h2 = doc.querySelector('h2');
    if (h2) {
      const h2Text = cleanCellText(h2.textContent);
      const m = h2Text.match(/HAZOP\s+WORKSHEET\s*-\s*(.+)$/i);
      if (m) meta.studyName = m[1].trim();
    }
    const p = doc.querySelector('p');
    if (p) {
      const pText = cleanCellText(p.textContent);
      pText.split('|').forEach((part) => {
        const [rawK, ...rest] = part.split(':');
        if (!rawK || rest.length === 0) return;
        const k = rawK.trim().toLowerCase();
        const v = rest.join(':').trim();
        if (k === 'project') meta.projectName = v;
        else if (k === 'facility') meta.facility = v;
        else if (k === 'plant/unit' || k === 'plant' || k === 'unit') meta.plantUnit = v;
      });
    }
  }

  return meta;
};

const decodeUtf8Bytes = (bytes) => {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('utf8');
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
};

/**
 * Parse a HAZOP Excel/CSV/HTML-XLS file buffer into structured nodes and scenario rows.
 * Supports:
 * - HTML `.xls` files exported by this app (2-row grouped headers, rowspan/colspan merges, NODE banners)
 * - `.xlsx` / BIFF `.xls` / `.csv` files (with or without merged cells and 2-row headers)
 */
export const parsePhaImportFile = (arrayBuffer, fileName = '') => {
  const bytes = new Uint8Array(arrayBuffer);
  const headText = decodeUtf8Bytes(bytes.slice(0, Math.min(bytes.length, 4096)));
  const isHtmlTable = /<table\b/i.test(headText) || (/<html\b/i.test(headText) && /<tr\b/i.test(headText));

  const fallbackStudyName = fileName ? fileName.replace(/\.[^/.]+$/, '') : 'Imported Study';

  if (isHtmlTable && typeof DOMParser !== 'undefined') {
    const fullText = decodeUtf8Bytes(bytes);
    const meta = extractMetadataFromText(fullText);
    const doc = new DOMParser().parseFromString(fullText, 'text/html');
    const tables = Array.from(doc.querySelectorAll('table'));
    if (tables.length === 0) {
      throw new Error('No table found in the uploaded file.');
    }

    // Pick the table with the most rows
    tables.sort((a, b) => b.querySelectorAll('tr').length - a.querySelectorAll('tr').length);
    const mainTable = tables[0];
    const grid = expandHtmlTableToGrid(mainTable);

    let headerIdx = grid.findIndex((row) => isHeaderRow(row));
    if (headerIdx === -1) headerIdx = 0;

    const { colMap, dataStartIdx } = buildColumnMapFromHeaders(grid, headerIdx);
    const genericSheet =
      !meta.sheetName ||
      /^(hazop all nodes|hazop worksheet|sheet1)$/i.test(meta.sheetName.trim());
    const defaultNodeName = genericSheet ? 'Imported Node 1' : meta.sheetName.trim();

    const nodeGroups = extractRowsFromGrid(grid, colMap, dataStartIdx, defaultNodeName);
    const allRows = nodeGroups.flatMap((g) => g.scenarios);

    return {
      studyMeta: {
        studyName: meta.studyName || fallbackStudyName,
        projectName: meta.projectName || '',
        facility: meta.facility || 'Imported',
        plantUnit: meta.plantUnit || 'Imported'
      },
      nodeGroups,
      rows: allRows
    };
  }

  // Fallback for XLSX / BIFF XLS / CSV via SheetJS
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  const allNodeGroups = [];
  let detectedMeta = null;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const grid = expandXlsxSheetToGrid(sheet);
    if (grid.length === 0) continue;

    // Scan rows above header for study metadata
    const headerIdx = grid.findIndex((row) => isHeaderRow(row));
    if (headerIdx === -1) continue;

    if (!detectedMeta) {
      const sheetMeta = { studyName: '', projectName: '', facility: '', plantUnit: '' };
      for (let r = 0; r < headerIdx; r++) {
        const line = grid[r].map((c) => c.text).filter(Boolean).join(' ');
        const titleM = line.match(/HAZOP\s+WORKSHEET\s*-\s*(.+)$/i);
        if (titleM) sheetMeta.studyName = titleM[1].trim();
        if (/project\s*:/i.test(line)) {
          for (const part of line.split('|')) {
            const [rawK, ...rest] = part.split(':');
            if (!rawK || rest.length === 0) continue;
            const k = rawK.trim().toLowerCase();
            const v = rest.join(':').trim();
            if (k === 'project') sheetMeta.projectName = v;
            else if (k === 'facility') sheetMeta.facility = v;
            else if (k === 'plant/unit' || k === 'plant' || k === 'unit') sheetMeta.plantUnit = v;
          }
        }
      }
      detectedMeta = sheetMeta;
    }

    const { colMap, dataStartIdx } = buildColumnMapFromHeaders(grid, headerIdx);
    const genericSheet = /^(hazop all nodes|hazop worksheet|sheet1)$/i.test(sheetName.trim());
    const defaultNodeName = genericSheet ? 'Imported Node 1' : sheetName.trim();
    const groups = extractRowsFromGrid(grid, colMap, dataStartIdx, defaultNodeName);
    groups.forEach((g) => {
      if (g.scenarios.length > 0 || groups.length === 1) {
        allNodeGroups.push(g);
      }
    });
  }

  return {
    studyMeta: {
      studyName: detectedMeta?.studyName || fallbackStudyName,
      projectName: detectedMeta?.projectName || '',
      facility: detectedMeta?.facility || 'Imported',
      plantUnit: detectedMeta?.plantUnit || 'Imported'
    },
    nodeGroups: allNodeGroups,
    rows: allNodeGroups.flatMap((g) => g.scenarios)
  };
};
