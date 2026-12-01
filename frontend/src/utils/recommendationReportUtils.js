/**
 * recommendationReportUtils.js
 * Shared risk-ranking color resolution and standardized Recommendations-Only PDF export
 * used by RecommendationRegistry and PHAWorksheet.
 */

export const escapeHtml = (str) => {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

export const hexToRgb = (hex) => {
  if (!hex || typeof hex !== 'string') return null;
  let c = hex.trim();
  if (c.startsWith('#')) c = c.slice(1);
  if (c.length === 3) {
    c = c.split('').map((char) => char + char).join('');
  }
  if (c.length === 6) {
    const num = parseInt(c, 16);
    if (!isNaN(num)) {
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }
  }
  return null;
};

export const isDarkRgb = (rgb) => {
  if (!Array.isArray(rgb) || rgb.length < 3) return false;
  return (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 < 140;
};

/**
 * Resolves the hex background color for a risk cell from study riskCriteria,
 * matching the Recommendation Registry / PHA Worksheet display.
 */
export const resolveRiskColorHex = (sVal, lVal, scoreVal, riskCriteria) => {
  const s = parseInt(sVal, 10);
  const l = parseInt(lVal, 10);
  const val = parseInt(scoreVal, 10);

  if (riskCriteria) {
    // 1. Exact (S, L) cell lookup (matches UI display)
    if (!isNaN(s) && !isNaN(l) && s > 0 && l > 0) {
      const cell = riskCriteria.matrixCells?.find(
        (c) => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l)
      );
      if (cell) {
        const cat = riskCriteria.riskCategories?.find((c) => c.name === cell.category);
        if (cat?.color) return cat.color;
      }
    }

    // 2. Fallback lookup by score if S or L is missing
    if (!isNaN(val) && val > 0) {
      const cell = riskCriteria.matrixCells?.find((c) => Number(c.score) === val);
      if (cell) {
        const cat = riskCriteria.riskCategories?.find((c) => c.name === cell.category);
        if (cat?.color) return cat.color;
      }
    }
  }

  // 3. Fallback standard matrix colors if criteria not yet loaded
  const effectiveScore = !isNaN(val) && val > 0 ? val : (!isNaN(s) && !isNaN(l) && s > 0 && l > 0 ? s * l : NaN);
  if (!isNaN(effectiveScore) && effectiveScore > 0) {
    if (effectiveScore >= 20) return '#ef4444';
    if (effectiveScore >= 12) return '#f97316';
    if (effectiveScore >= 6) return '#facc15';
    return '#4ade80';
  }

  return 'transparent';
};

export const resolveRiskColorRgb = (sVal, lVal, scoreVal, riskCriteria) => {
  const hex = resolveRiskColorHex(sVal, lVal, scoreVal, riskCriteria);
  if (!hex || hex === 'transparent') return null;
  return hexToRgb(hex);
};

export const computeRiskScore = (sVal, lVal, riskCriteria) => {
  const s = parseInt(sVal, 10);
  const l = parseInt(lVal, 10);
  if (isNaN(s) || isNaN(l) || !s || !l) return '';
  if (riskCriteria?.matrixCells) {
    const cell = riskCriteria.matrixCells.find(
      (c) => String(c.severityLevel) === String(s) && String(c.likelihoodLevel) === String(l)
    );
    if (cell && cell.score) return String(cell.score);
  }
  return String(s * l);
};

/**
 * Generates and downloads a standardized Landscape A4 PDF containing ONLY Recommendations
 * with study metadata, risk ranking legend, colored IR/MR/RR cells, and page numbering.
 */
export const exportRecommendationsOnlyPDF = ({
  study,
  uniqueRecommendations = [],
  recNumberMap = {},
  riskCriteria = null,
  columns = []
}) => {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    alert('PDF library is still loading. Please check your internet connection or refresh the page.');
    return;
  }

  if (!study) {
    alert('Study not found.');
    return;
  }

  const doc = new window.jspdf.jsPDF('landscape', 'pt', 'a4');
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const marginX = 24;
  const usableWidth = pageWidth - marginX * 2;

  const primaryDark = [15, 23, 42];
  const primaryTeal = [13, 148, 136];
  const subHeaderBg = [30, 41, 59];
  const rowLight = [248, 250, 252];

  const studyName = study.studyName || 'PHA Study';
  const projectName = study.projectName || '-';
  const facilityName = study.facilityName || study.facility || study.siteLocation || '-';
  const plantUnit = study.plantUnit || '-';
  const phaType = study.phaType || 'HAZOP';
  const docNo = study.projectNumber ? `${phaType}-${study.projectNumber}` : (study.documentNo || '-');
  const generatedDate = new Date().toLocaleDateString();

  // Header Banner
  doc.setFillColor(primaryDark[0], primaryDark[1], primaryDark[2]);
  doc.rect(0, 0, pageWidth, 56, 'F');
  doc.setFillColor(primaryTeal[0], primaryTeal[1], primaryTeal[2]);
  doc.rect(0, 56, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text('RECOMMENDATIONS REGISTER REPORT', marginX, 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`${studyName} (${phaType})`, marginX, 44);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(`DOC NO: ${docNo}`, pageWidth - marginX, 25, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(`Generated: ${generatedDate}  |  Total Recommendations: ${uniqueRecommendations.length}`, pageWidth - marginX, 42, { align: 'right' });

  // Study Metadata Block
  doc.autoTable({
    startY: 70,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    tableWidth: usableWidth,
    body: [
      [
        { content: 'STUDY NAME', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: primaryDark, cellWidth: 85 } },
        { content: studyName, styles: { cellWidth: 185 } },
        { content: 'PROJECT', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: primaryDark, cellWidth: 65 } },
        { content: projectName, styles: { cellWidth: 150 } },
        { content: 'FACILITY / UNIT', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: primaryDark, cellWidth: 95 } },
        { content: plantUnit !== '-' ? `${facilityName} (${plantUnit})` : facilityName }
      ]
    ],
    styles: {
      fontSize: 8,
      cellPadding: 5,
      lineColor: [203, 213, 225],
      lineWidth: 0.5,
      textColor: [30, 41, 59]
    }
  });

  let cursorY = doc.lastAutoTable.finalY + 8;

  // Risk Ranking Color Legend Strip
  const categories = (riskCriteria?.riskCategories && riskCriteria.riskCategories.length > 0)
    ? riskCriteria.riskCategories
    : [
        { name: 'Low', color: '#4ade80' },
        { name: 'Medium', color: '#facc15' },
        { name: 'High', color: '#f97316' },
        { name: 'Extreme', color: '#ef4444' }
      ];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('RISK RANKING LEGEND:', marginX, cursorY + 10);

  let legendX = marginX + 108;
  categories.forEach((cat) => {
    const rgb = hexToRgb(cat.color) || [200, 200, 200];
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.setDrawColor(148, 163, 184);
    doc.rect(legendX, cursorY + 2, 12, 10, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const label = String(cat.name || '');
    doc.text(label, legendX + 16, cursorY + 10);
    legendX += 24 + doc.getTextWidth(label) + 10;
  });

  cursorY += 20;

  if (uniqueRecommendations.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text('No recommendations found in this study.', marginX, cursorY + 25);
  } else {
    const customCols = Array.isArray(columns) ? columns : [];
    const useCompactContext = customCols.length > 0;

    // Build table headers
    const topRow = [
      { content: 'REC #', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'NODE', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } }
    ];

    if (useCompactContext) {
      topRow.push({ content: 'SCENARIO CONTEXT (DEVIATION / CAUSE / CONSEQUENCE)', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } });
    } else {
      topRow.push(
        { content: 'DEVIATION', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'CAUSE', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'CONSEQUENCE', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } }
      );
    }

    topRow.push(
      { content: 'RECOMMENDATION STATEMENT', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'INHERENT RISK', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
      { content: 'MITIGATED RISK', colSpan: 3, styles: { halign: 'center', valign: 'middle' } },
      { content: 'RESIDUAL RISK', colSpan: 3, styles: { halign: 'center', valign: 'middle' } }
    );

    if (useCompactContext) {
      customCols.forEach((col) => {
        topRow.push({ content: (col.label || '').toUpperCase(), rowSpan: 2, styles: { halign: 'center', valign: 'middle' } });
      });
    } else {
      topRow.push({ content: 'STATUS', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } });
    }

    const subRow = [
      { content: 'S', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'L', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'IR', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'S', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'L', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'MR', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'S', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'L', styles: { halign: 'center', fillColor: subHeaderBg } },
      { content: 'RR', styles: { halign: 'center', fillColor: subHeaderBg } }
    ];

    // Track column indices for IR, MR, RR
    const contextColCount = useCompactContext ? 1 : 3;
    const riskStartIdx = 2 + contextColCount + 1; // Rec#(0), Node(1), Context(1 or 3), Statement(1)
    const irColIdx = riskStartIdx + 2;
    const mrColIdx = riskStartIdx + 5;
    const rrColIdx = riskStartIdx + 8;

    const body = uniqueRecommendations.map((sc) => {
      const recNo = sc.displayRecNo || recNumberMap[sc._id] || sc.recommendationNo || '';
      const nodeDesc = sc.nodeNames?.join(', ') || sc.nodeId?.description || 'General Node';
      const devText = sc.deviationId?.deviationAuto || sc.deviationId?.deviation || '';
      const causeText = sc.causeId?.description || '';
      const consText = [sc.consequencesImmediate, sc.consequencesUltimate].filter(Boolean).join(' — ');
      const typeTag = sc.additionalProtectionType ? ` [${sc.additionalProtectionType}]` : '';
      const recStatement = `${sc.additionalProtection || ''}${typeTag}`;

      const iS = sc.inherentRiskS || '';
      const iL = sc.inherentRiskL || '';
      const iRR = sc.inherentRiskRR || computeRiskScore(iS, iL, riskCriteria);

      const mS = sc.mitigatedRiskS || '';
      const mL = sc.mitigatedRiskL || '';
      const mRR = sc.mitigatedRiskRR || computeRiskScore(mS, mL, riskCriteria);

      const rS = sc.residualRiskS || '';
      const rL = sc.residualRiskL || '';
      const rRR = sc.residualRiskRR || ((rS && rL) ? computeRiskScore(rS, rL, riskCriteria) : '');

      const row = [recNo, nodeDesc];

      if (useCompactContext) {
        const ctxParts = [];
        if (devText) ctxParts.push(`Dev: ${devText}`);
        if (causeText) ctxParts.push(`Cause: ${causeText}`);
        if (consText) ctxParts.push(`Cons: ${consText}`);
        row.push(ctxParts.join('\n'));
      } else {
        row.push(devText, causeText, consText);
      }

      row.push(recStatement, iS, iL, iRR, mS, mL, mRR, rS, rL, rRR);

      if (useCompactContext) {
        customCols.forEach((col) => {
          const val = (sc.recommendationData && sc.recommendationData[col.id]) || '';
          row.push(val === 'true' ? 'Yes' : val === 'false' ? 'No' : String(val));
        });
      } else {
        row.push(sc.status || 'Proposed');
      }

      return row;
    });

    // Build columnStyles so widths sum cleanly inside usableWidth (~793.89 pt)
    const columnStyles = {};
    if (!useCompactContext) {
      columnStyles[0] = { cellWidth: 32, halign: 'center', fontStyle: 'bold', textColor: [3, 105, 161] };
      columnStyles[1] = { cellWidth: 80 };
      columnStyles[2] = { cellWidth: 70 };
      columnStyles[3] = { cellWidth: 85 };
      columnStyles[4] = { cellWidth: 112 };
      columnStyles[5] = { cellWidth: 202 };
      columnStyles[6] = { cellWidth: 16, halign: 'center' };
      columnStyles[7] = { cellWidth: 16, halign: 'center' };
      columnStyles[8] = { cellWidth: 22, halign: 'center' };
      columnStyles[9] = { cellWidth: 16, halign: 'center' };
      columnStyles[10] = { cellWidth: 16, halign: 'center' };
      columnStyles[11] = { cellWidth: 22, halign: 'center' };
      columnStyles[12] = { cellWidth: 16, halign: 'center' };
      columnStyles[13] = { cellWidth: 16, halign: 'center' };
      columnStyles[14] = { cellWidth: 22, halign: 'center' };
      columnStyles[15] = { cellWidth: 52, halign: 'center' };
    } else {
      const fixedRiskWidth = 162; // 3 * (16+16+22)
      const baseFixed = 30 + 68 + 140 + 165 + fixedRiskWidth; // 565
      const customTotalAvail = Math.max(120, usableWidth - baseFixed);
      const perCustomWidth = Math.max(42, Math.floor(customTotalAvail / customCols.length));

      columnStyles[0] = { cellWidth: 30, halign: 'center', fontStyle: 'bold', textColor: [3, 105, 161] };
      columnStyles[1] = { cellWidth: 68 };
      columnStyles[2] = { cellWidth: 140 };
      columnStyles[3] = { cellWidth: 165 };
      for (let k = 0; k < 9; k++) {
        const isRR = (k % 3 === 2);
        columnStyles[4 + k] = { cellWidth: isRR ? 22 : 16, halign: 'center' };
      }
      customCols.forEach((_, idx) => {
        columnStyles[13 + idx] = { cellWidth: perCustomWidth };
      });
    }

    doc.autoTable({
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 34 },
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'auto',
      head: [topRow, subRow],
      body,
      headStyles: {
        fillColor: primaryDark,
        textColor: 255,
        fontStyle: 'bold',
        fontSize: 7.5,
        halign: 'center',
        valign: 'middle',
        lineColor: [71, 85, 105],
        lineWidth: 0.5
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 4,
        overflow: 'linebreak',
        textColor: [30, 41, 59],
        lineColor: [203, 213, 225],
        lineWidth: 0.5,
        valign: 'top'
      },
      alternateRowStyles: { fillColor: rowLight },
      columnStyles,
      didParseCell: (cellData) => {
        if (cellData.section !== 'body') return;
        const colIdx = cellData.column.index;
        if (colIdx !== irColIdx && colIdx !== mrColIdx && colIdx !== rrColIdx) return;

        const rawRow = cellData.row.raw || [];
        const sVal = rawRow[colIdx - 2];
        const lVal = rawRow[colIdx - 1];
        const rrVal = cellData.cell.raw;

        const rgb = resolveRiskColorRgb(sVal, lVal, rrVal, riskCriteria);
        if (rgb) {
          cellData.cell.styles.fillColor = rgb;
          cellData.cell.styles.textColor = isDarkRgb(rgb) ? 255 : 0;
          cellData.cell.styles.fontStyle = 'bold';
          cellData.cell.styles.halign = 'center';
          cellData.cell.styles.valign = 'middle';
        }
      }
    });
  }

  // Page footer with Study Name & Page X of Y
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 26, pageWidth - marginX, pageHeight - 26);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${studyName} — Recommendations Register`, marginX, pageHeight - 13);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 13, { align: 'right' });
  }

  const safeStudyName = (studyName || 'Study').replace(/[/\\?%*:|"<>]/g, '_').trim();
  doc.save(`Recommendations_Register_${safeStudyName}.pdf`);
};
