import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  ImageRun,
  Header,
  Footer,
  PageNumber,
  AlignmentType,
  WidthType,
  BorderStyle,
  ShadingType,
  VerticalAlign,
  PageBreak
} from 'docx';
import { getDefaultReportTexts } from './hazopReportHtmlBuilder';

const TEAL_HEX = '146C6C';
const BORDER_COLOR = '334155';

const thinBorder = { style: BorderStyle.SINGLE, size: 6, color: BORDER_COLOR };
const cellBorders = {
  top: thinBorder,
  bottom: thinBorder,
  left: thinBorder,
  right: thinBorder
};
const noBorders = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
};

const cleanHex = (hex, fallback = 'FFFFFF') => {
  if (!hex) return fallback;
  const h = String(hex).replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(h) ? h : fallback;
};

const getMatrixColorHex = (score) => {
  if (score >= 15) return { bg: 'FF0000', text: 'FFFFFF' };
  if (score >= 9) return { bg: 'FFC000', text: '0F172A' };
  if (score >= 4) return { bg: '4472C4', text: 'FFFFFF' };
  return { bg: '92D050', text: '0F172A' };
};

const fetchImageInfo = async (url) => {
  if (!url) return null;
  try {
    let uint8;
    let mime = 'image/png';
    if (url.startsWith('data:')) {
      const [meta, b64] = url.split(',');
      const m = meta.match(/data:([^;]+)/);
      if (m) mime = m[1];
      const bin = atob(b64);
      uint8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) uint8[i] = bin.charCodeAt(i);
    } else {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      mime = blob.type || mime;
      const buf = await blob.arrayBuffer();
      uint8 = new Uint8Array(buf);
    }

    const type = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';

    // Measure natural dimensions
    const dims = await new Promise((resolve) => {
      const img = new Image();
      const objUrl = url.startsWith('data:') ? url : URL.createObjectURL(new Blob([uint8], { type: mime }));
      img.onload = () => {
        if (!url.startsWith('data:')) URL.revokeObjectURL(objUrl);
        resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 300 });
      };
      img.onerror = () => {
        if (!url.startsWith('data:')) URL.revokeObjectURL(objUrl);
        resolve({ width: 400, height: 300 });
      };
      img.src = objUrl;
    });

    return { bytes: uint8, type, ...dims };
  } catch (e) {
    console.warn('Image load failed for docx:', url, e);
    return null;
  }
};

const fitDims = (natW, natH, maxW, maxH) => {
  if (!natW || !natH) return { width: maxW, height: maxH };
  const ratio = Math.min(maxW / natW, maxH / natH);
  return {
    width: Math.max(10, Math.round(natW * ratio)),
    height: Math.max(10, Math.round(natH * ratio))
  };
};

const textParas = (text, opts = {}) => {
  const lines = String(text || '').split('\n');
  return lines.map((line) =>
    new Paragraph({
      alignment: opts.alignment || AlignmentType.LEFT,
      spacing: { after: opts.after ?? 90, before: opts.before ?? 0, line: 276 },
      children: [
        new TextRun({
          text: line,
          bold: !!opts.bold,
          italics: !!opts.italics,
          size: opts.size || 20, // 10pt
          color: opts.color || '0F172A',
          font: 'Calibri'
        })
      ]
    })
  );
};

const makeHeading1 = (title, isAttachment = false) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 120, after: 180 },
    children: [
      new TextRun({
        text: title,
        bold: true,
        underline: isAttachment ? {} : undefined,
        size: 28,
        color: isAttachment ? '0F172A' : TEAL_HEX,
        font: 'Calibri'
      })
    ]
  });

const makeHeading2 = (title) =>
  new Paragraph({
    spacing: { before: 200, after: 80 },
    children: [
      new TextRun({
        text: title,
        bold: true,
        size: 23,
        color: TEAL_HEX,
        font: 'Calibri'
      })
    ]
  });

const makeCaption = (text) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 160, after: 80 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 20,
        color: '0F172A',
        font: 'Calibri'
      })
    ]
  });

const makeCell = (content, opts = {}) => {
  const children = Array.isArray(content)
    ? content
    : textParas(content ?? '', {
        alignment: opts.align || AlignmentType.LEFT,
        bold: opts.bold,
        size: opts.size || 18,
        color: opts.color || '0F172A',
        after: 20
      });

  return new TableCell({
    children,
    rowSpan: opts.rowSpan,
    columnSpan: opts.colSpan,
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    verticalAlign: opts.vAlign || VerticalAlign.CENTER,
    borders: opts.borders || cellBorders,
    shading: opts.bg
      ? { type: ShadingType.CLEAR, fill: cleanHex(opts.bg), color: 'auto' }
      : undefined,
    margins: { top: 70, bottom: 70, left: 100, right: 100 }
  });
};

const makeHeaderCell = (text, opts = {}) =>
  makeCell(text, {
    bold: true,
    bg: opts.bg || TEAL_HEX,
    color: opts.color || 'FFFFFF',
    align: opts.align || AlignmentType.CENTER,
    size: opts.size || 18,
    rowSpan: opts.rowSpan,
    colSpan: opts.colSpan,
    width: opts.width
  });

const makeSimpleTable = (headers, rows, colWidths = []) =>
  new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h, i) => makeHeaderCell(h, { width: colWidths[i] }))
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            cantSplit: true,
            children: r.map((cell, i) => {
              if (cell && typeof cell === 'object' && cell.__cellOpts) {
                return makeCell(cell.text, { ...cell.__cellOpts, width: colWidths[i] });
              }
              return makeCell(cell, { width: colWidths[i] });
            })
          })
      )
    ]
  });

const buildSummaryTableDocx = (summaryStats) => {
  const { totalNodes, totalDeviations, inherent, residual, totalRecommendations } = summaryStats;
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeHeaderCell('Nodes', { rowSpan: 2, size: 16 }),
          makeHeaderCell('Deviations', { rowSpan: 2, size: 16 }),
          makeHeaderCell('Inherent Risk', { colSpan: 4, size: 16 }),
          makeHeaderCell('Residual Risk', { colSpan: 4, size: 16 }),
          makeHeaderCell('Recommendations', { rowSpan: 2, size: 16 })
        ]
      }),
      new TableRow({
        tableHeader: true,
        children: [
          makeHeaderCell('Intolerable', { bg: 'FF0000', color: 'FFFFFF', size: 15 }),
          makeHeaderCell('Undesirable', { bg: 'FFC000', color: '0F172A', size: 15 }),
          makeHeaderCell('Tolerable\nwith controls', { bg: '4472C4', color: 'FFFFFF', size: 15 }),
          makeHeaderCell('Tolerable\nas is', { bg: '92D050', color: '0F172A', size: 15 }),
          makeHeaderCell('Intolerable', { bg: 'FF0000', color: 'FFFFFF', size: 15 }),
          makeHeaderCell('Undesirable', { bg: 'FFC000', color: '0F172A', size: 15 }),
          makeHeaderCell('Tolerable\nwith controls', { bg: '4472C4', color: 'FFFFFF', size: 15 }),
          makeHeaderCell('Tolerable\nas is', { bg: '92D050', color: '0F172A', size: 15 })
        ]
      }),
      new TableRow({
        cantSplit: true,
        children: [
          totalNodes,
          totalDeviations,
          inherent.intolerable,
          inherent.undesirable,
          inherent.tolerableControls,
          inherent.tolerableAsIs,
          residual.intolerable,
          residual.undesirable,
          residual.tolerableControls,
          residual.tolerableAsIs,
          totalRecommendations
        ].map((v) => makeCell(String(v), { bold: true, align: AlignmentType.CENTER }))
      })
    ]
  });
};

const buildRecommendationsTableDocx = (recommendations) => {
  const headers = [
    'Sr. No.',
    'REC NO',
    'INHERENT RISK',
    'MITIGATED RISK',
    'RECOMMENDATION',
    'TYPE OF CHANGE',
    'RESIDUAL RISK'
  ];
  const widths = [7, 8, 11, 11, 36, 16, 11];
  if (!recommendations || recommendations.length === 0) {
    return makeSimpleTable(
      headers,
      [[{ text: 'No recommendations recorded for this study.', __cellOpts: { colSpan: 7, align: AlignmentType.CENTER } }]],
      widths
    );
  }

  const rows = recommendations.map((rec) => [
    { text: String(rec.srNo), __cellOpts: { align: AlignmentType.CENTER } },
    { text: rec.recNo, __cellOpts: { align: AlignmentType.CENTER, bold: true } },
    {
      text: rec.inherentRisk.score || '-',
      __cellOpts: { align: AlignmentType.CENTER, bold: true, bg: cleanHex(rec.inherentRisk.bg), color: cleanHex(rec.inherentRisk.text, '0F172A') }
    },
    {
      text: rec.mitigatedRisk.score || '-',
      __cellOpts: { align: AlignmentType.CENTER, bold: true, bg: cleanHex(rec.mitigatedRisk.bg), color: cleanHex(rec.mitigatedRisk.text, '0F172A') }
    },
    rec.recommendation,
    { text: rec.typeOfChange, __cellOpts: { align: AlignmentType.CENTER } },
    {
      text: rec.residualRisk.score || '-',
      __cellOpts: { align: AlignmentType.CENTER, bold: true, bg: cleanHex(rec.residualRisk.bg), color: cleanHex(rec.residualRisk.text, '0F172A') }
    }
  ]);

  return makeSimpleTable(headers, rows, widths);
};

const buildRiskMatrixTableDocx = () => {
  const likelihoods = [
    { level: 1, name: 'Highly unlikely', desc: 'Never heard of in Industry' },
    { level: 2, name: 'Unlikely', desc: 'Heard in Industry' },
    { level: 3, name: 'Possible', desc: 'Happened in Org.' },
    { level: 4, name: 'Likely', desc: 'Happened at Site' },
    { level: 5, name: 'Almost Certain', desc: 'Has happened >1/yr' }
  ];

  const matrixRows = [5, 4, 3, 2, 1].map((s, idx) => {
    const cells = [];
    if (idx === 0) {
      cells.push(makeHeaderCell('Consequence\nRating', { rowSpan: 5, bg: 'CBD5E1', color: '0F172A', size: 17 }));
    }
    cells.push(makeHeaderCell(String(s), { bg: 'CBD5E1', color: '0F172A', size: 18 }));
    [1, 2, 3, 4, 5].forEach((l) => {
      const score = s * l;
      const c = getMatrixColorHex(score);
      cells.push(makeCell(String(score), { bold: true, align: AlignmentType.CENTER, bg: c.bg, color: c.text, size: 18 }));
    });
    return new TableRow({ cantSplit: true, children: cells });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeHeaderCell('', { colSpan: 2, bg: 'F8FAFC', color: '0F172A' }),
          makeHeaderCell('Risk Assessment Matrix (Risk Ranking = Consequence × Probability)', {
            colSpan: 5,
            bg: 'FEF08A',
            color: '0F172A',
            size: 18
          })
        ]
      }),
      ...matrixRows,
      new TableRow({
        cantSplit: true,
        children: [
          makeHeaderCell('Probability\nRating', { rowSpan: 3, colSpan: 2, bg: 'CBD5E1', color: '0F172A', size: 17 }),
          ...likelihoods.map((l) => makeHeaderCell(String(l.level), { bg: 'CBD5E1', color: '0F172A', size: 18 }))
        ]
      }),
      new TableRow({
        cantSplit: true,
        children: likelihoods.map((l) => makeHeaderCell(l.name, { bg: 'CBD5E1', color: '0F172A', size: 16 }))
      }),
      new TableRow({
        cantSplit: true,
        children: likelihoods.map((l) =>
          makeCell(l.desc, { align: AlignmentType.CENTER, bg: 'E2E8F0', color: '334155', size: 15 })
        )
      })
    ]
  });
};

const buildAttendanceTablesDocx = (teamMembers, meetingDates) => {
  const dates = Array.isArray(meetingDates) && meetingDates.length > 0 ? meetingDates : ['Session 1'];
  const CHUNK_SIZE = 8;
  const blocks = [];

  for (let i = 0; i < dates.length; i += CHUNK_SIZE) {
    const chunk = dates.slice(i, i + CHUNK_SIZE);
    if (dates.length > CHUNK_SIZE) {
      blocks.push(
        new Paragraph({
          spacing: { before: 140, after: 60 },
          children: [
            new TextRun({
              text: `Session Dates (${i + 1} – ${i + chunk.length} of ${dates.length})`,
              bold: true,
              size: 20,
              color: TEAL_HEX
            })
          ]
        })
      );
    }

    const headers = ['Sr. No.', 'Name', ...chunk];
    const rows =
      teamMembers.length > 0
        ? teamMembers.map((tm) => [
            { text: String(tm.srNo), __cellOpts: { align: AlignmentType.CENTER } },
            tm.fullName,
            ...chunk.map((d) => {
              const present =
                d === 'Session 1' && (!meetingDates || meetingDates.length === 0)
                  ? true
                  : Boolean(tm.attendanceDates?.[d]);
              return {
                text: present ? 'P' : '-',
                __cellOpts: {
                  align: AlignmentType.CENTER,
                  bold: true,
                  color: present ? '065F46' : '94A3B8'
                }
              };
            })
          ])
        : [[{ text: 'No attendance records found.', __cellOpts: { colSpan: 2 + chunk.length, align: AlignmentType.CENTER } }]];

    blocks.push(makeSimpleTable(headers, rows));
  }

  return blocks;
};

export async function generateHazopReportDocx(reportData, options = {}) {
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
  const defaults = getDefaultReportTexts(reportData);
  const frontendOrigin = options.frontendOrigin || window.location.origin;
  const backendOrigin = options.backendOrigin || window.location.origin;
  const renderedPidPages = options.renderedPidPages || {};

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

  const mode = options.mode || 'full';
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

  const studyTitle = study.studyName || 'HAZOP Study Report';
  const clientName = study.clientName || study.facility || 'Client Organization';
  const siteLocation = study.siteLocation || study.facility || '';
  const plantUnit = study.plantUnit || '';
  const phaType = study.phaType || 'HAZOP';
  const docNo = cfg.documentNo || `PS/${phaType}/${new Date().getFullYear()}`;
  const revNo = cfg.revisionNo || 'Rev. 00';
  const docStatus = cfg.documentStatus || 'Draft HAZOP Report';
  const reportDate = cfg.reportDate || new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const preparedBy = cfg.preparedBy || study.studyCoordinator || 'HAZOP Scribe';
  const reviewedBy = cfg.reviewedBy || study.facilitator || 'HAZOP Chairman';
  const approvedBy = cfg.approvedBy || 'Project Head';
  const reasonForIssue = cfg.reasonForIssue || 'Issued for Client Review';
  const copyrightText = cfg.copyrightText || `Copyright © Perpetual Solutions ${new Date().getFullYear()}`;

  // Fetch Perpetual Logo, Client Logo & Cover Banner once
  const [perpetualLogo, clientLogo, coverBannerImg] = await Promise.all([
    fetchImageInfo(`${frontendOrigin}/perpetual-logo.png`),
    study.clientLogoPath ? fetchImageInfo(`${backendOrigin}${study.clientLogoPath}`) : Promise.resolve(null),
    sections.cover ? fetchImageInfo(`${frontendOrigin}/hazop-cover-banner.jpg`) : Promise.resolve(null)
  ]);

  const children = [];
  const pushPageBreak = () => children.push(new Paragraph({ children: [new PageBreak()] }));

  // ---------------- COVER PAGE ----------------
  if (sections.cover) {
    if (coverBannerImg) {
      const bannerDims = fitDims(coverBannerImg.width, coverBannerImg.height, 640, 440);
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 280 },
          children: [
            new ImageRun({
              type: coverBannerImg.type,
              data: coverBannerImg.bytes,
              transformation: bannerDims
            })
          ]
        })
      );
    } else {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                makeCell(
                  [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 200, after: 80 },
                      children: [
                        new TextRun({
                          text: `PROCESS SAFETY MANAGEMENT  •  ${phaType.toUpperCase()} REPORT`,
                          bold: true,
                          size: 20,
                          color: '67E8F9'
                        })
                      ]
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { after: 200 },
                      children: [
                        new TextRun({
                          text: `${docNo}   |   ${revNo}`,
                          bold: true,
                          size: 24,
                          color: 'FFFFFF'
                        })
                      ]
                    })
                  ],
                  { bg: '0F172A', borders: noBorders }
                )
              ]
            })
          ]
        })
      );
    }

    children.push(
      new Paragraph({ spacing: { before: 260, after: 100 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'HAZARD AND OPERABILITY STUDY', bold: true, size: 40, color: TEAL_HEX })] }),
      new Paragraph({ spacing: { after: 450 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: studyTitle, bold: true, size: 28, color: TEAL_HEX })] }),
      new Paragraph({ spacing: { after: 80 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Prepared for', bold: true, size: 22, color: '0F172A' })] }),
      new Paragraph({ spacing: { after: 80 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: clientName, bold: true, size: 32, color: TEAL_HEX })] }),
      ...(siteLocation
        ? [new Paragraph({ spacing: { after: 450 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: siteLocation, size: 20, color: '334155' })] })]
        : []),
      new Paragraph({ spacing: { before: 200, after: 160 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Submitted by', bold: true, size: 22, color: '0F172A' })] })
    );

    const coverLogoCells = [];
    if (perpetualLogo) {
      const d = fitDims(perpetualLogo.width, perpetualLogo.height, 140, 55);
      coverLogoCells.push(
        makeCell(
          [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new ImageRun({ type: perpetualLogo.type, data: perpetualLogo.bytes, transformation: d })]
            })
          ],
          { borders: noBorders, align: AlignmentType.CENTER }
        )
      );
    }
    if (clientLogo) {
      const d = fitDims(clientLogo.width, clientLogo.height, 140, 55);
      coverLogoCells.push(
        makeCell(
          [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new ImageRun({ type: clientLogo.type, data: clientLogo.bytes, transformation: d })]
            })
          ],
          { borders: noBorders, align: AlignmentType.CENTER }
        )
      );
    }
    if (coverLogoCells.length > 0) {
      children.push(
        new Table({
          width: { size: 70, type: WidthType.PERCENTAGE },
          alignment: AlignmentType.CENTER,
          rows: [new TableRow({ children: coverLogoCells })]
        })
      );
    }

    pushPageBreak();
  }

  // ---------------- DISCLAIMER ----------------
  if (sections.disclaimer) {
    children.push(makeHeading1('CONFIDENTIALITY & LEGAL DISCLAIMER'));
    const discText = (cfg.disclaimerText && cfg.disclaimerText.trim()) ? cfg.disclaimerText : defaults.disclaimerText;
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [makeCell(textParas(discText, { size: 19, after: 100 }))]
          })
        ]
      })
    );
    pushPageBreak();
  }

  // ---------------- DOCUMENT CONTROL ----------------
  if (sections.docControl) {
    children.push(makeHeading1('DOCUMENT CONTROL SHEET'));
    children.push(
      makeSimpleTable(
        ['Particular', 'Details'],
        [
          [{ text: 'Client', __cellOpts: { bold: true } }, clientName],
          [{ text: 'Site Location', __cellOpts: { bold: true } }, siteLocation],
          [{ text: 'Project / Study', __cellOpts: { bold: true } }, study.projectName || studyTitle],
          [{ text: 'Document Title', __cellOpts: { bold: true } }, `${phaType} Study Report — ${studyTitle}`],
          [{ text: 'Document No.', __cellOpts: { bold: true } }, docNo],
          [{ text: 'Revision No.', __cellOpts: { bold: true } }, revNo],
          [{ text: 'Date', __cellOpts: { bold: true } }, reportDate],
          [{ text: 'Prepared By', __cellOpts: { bold: true } }, preparedBy],
          [{ text: 'Reviewed By', __cellOpts: { bold: true } }, reviewedBy],
          [{ text: 'Approved By', __cellOpts: { bold: true } }, approvedBy],
          [{ text: 'Document Status', __cellOpts: { bold: true } }, docStatus]
        ],
        [30, 70]
      )
    );
    children.push(new Paragraph({ spacing: { after: 200 } }));
    const revRows =
      revisions.length > 0
        ? revisions.map((r) => [
            { text: r.revision || '00', __cellOpts: { align: AlignmentType.CENTER } },
            { text: r.startDate || r.endDate || '', __cellOpts: { align: AlignmentType.CENTER } },
            { text: r.changesMade || reasonForIssue, __cellOpts: { align: AlignmentType.CENTER } },
            { text: r.changedBy || preparedBy, __cellOpts: { align: AlignmentType.CENTER } },
            { text: r.reviewBy || reviewedBy, __cellOpts: { align: AlignmentType.CENTER } },
            { text: r.approvedBy || approvedBy, __cellOpts: { align: AlignmentType.CENTER } }
          ])
        : [
            [
              { text: '00', __cellOpts: { align: AlignmentType.CENTER } },
              { text: new Date().toLocaleDateString('en-GB'), __cellOpts: { align: AlignmentType.CENTER } },
              { text: reasonForIssue, __cellOpts: { align: AlignmentType.CENTER } },
              { text: preparedBy, __cellOpts: { align: AlignmentType.CENTER } },
              { text: reviewedBy, __cellOpts: { align: AlignmentType.CENTER } },
              { text: approvedBy, __cellOpts: { align: AlignmentType.CENTER } }
            ]
          ];
    children.push(
      makeSimpleTable(['REV. NO.', 'DATE', 'REASON FOR ISSUE', 'PREPARED BY', 'VERIFIED BY', 'APPROVED BY'], revRows)
    );
    pushPageBreak();
  }

  // ---------------- TOC ----------------
  if (sections.toc) {
    children.push(makeHeading1('TABLE OF CONTENTS'));
    const tocLines = [
      '1. INTRODUCTION',
      `   1.1 About ${clientName}`,
      '   1.2 About Perpetual Solutions',
      `   1.3 Background of the ${phaType} Study`,
      '   1.4 Purpose of the Report',
      '2. OBJECTIVE OF STUDY',
      '3. SCOPE OF THE STUDY',
      '4. METHODOLOGY',
      '   4.1 Guidewords and Deviations',
      '   4.2 Cause & 4.3 Consequence',
      '   4.4 Risk Ranking (Severity, Likelihood & 5×5 Risk Matrix)',
      '   4.5 Safeguards & IPL Classification',
      '   4.6 Recommendations & 4.7 Software Used',
      `5. ${phaType} TEAM & WORKSHOP DETAILS`,
      '6. PLANT / PROCESS DESCRIPTION & LIST OF NODES',
      '7. CONCLUSIONS AND RECOMMENDATIONS'
    ];
    tocLines.forEach((l) => {
      const isMajor = !l.startsWith('   ');
      children.push(...textParas(l, { bold: isMajor, size: 20, after: 40 }));
    });
    children.push(makeHeading1('LIST OF ATTACHMENTS'));
    const attNames = [
      'Attachment 01 – Study Team Members',
      'Attachment 02 – Team Attendance Record',
      'Attachment 03 – Drawing & Reference Documents',
      'Attachment 04 – Node List',
      `Attachment 05 – ${phaType} Worksheet`,
      'Attachment 06 – Recommendations',
      'Attachment 07 – Risk Matrix',
      `Attachment 08 – ${phaType} Flowchart`,
      'Attachment 09 – Attendance Sheet',
      `Attachment 10 – Node Marked P&IDs (${nodeMarkedPids.length})`,
      'Attachment 11 – MOM (Workshop Minutes)'
    ];
    attNames.forEach((a) => children.push(...textParas(a, { bold: true, size: 19, after: 35 })));
    pushPageBreak();
  }

  // ---------------- ABBREVIATIONS ----------------
  if (sections.abbreviations) {
    children.push(makeHeading1('ABBREVIATIONS'));
    children.push(
      makeSimpleTable(
        ['Abbreviations', 'Meaning'],
        [
          ['HAZOP', 'Hazard And Operability Study'],
          ['DCS', 'Distributed Control System'],
          ['ESD', 'Emergency Shutdown'],
          ['FAH / FAL', 'Flow Alarm High / Flow Alarm Low'],
          ['HSE', 'Health Safety Environment'],
          ['LAH / LAHH / LAL', 'Level Alarm High / High High / Low'],
          ['LIC', 'Level Indicating Controller'],
          ['LO / LC', 'Lock Open / Lock Close'],
          ['NRV', 'Non-Return Valve'],
          ['P&ID', 'Piping and Instrumentation Diagram'],
          ['PAH / PAHH / PAL', 'Pressure Alarm High / High High / Low'],
          ['PFD', 'Process Flow Diagram'],
          ['PHA', 'Process Hazard Analysis'],
          ['PM', 'Preventive Maintenance'],
          ['PSM', 'Process Safety Management'],
          ['PSV / TSV', 'Pressure Safety Valve / Thermal Safety Valve'],
          ['SOP / SMP', 'Standard Operating Procedure / Standard Maintenance Procedure'],
          ['TAH / TAHH / TAL', 'Temperature Alarm High / High High / Low'],
          ['CAT', 'Category (PEAR)'],
          ['P / E / A / R', 'People / Environment / Asset / Reputation'],
          ['S / L', 'Severity Ranking / Likelihood Ranking']
        ],
        [30, 70]
      )
    );
    pushPageBreak();
  }

  // ---------------- EXECUTIVE SUMMARY ----------------
  if (sections.executiveSummary) {
    children.push(makeHeading1('EXECUTIVE SUMMARY'));
    const execText = (study.executiveSummary && study.executiveSummary.trim()) ? study.executiveSummary : defaults.executiveSummary;
    children.push(...textParas(execText));
    children.push(...textParas('• IEC 61882 – Hazard and Operability Studies – Application guide'));
    children.push(...textParas('• AIChE / CCPS Guidelines for Hazard Evaluation Procedures'));
    children.push(makeCaption(`Table 1 - ${phaType} Study Summary`));
    children.push(buildSummaryTableDocx(summaryStats));
    pushPageBreak();
  }

  // ---------------- 1. INTRODUCTION ----------------
  if (sections.introduction) {
    children.push(makeHeading1('1. INTRODUCTION'));
    children.push(makeHeading2(`1.1 About ${clientName}`));
    children.push(...textParas((cfg.clientIntro && cfg.clientIntro.trim()) ? cfg.clientIntro : defaults.clientIntro));
    children.push(makeHeading2('1.2 About Perpetual Solutions'));
    children.push(...textParas((cfg.perpetualIntro && cfg.perpetualIntro.trim()) ? cfg.perpetualIntro : defaults.perpetualIntro));
    children.push(makeHeading2(`1.3 Background of the ${phaType} Study`));
    children.push(...textParas((cfg.studyBackground && cfg.studyBackground.trim()) ? cfg.studyBackground : defaults.studyBackground));
    children.push(makeHeading2('1.4 Purpose of the Report'));
    children.push(...textParas((cfg.reportPurpose && cfg.reportPurpose.trim()) ? cfg.reportPurpose : defaults.reportPurpose));
    pushPageBreak();
  }

  // ---------------- 2. OBJECTIVE & 3. SCOPE ----------------
  if (sections.objective) {
    children.push(makeHeading1('2. OBJECTIVE OF STUDY'));
    children.push(...textParas((study.objective && study.objective.trim()) ? study.objective : defaults.objective));
  }
  if (sections.scope) {
    children.push(makeHeading1('3. SCOPE OF THE STUDY'));
    children.push(...textParas((study.scope && study.scope.trim()) ? study.scope : defaults.scope));
    pushPageBreak();
  }

  // ---------------- 4. METHODOLOGY ----------------
  if (sections.methodology) {
    children.push(makeHeading1('4. METHODOLOGY'));
    children.push(
      ...textParas(
        `The Process Hazards Analysis (PHA) was conducted primarily using the "${phaType}" technique. Guidewords are systematically combined with process parameters at each study node to identify credible deviations, causes, consequences, safeguards, and recommendations.`
      )
    );
    children.push(makeHeading2('4.1 Guidewords and Deviations'));
    children.push(makeCaption('Table 2 - Parameters and Guidewords / Deviations used for HAZOP'));
    children.push(
      makeSimpleTable(
        ['Parameter', 'Guideword', 'Deviation'],
        [
          ['Flow', 'No / Less', 'No / Less Flow'],
          ['Flow', 'More', 'More Flow'],
          ['Flow', 'Reverse', 'Reverse Flow'],
          ['Flow', 'Mis-directed', 'Misdirected Flow'],
          ['Level', 'Low / High', 'Low / High Level'],
          ['Pressure', 'High / Low', 'High / Low Pressure'],
          ['Temperature', 'High / Low', 'High / Low Temperature'],
          ['Others', '-', 'Leak, Start-up/Shutdown, Maintenance, Corrosion, Operability, Composition']
        ]
      )
    );

    children.push(makeHeading2('4.4 Risk Ranking'));
    const severityLevels = [...(riskCriteria.severityLevels || [])].sort((a, b) => b.level - a.level);
    const likelihoodLevels = [...(riskCriteria.likelihoodLevels || [])].sort((a, b) => b.level - a.level);

    if (severityLevels.length > 0) {
      children.push(makeCaption('Table 3 - Determining EHS Risk Severity Level – Guidance Criteria'));
      children.push(
        makeSimpleTable(
          ['Rating', 'People Injury', 'Asset Losses', 'Environment Impact', 'Reputation'],
          severityLevels.map((sl) => {
            const c = sl.consequences || {};
            return [
              { text: String(sl.level), __cellOpts: { align: AlignmentType.CENTER, bold: true } },
              c.People || c.Safety || sl.name || '',
              c.Asset || c['Asset/Production'] || '',
              c.Environment || '',
              c.Reputation || sl.description || ''
            ];
          }),
          [10, 22, 22, 24, 22]
        )
      );
    }

    if (likelihoodLevels.length > 0) {
      children.push(makeCaption('Table 4 - Determining EHS Risk Likelihood – Guidance Criteria'));
      children.push(
        makeSimpleTable(
          ['Level', 'Likelihood', 'Description', 'Frequency'],
          likelihoodLevels.map((ll) => [
            { text: String(ll.level), __cellOpts: { align: AlignmentType.CENTER, bold: true } },
            { text: ll.name || '', __cellOpts: { bold: true } },
            ll.description || '',
            { text: ll.frequency || '', __cellOpts: { align: AlignmentType.CENTER } }
          ]),
          [10, 20, 48, 22]
        )
      );
    }

    children.push(makeCaption('Table 5 – Acceptance Criteria'));
    children.push(
      makeSimpleTable(
        ['Risk Category', 'Risk Ranking', 'Risk Definitions', 'Recommendations Criteria'],
        [
          [
            { text: 'Risk level 1', __cellOpts: { bold: true, bg: 'FF0000', color: 'FFFFFF' } },
            { text: '16 to 25', __cellOpts: { align: AlignmentType.CENTER } },
            'Intolerable',
            { text: 'Develop recommendations to bring risk immediately to level 3 or 4', __cellOpts: { bg: 'FF0000', color: 'FFFFFF' } }
          ],
          [
            { text: 'Risk level 2', __cellOpts: { bold: true, bg: 'FFC000', color: '0F172A' } },
            { text: '9 to 12', __cellOpts: { align: AlignmentType.CENTER } },
            'Undesirable (Needs Action)',
            { text: 'Develop recommendations to bring risk to level 3 or 4', __cellOpts: { bg: 'FFC000', color: '0F172A' } }
          ],
          [
            { text: 'Risk level 3', __cellOpts: { bold: true, bg: '4472C4', color: 'FFFFFF' } },
            { text: '4 to 8', __cellOpts: { align: AlignmentType.CENTER } },
            'Tolerable with controls',
            { text: 'Team may suggest recommendations to bring risk to level 4', __cellOpts: { bg: '4472C4', color: 'FFFFFF' } }
          ],
          [
            { text: 'Risk level 4', __cellOpts: { bold: true, bg: '92D050', color: '0F172A' } },
            { text: '1 to 3', __cellOpts: { align: AlignmentType.CENTER } },
            'Tolerable As is',
            { text: 'Opportunity for improvement', __cellOpts: { bg: '92D050', color: '0F172A' } }
          ]
        ]
      )
    );
    children.push(makeCaption('Figure 2 – 5×5 Risk Matrix'));
    children.push(buildRiskMatrixTableDocx());

    children.push(makeHeading2('4.5 Safeguards & IPL Criteria'));
    children.push(makeCaption('Table 6 - Classification of Typical Safeguards'));
    children.push(
      makeSimpleTable(
        ['Safeguard Type', 'Examples', 'IPL Credit'],
        [
          ['Passive', 'PSV, rupture disc, dump tank', 'Yes'],
          ['Active – instrumented', 'HH pressure or temperature interlock', 'Yes'],
          ['Active – operator response', 'Alarm with a defined, timely response', 'Yes, if independent'],
          ['Detection only', 'Indication, alarms without defined response', 'No'],
          ['Administrative', 'SOPs, training, PPE', 'No']
        ]
      )
    );
    children.push(makeHeading2('4.7 Software Used'));
    children.push(...textParas(`${cfg.softwareUsed || 'PS-MagnaShield'} was used to conduct and document the PHA study for ${clientName}.`));
    pushPageBreak();
  }

  // ---------------- 5. TEAM & WORKSHOP ----------------
  if (sections.teamAndWorkshop) {
    children.push(makeHeading1(`5. ${phaType} TEAM & WORKSHOP DETAILS`));
    children.push(makeHeading2('5.1 Study Team'));
    children.push(makeCaption(`Table 7 - ${phaType} Team Members`));
    children.push(
      makeSimpleTable(
        ['SN', 'Name', 'Role / Department', 'Company'],
        teamMembers.length > 0
          ? teamMembers.map((tm) => [
              { text: String(tm.srNo), __cellOpts: { align: AlignmentType.CENTER } },
              tm.fullName,
              [tm.role, tm.discipline].filter(Boolean).join(' — '),
              tm.company || clientName
            ])
          : [[{ text: 'No team members recorded.', __cellOpts: { colSpan: 4, align: AlignmentType.CENTER } }]],
        [8, 30, 32, 30]
      )
    );

    const workshopDatesDisplay = meetingDates.length > 0 ? meetingDates.join(', ') : reportDate;
    children.push(makeHeading2('5.2 Workshop Details'));
    children.push(makeCaption('Table 8 – Workshop Details'));
    children.push(
      makeSimpleTable(
        ['Particular', 'Details'],
        [
          [{ text: 'Client', __cellOpts: { bold: true } }, clientName],
          [{ text: 'Plant Location', __cellOpts: { bold: true } }, siteLocation],
          [{ text: 'Study Type', __cellOpts: { bold: true } }, `${phaType} Study`],
          [{ text: 'Workshop Date(s)', __cellOpts: { bold: true } }, workshopDatesDisplay],
          [{ text: 'Venue', __cellOpts: { bold: true } }, cfg.workshopVenue || plantUnit || siteLocation],
          [{ text: 'Study Leader', __cellOpts: { bold: true } }, reviewedBy],
          [{ text: 'Documentation Software', __cellOpts: { bold: true } }, cfg.softwareUsed || 'PS-MagnaShield'],
          [{ text: 'Systems Covered', __cellOpts: { bold: true } }, cfg.systemsCovered || studyTitle],
          [{ text: 'Total P&IDs / Documents', __cellOpts: { bold: true } }, String(documents.pids.length || documents.all.length || nodeMarkedPids.length)]
        ],
        [32, 68]
      )
    );
    pushPageBreak();
  }

  // ---------------- 6. PLANT DESCRIPTION & NODES ----------------
  if (sections.plantDescription) {
    children.push(makeHeading1('6. PLANT / PROCESS DESCRIPTION'));
    children.push(...textParas((cfg.processDescription && cfg.processDescription.trim()) ? cfg.processDescription : defaults.processDescription));
    children.push(makeHeading2('6.2 LIST OF NODES & P&IDs'));
    children.push(makeCaption('Table 9 – Node List'));
    children.push(
      makeSimpleTable(
        ['Node No', 'Node Description', 'Node Intent / Boundary', 'P&ID / Equipment'],
        nodes.length > 0
          ? nodes.map((n) => [
              { text: String(n.nodeNumber), __cellOpts: { align: AlignmentType.CENTER, bold: true } },
              { text: n.description || '', __cellOpts: { bold: true } },
              n.intention || n.boundary || '',
              n.pidRefs || n.boundary || ''
            ])
          : [[{ text: 'No nodes defined yet.', __cellOpts: { colSpan: 4, align: AlignmentType.CENTER } }]],
        [10, 22, 46, 22]
      )
    );
    pushPageBreak();
  }

  // ---------------- 7. CONCLUSIONS & RECOMMENDATIONS ----------------
  if (sections.conclusions) {
    children.push(makeHeading1('7. CONCLUSIONS AND RECOMMENDATIONS'));
    children.push(...textParas((cfg.conclusionsText && cfg.conclusionsText.trim()) ? cfg.conclusionsText : defaults.conclusionsText));
    children.push(makeCaption(`Table 10 - ${phaType} Study Summary`));
    children.push(buildSummaryTableDocx(summaryStats));
    children.push(makeCaption('Table 11 - List of Recommendations'));
    children.push(buildRecommendationsTableDocx(recommendations));
    pushPageBreak();
  }

  // ---------------- REFERENCES ----------------
  if (sections.references) {
    children.push(makeHeading1('REFERENCES'));
    const refText = (cfg.referencesText && cfg.referencesText.trim()) ? cfg.referencesText : defaults.referencesText;
    refText.split('\n').map((s) => s.trim()).filter(Boolean).forEach((r) => {
      children.push(...textParas(`• ${r}`));
    });
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 800 },
        children: [new TextRun({ text: '..........END OF THE MAIN REPORT..........', bold: true, color: TEAL_HEX, size: 22 })]
      })
    );
    if (mode === 'full') pushPageBreak();
  }

  // ---------------- ATTACHMENTS 01 - 11 ----------------
  if (sections.att01) {
    children.push(makeHeading1('Attachment 01 – Study Team Members', true));
    children.push(
      makeSimpleTable(
        ['Sr. No.', 'Name', 'Department / Role', 'Company'],
        teamMembers.length > 0
          ? teamMembers.map((tm) => [
              { text: String(tm.srNo), __cellOpts: { align: AlignmentType.CENTER } },
              tm.fullName,
              [tm.role, tm.discipline].filter(Boolean).join(' — '),
              tm.company || clientName
            ])
          : [[{ text: 'No team members recorded.', __cellOpts: { colSpan: 4, align: AlignmentType.CENTER } }]],
        [10, 30, 32, 28]
      )
    );
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att02) {
    children.push(makeHeading1('Attachment 02 – Team Attendance Record', true));
    children.push(...textParas(`(P) Present   (-) Unavailable   |   Total Sessions: ${meetingDates.length || 1}`, { bold: true, size: 19 }));
    children.push(...buildAttendanceTablesDocx(teamMembers, meetingDates));
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att03) {
    children.push(makeHeading1('Attachment 03 – Drawing & Reference Documents', true));
    const groups = [
      { title: 'A. Process Flow Diagrams (PFD)', list: documents.pfds },
      { title: 'B. Piping and Instrumentation Diagrams (P&ID)', list: documents.pids },
      { title: 'C. Reference Documents & Reports', list: documents.reports }
    ];
    groups.forEach((g) => {
      if (g.list.length > 0 || (g.title.startsWith('C.') && documents.all.length === 0)) {
        children.push(makeHeading2(g.title));
        children.push(
          makeSimpleTable(
            ['Sr. No.', 'Document ID', 'Document Name', 'Rev. No'],
            g.list.length > 0
              ? g.list.map((d, i) => [
                  { text: String(i + 1), __cellOpts: { align: AlignmentType.CENTER } },
                  d.drawingId || d.documentType || '',
                  d.description || d.originalFileName || '',
                  { text: d.revision || '', __cellOpts: { align: AlignmentType.CENTER } }
                ])
              : [[{ text: 'No documents recorded.', __cellOpts: { colSpan: 4, align: AlignmentType.CENTER } }]],
            [10, 26, 52, 12]
          )
        );
      }
    });
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att04) {
    children.push(makeHeading1('Attachment 04 – Node List', true));
    children.push(
      makeSimpleTable(
        ['Node No', 'Node Description', 'Node Intent', 'P&ID'],
        nodes.length > 0
          ? nodes.map((n) => [
              { text: String(n.nodeNumber), __cellOpts: { align: AlignmentType.CENTER, bold: true } },
              { text: n.description || '', __cellOpts: { bold: true } },
              n.intention || n.boundary || '',
              n.pidRefs || ''
            ])
          : [[{ text: 'No nodes recorded.', __cellOpts: { colSpan: 4, align: AlignmentType.CENTER } }]],
        [10, 22, 46, 22]
      )
    );
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att05) {
    children.push(makeHeading1(`Attachment 05 – ${phaType} Worksheet`, true));
    children.push(
      makeSimpleTable(
        ['Node', 'Deviation', 'Cause', 'Consequence', 'IR', 'Safeguards', 'MR', 'Recommendation', 'RR'],
        worksheetRows.length > 0
          ? worksheetRows.map((r) => [
              { text: String(r.nodeNumber), __cellOpts: { align: AlignmentType.CENTER, bold: true } },
              r.deviation,
              r.cause,
              r.consequencesUltimate || r.consequencesImmediate,
              { text: r.inherentRR.score || '-', __cellOpts: { align: AlignmentType.CENTER, bold: true, bg: cleanHex(r.inherentRR.bg), color: cleanHex(r.inherentRR.text, '0F172A') } },
              r.presentProtection,
              { text: r.mitigatedRR.score || '-', __cellOpts: { align: AlignmentType.CENTER, bold: true, bg: cleanHex(r.mitigatedRR.bg), color: cleanHex(r.mitigatedRR.text, '0F172A') } },
              `${r.recommendationNo ? `${r.recommendationNo}: ` : ''}${r.additionalProtection}`,
              { text: r.residualRR.score || '-', __cellOpts: { align: AlignmentType.CENTER, bold: true, bg: cleanHex(r.residualRR.bg), color: cleanHex(r.residualRR.text, '0F172A') } }
            ])
          : [[{ text: 'No worksheet scenarios recorded.', __cellOpts: { colSpan: 9, align: AlignmentType.CENTER } }]],
        [6, 11, 13, 16, 6, 16, 6, 20, 6]
      )
    );
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att06) {
    children.push(makeHeading1('Attachment 06 – Recommendations', true));
    children.push(buildRecommendationsTableDocx(recommendations));
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att07) {
    children.push(makeHeading1('Attachment 07 – Risk Matrix', true));
    children.push(buildRiskMatrixTableDocx());
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att08) {
    children.push(makeHeading1(`Attachment 08 – ${phaType} Flowchart`, true));
    const steps = [
      '1. Start → Explain overall design',
      '2. Select a part / study node & examine design intent',
      '3. Identify relevant elements & sub-divisions',
      '4. Select an element / parameter & apply guideword to obtain deviation',
      '5. Is deviation credible? → Yes: Investigate causes, consequences, safeguards & document',
      '6. Verify all guidewords, elements, and study nodes examined → Stop'
    ];
    steps.forEach((s) => children.push(...textParas(s, { bold: true, size: 20, after: 80 })));
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att09) {
    children.push(makeHeading1('Attachment 09 – Attendance Sheet', true));
    const workshopDatesDisplay = meetingDates.length > 0 ? meetingDates.join(', ') : reportDate;
    children.push(...textParas(`Workshop Date(s): ${workshopDatesDisplay} | Total Participants: ${teamMembers.length}`, { bold: true }));
    children.push(
      makeSimpleTable(
        ['Sr. No.', 'Name', 'Discipline / Role', 'Company', 'Status'],
        teamMembers.length > 0
          ? teamMembers.map((tm) => [
              { text: String(tm.srNo), __cellOpts: { align: AlignmentType.CENTER } },
              tm.fullName,
              [tm.role, tm.discipline].filter(Boolean).join(' — '),
              tm.company || clientName,
              { text: 'Present', __cellOpts: { align: AlignmentType.CENTER } }
            ])
          : [[{ text: 'No attendance data available.', __cellOpts: { colSpan: 5, align: AlignmentType.CENTER } }]]
      )
    );
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att10) {
    if (mode !== 'att10') {
      children.push(makeHeading1('Attachment 10 – Node Marked P&IDs', true));
    }
    if (nodeMarkedPids.length === 0) {
      children.push(...textParas('No Node Marked P&IDs uploaded in Nodes Registry yet.'));
    } else {
      for (let idx = 0; idx < nodeMarkedPids.length; idx++) {
        const pid = nodeMarkedPids[idx];
        const fileUrl = `${backendOrigin}${pid.attachmentPath}`;
        const isImg =
          (pid.mimeType || '').startsWith('image/') ||
          /\.(png|jpe?g|gif|webp|svg)$/i.test(pid.originalFileName || '');

        if (mode !== 'att10') {
          children.push(
            ...textParas(
              `${idx + 1}. ${pid.title || pid.originalFileName} (${pid.nodeNumber ? `Node ${pid.nodeNumber}` : ''}${pid.pidNumber ? ` | P&ID: ${pid.pidNumber}` : ''})`,
              { bold: true, size: 19 }
            )
          );
        }

        if (isImg) {
          const imgInfo = await fetchImageInfo(fileUrl);
          if (imgInfo) {
            const d = fitDims(imgInfo.width, imgInfo.height, 620, 820);
            children.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new ImageRun({ type: imgInfo.type, data: imgInfo.bytes, transformation: d })]
              })
            );
          }
        } else {
          const pdfPages = renderedPidPages[String(pid._id)] || [];
          if (pdfPages.length > 0) {
            for (const pgUrl of pdfPages) {
              const imgInfo = await fetchImageInfo(pgUrl);
              if (imgInfo) {
                const d = fitDims(imgInfo.width, imgInfo.height, 620, 820);
                children.push(
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new ImageRun({ type: imgInfo.type, data: imgInfo.bytes, transformation: d })]
                  })
                );
                if (mode === 'att10') pushPageBreak();
              }
            }
          } else {
            children.push(...textParas(`PDF Drawing: ${pid.originalFileName}`));
          }
        }
      }
    }
    if (mode === 'full') pushPageBreak();
  }

  if (sections.att11) {
    children.push(makeHeading1('Attachment 11 – MOM (HAZOP Workshop)', true));
    const momEntries = study.momData
      ? Object.entries(study.momData).filter(([, v]) => v && String(v).trim() !== '')
      : [];
    if (momEntries.length > 0) {
      children.push(
        makeSimpleTable(
          ['Topic / Section', 'Minutes / Notes'],
          momEntries.map(([k, v]) => [{ text: k, __cellOpts: { bold: true } }, String(v)]),
          [28, 72]
        )
      );
    } else {
      children.push(...textParas('No MOM notes recorded for this study yet.'));
    }
  }

  // ---------------- RUNNING HEADER & FOOTER ----------------
  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeCell(
            perpetualLogo
              ? [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    children: [
                      new ImageRun({
                        type: perpetualLogo.type,
                        data: perpetualLogo.bytes,
                        transformation: fitDims(perpetualLogo.width, perpetualLogo.height, 105, 36)
                      })
                    ]
                  })
                ]
              : 'Perpetual Solutions',
            { width: 22, align: AlignmentType.LEFT }
          ),
          makeCell(studyTitle.toUpperCase(), { width: 56, align: AlignmentType.CENTER, bold: true, size: 18 }),
          makeCell(
            clientLogo
              ? [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new ImageRun({
                        type: clientLogo.type,
                        data: clientLogo.bytes,
                        transformation: fitDims(clientLogo.width, clientLogo.height, 105, 36)
                      })
                    ]
                  })
                ]
              : clientName,
            { width: 22, align: AlignmentType.RIGHT, bold: true, size: 17 }
          )
        ]
      })
    ]
  });

  const runningHeader = new Header({ children: [headerTable] });
  const runningFooter = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.LEFT,
        children: [
          new TextRun({ text: `${copyrightText}          ${docNo} | ${revNo}          Page `, size: 16, color: '475569' }),
          new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '475569' }),
          new TextRun({ text: ' | ', size: 16, color: '475569' }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '475569' })
        ]
      })
    ]
  });

  const isStandaloneAtt10 = mode === 'att10';
  const hasCover = Boolean(sections.cover && !mode.startsWith('att'));

  const doc = new Document({
    sections: [
      {
        properties: {
          titlePage: hasCover,
          page: {
            margin: isStandaloneAtt10
              ? { top: 280, bottom: 280, left: 280, right: 280 }
              : { top: 1400, bottom: 1000, left: 900, right: 900 }
          }
        },
        headers: isStandaloneAtt10 ? undefined : { default: runningHeader, first: hasCover ? new Header({ children: [] }) : runningHeader },
        footers: isStandaloneAtt10 ? undefined : { default: runningFooter, first: hasCover ? new Footer({ children: [] }) : runningFooter },
        children
      }
    ]
  });

  return Packer.toBlob(doc);
}
