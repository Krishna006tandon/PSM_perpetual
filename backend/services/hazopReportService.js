const path = require('path');
const fs = require('fs');
const { PDFDocument } = require('pdf-lib');
const Study = require('../models/Study');
const StudyRevision = require('../models/StudyRevision');
const TeamMember = require('../models/TeamMember');
const StudyDocument = require('../models/StudyDocument');
const Node = require('../models/Node');
const Deviation = require('../models/Deviation');
const Cause = require('../models/Cause');
const Scenario = require('../models/Scenario');
const RiskCriteria = require('../models/RiskCriteria');
const { sortNodes } = require('../utils/nodeSortHelper');

const getMapVal = (mapOrObj, key) => {
  if (!mapOrObj) return '';
  if (typeof mapOrObj.get === 'function') return mapOrObj.get(key) || '';
  return mapOrObj[key] || '';
};

const mapToPlainObj = (mapOrObj) => {
  if (!mapOrObj) return {};
  if (mapOrObj instanceof Map) return Object.fromEntries(mapOrObj.entries());
  if (typeof mapOrObj.toObject === 'function') return mapOrObj.toObject();
  return { ...mapOrObj };
};

const classifyRiskScore = (rawVal, riskCriteria) => {
  const num = parseFloat(String(rawVal || '').replace(/[^\d.]/g, ''));
  if (isNaN(num) || num <= 0) {
    return { score: rawVal || '', bucket: 'unrated', label: '', bg: '#ffffff', text: '#0f172a' };
  }

  // Check custom riskCriteria matrixCells / riskCategories if available
  if (riskCriteria && Array.isArray(riskCriteria.matrixCells) && riskCriteria.matrixCells.length > 0) {
    const matchedCell = riskCriteria.matrixCells.find(c => Number(c.score) === Number(num));
    if (matchedCell && matchedCell.category) {
      const catLower = matchedCell.category.toLowerCase();
      const catDef = (riskCriteria.riskCategories || []).find(
        rc => rc.name && rc.name.toLowerCase() === catLower
      );
      let bucket = 'tolerableControls';
      let defaultBg = '#3b82f6';
      let text = '#ffffff';
      if (catLower.includes('intolerable') || catLower.includes('high') || catLower.includes('unacceptable') || catLower.includes('level 1')) {
        bucket = 'intolerable';
        defaultBg = '#ef4444';
      } else if (catLower.includes('undesirable') || catLower.includes('medium') || catLower.includes('level 2')) {
        bucket = 'undesirable';
        defaultBg = '#fbbf24';
        text = '#0f172a';
      } else if (catLower.includes('as is') || catLower.includes('low') || catLower.includes('level 4') || catLower.includes('acceptable')) {
        bucket = 'tolerableAsIs';
        defaultBg = '#70ad47';
        text = '#0f172a';
      }
      return {
        score: String(num),
        bucket,
        label: matchedCell.category,
        bg: (catDef && catDef.color && catDef.color !== '#ffffff') ? catDef.color : defaultBg,
        text
      };
    }
  }

  // Standard 5x5 HAZOP Matrix fallback (1-3, 4-8, 9-12, 16-25)
  if (num >= 15) {
    return { score: String(num), bucket: 'intolerable', label: 'Intolerable', bg: '#ff0000', text: '#ffffff' };
  }
  if (num >= 9) {
    return { score: String(num), bucket: 'undesirable', label: 'Undesirable', bg: '#ffc000', text: '#0f172a' };
  }
  if (num >= 4) {
    return { score: String(num), bucket: 'tolerableControls', label: 'Tolerable with controls', bg: '#3b82f6', text: '#ffffff' };
  }
  return { score: String(num), bucket: 'tolerableAsIs', label: 'Tolerable as is', bg: '#70ad47', text: '#0f172a' };
};

const getDefaultRiskCriteria = () => ({
  severityLevels: [
    {
      level: 5,
      name: 'Catastrophic',
      consequences: {
        People: 'Multiple Fatality',
        Asset: 'Business interruption more than 1 month or Loss of > Rs.500 Lakh',
        Environment: 'Release causing impacts that justify interrupting operations for an extended period or significant agency action.',
        Reputation: 'External reputation (irreversibly) damaged'
      }
    },
    {
      level: 4,
      name: 'Major',
      consequences: {
        People: 'Single Fatality or multiple Lost Work Day Case (LWC)',
        Asset: 'Business interruption less than 1 month or Loss of Rs.100-500 Lakh',
        Environment: 'Release causing measurable impact(s) on ecological receptors and/or the public. Regulatory investigation.',
        Reputation: 'External reputation severely damaged, considerable efforts & expenses required to recover'
      }
    },
    {
      level: 3,
      name: 'Moderate',
      consequences: {
        People: 'Lost Workday Case (LWC)',
        Asset: 'Business interruption less than one week or Loss of Rs.50-100 Lakh',
        Environment: 'Reportable release to the environment. Regulatory orders, violations, and/or fines.',
        Reputation: 'External reputation damaged, some effort & expense required to recover'
      }
    },
    {
      level: 2,
      name: 'Minor',
      consequences: {
        People: 'Medical Treatment Case (MTC)',
        Asset: 'Business interruption less than one shift or Loss of Rs.10-50 Lakh',
        Environment: 'Non-reportable release to the environment without orders, violations, or fines.',
        Reputation: 'External reputation minimally affected, little effort or expense required to recover'
      }
    },
    {
      level: 1,
      name: 'Negligible',
      consequences: {
        People: 'Minor / First aid injury',
        Asset: 'No business interruption or Loss of < Rs.10 Lakh',
        Environment: 'Localized release contained within the building. No regulatory exceedance.',
        Reputation: 'External reputation not affected, no effort or expense required to recover'
      }
    }
  ],
  likelihoodLevels: [
    { level: 5, name: 'Almost Certain', description: 'Has happened at the site', frequency: '>1/yr.' },
    { level: 4, name: 'Likely', description: 'Happened at the Site', frequency: '>10⁻²/yr.' },
    { level: 3, name: 'Possible', description: 'Happened in the Org.', frequency: '10⁻²–10⁻³/yr.' },
    { level: 2, name: 'Unlikely', description: 'Heard in Industry', frequency: '10⁻³–10⁻⁴/yr.' },
    { level: 1, name: 'Highly unlikely', description: 'Never heard of in the Industry', frequency: '< 10⁻⁴/yr.' }
  ]
});

async function buildHazopReportData(studyId) {
  const [
    study,
    revisions,
    teamMembers,
    documents,
    rawNodes,
    deviations,
    causes,
    rawScenarios,
    riskCriteria
  ] = await Promise.all([
    Study.findById(studyId).lean(),
    StudyRevision.find({ studyId }).sort({ createdAt: 1 }).lean(),
    TeamMember.find({ studyId }).sort({ createdAt: 1 }).lean(),
    StudyDocument.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    Node.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    Deviation.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    Cause.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    Scenario.find({ studyId })
      .populate('nodeId')
      .populate('deviationId')
      .populate('causeId')
      .sort({ order: 1, createdAt: 1 })
      .lean(),
    RiskCriteria.findOne({ studyId }).lean()
  ]);

  if (!study) return null;

  const nodes = sortNodes(rawNodes);
  const nodeOrderMap = new Map(nodes.map((n, idx) => [String(n._id), idx]));
  const nodeNumberMap = new Map(nodes.map((n, idx) => [String(n._id), n.nodeNumber || String(idx + 1)]));

  // Sort scenarios by Node order, then scenario order
  const scenarios = [...rawScenarios].sort((a, b) => {
    const aNodeId = String(a.nodeId?._id || a.nodeId || '');
    const bNodeId = String(b.nodeId?._id || b.nodeId || '');
    const nodeDiff = (nodeOrderMap.get(aNodeId) ?? 9999) - (nodeOrderMap.get(bNodeId) ?? 9999);
    if (nodeDiff !== 0) return nodeDiff;
    return (a.order || 0) - (b.order || 0);
  });

  // Summary Stats Calculation
  const inherentCounts = { intolerable: 0, undesirable: 0, tolerableControls: 0, tolerableAsIs: 0 };
  const residualCounts = { intolerable: 0, undesirable: 0, tolerableControls: 0, tolerableAsIs: 0 };
  const uniqueDeviationsUsed = new Set();

  const recommendations = [];
  const seenRecKeys = new Set();

  const worksheetRows = scenarios.map((sc, idx) => {
    const devIdStr = String(sc.deviationId?._id || sc.deviationId || '');
    if (devIdStr) uniqueDeviationsUsed.add(devIdStr);

    const irClass = classifyRiskScore(sc.inherentRiskRR, riskCriteria);
    if (inherentCounts[irClass.bucket] !== undefined) inherentCounts[irClass.bucket]++;

    const finalRR = sc.residualRiskRR || sc.mitigatedRiskRR;
    const rrClass = classifyRiskScore(finalRR, riskCriteria);
    if (residualCounts[rrClass.bucket] !== undefined) residualCounts[rrClass.bucket]++;

    const mrClass = classifyRiskScore(sc.mitigatedRiskRR, riskCriteria);

    const recText = (sc.additionalProtection || '').trim();
    const recNoRaw = (sc.recommendationNo || '').trim();
    if (recText || recNoRaw) {
      const dedupeKey = sc.recommendationGroupId
        ? `grp:${sc.recommendationGroupId}`
        : `txt:${recNoRaw}::${recText}`;
      if (!seenRecKeys.has(dedupeKey)) {
        seenRecKeys.add(dedupeKey);
        const recData = mapToPlainObj(sc.recommendationData);
        const actionData = mapToPlainObj(sc.actionTrackingData);
        const typeOfChange =
          recData.typeOfChange ||
          recData.category ||
          recData.changeType ||
          actionData.typeOfChange ||
          (sc.additionalProtectionType === 'P'
            ? 'Preventive / Engineering'
            : sc.additionalProtectionType === 'M'
              ? 'Mitigative / Engineering'
              : 'Engineering / Procedural');

        recommendations.push({
          srNo: recommendations.length + 1,
          recNo: recNoRaw || `R${recommendations.length + 1}`,
          nodeNumber: sc.nodeId?.nodeNumber || '',
          nodeDescription: sc.nodeId?.description || '',
          inherentRisk: irClass,
          mitigatedRisk: mrClass,
          residualRisk: rrClass,
          recommendation: recText,
          typeOfChange,
          actionBy: actionData.assignAction || recData.actionBy || '',
          dueDate: actionData.dueDate || recData.targetDate || '',
          status: sc.status || 'Open'
        });
      }
    }

    const devText =
      sc.deviationId?.deviationAuto ||
      [sc.deviationId?.guidewords, sc.deviationId?.parameter].filter(Boolean).join(' ') ||
      '';
    const causeText = sc.causeId?.description || '';

    const nodeIdStr = String(sc.nodeId?._id || sc.nodeId || '');
    return {
      srNo: idx + 1,
      nodeId: nodeIdStr,
      nodeNumber: sc.nodeId?.nodeNumber || nodeNumberMap.get(nodeIdStr) || '',
      nodeDescription: sc.nodeId?.description || '',
      guideword: sc.deviationId?.guidewords || '',
      parameter: sc.deviationId?.parameter || '',
      deviation: devText,
      cause: causeText,
      consequencesImmediate: sc.consequencesImmediate || '',
      consequencesUltimate: sc.consequencesUltimate || '',
      consequenceCategory: sc.consequenceCategory || '',
      inherentS: sc.inherentRiskS || '',
      inherentL: sc.inherentRiskL || '',
      inherentRR: irClass,
      presentProtection: sc.presentProtection || '',
      mitigatedS: sc.mitigatedRiskS || '',
      mitigatedL: sc.mitigatedRiskL || '',
      mitigatedRR: mrClass,
      additionalProtection: recText,
      recommendationNo: recNoRaw,
      residualS: sc.residualRiskS || '',
      residualL: sc.residualRiskL || '',
      residualRR: rrClass,
      remarks: sc.remarks || ''
    };
  });

  // Enrich nodes with P&ID references from customData and nodeMarkedPids
  const markedPids = Array.isArray(study.nodeMarkedPids) ? study.nodeMarkedPids : [];
  const enrichedNodes = nodes.map((n, idx) => {
    const custom = mapToPlainObj(n.customData);
    const customPid = custom.pid || custom.pidNo || custom.pids || custom['P&ID'] || custom['P&ID No'] || '';
    const matchingMarkedPids = markedPids
      .filter(p =>
        (p.nodeId && String(p.nodeId) === String(n._id)) ||
        (p.nodeNumber && String(p.nodeNumber).split(/[,\s]+/).includes(String(n.nodeNumber || idx + 1)))
      )
      .map(p => p.pidNumber || p.title || p.originalFileName)
      .filter(Boolean);

    const pidDisplay = [customPid, ...matchingMarkedPids].filter(Boolean).join(', ');
    return {
      ...n,
      nodeNumber: n.nodeNumber || String(idx + 1),
      pidRefs: pidDisplay
    };
  });

  // Categorize StudyDocuments for Attachment 03
  const pfdDocs = [];
  const pidDocs = [];
  const reportDocs = [];
  documents.forEach((doc) => {
    const t = String(doc.documentType || doc.description || '').toLowerCase();
    if (t.includes('pfd') || t.includes('process flow')) {
      pfdDocs.push(doc);
    } else if (t.includes('p&id') || t.includes('pid') || t.includes('piping')) {
      pidDocs.push(doc);
    } else {
      reportDocs.push(doc);
    }
  });

  // Format MOM data
  const momPlain = mapToPlainObj(study.momData);

  // Format team members with attendance
  const meetingDates = Array.isArray(study.meetingDates) ? study.meetingDates : [];
  const enrichedTeam = teamMembers.map((tm, i) => ({
    srNo: i + 1,
    fullName: tm.fullName || '',
    role: tm.role || '',
    discipline: tm.discipline || '',
    company: tm.company || '',
    email: tm.email || '',
    attendanceDates: mapToPlainObj(tm.attendanceDates)
  }));

  // Risk criteria with default fallback
  const effectiveRiskCriteria = riskCriteria && (riskCriteria.severityLevels?.length || riskCriteria.likelihoodLevels?.length)
    ? {
        ...riskCriteria,
        severityLevels: riskCriteria.severityLevels.map(sl => ({
          ...sl,
          consequences: mapToPlainObj(sl.consequences)
        }))
      }
    : getDefaultRiskCriteria();

  return {
    study: {
      ...study,
      momData: momPlain
    },
    revisions,
    teamMembers: enrichedTeam,
    meetingDates,
    documents: {
      all: documents,
      pfds: pfdDocs,
      pids: pidDocs,
      reports: reportDocs
    },
    nodes: enrichedNodes,
    deviations,
    causes,
    worksheetRows,
    recommendations,
    nodeMarkedPids: markedPids,
    riskCriteria: effectiveRiskCriteria,
    summaryStats: {
      totalNodes: enrichedNodes.length,
      totalDeviations: uniqueDeviationsUsed.size || deviations.length || scenarios.length,
      totalScenarios: scenarios.length,
      inherent: inherentCounts,
      residual: residualCounts,
      totalRecommendations: recommendations.length
    }
  };
}

async function buildAttachment10PdfBuffer(studyId) {
  const [study, rawNodes] = await Promise.all([
    Study.findById(studyId).select('nodeMarkedPids studyName').lean(),
    Node.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean()
  ]);
  if (!study) return null;

  const markedPids = Array.isArray(study.nodeMarkedPids) ? study.nodeMarkedPids : [];
  if (markedPids.length === 0) {
    return { empty: true };
  }

  const nodes = sortNodes(rawNodes);
  const nodeOrderById = new Map(nodes.map((n, i) => [String(n._id), i]));
  const nodeOrderByNum = new Map(nodes.map((n, i) => [String(n.nodeNumber || i + 1), i]));

  const sortedPids = [...markedPids].sort((a, b) => {
    const aOrder = a.nodeId && nodeOrderById.has(String(a.nodeId))
      ? nodeOrderById.get(String(a.nodeId))
      : (nodeOrderByNum.has(String(a.nodeNumber)) ? nodeOrderByNum.get(String(a.nodeNumber)) : 9999);
    const bOrder = b.nodeId && nodeOrderById.has(String(b.nodeId))
      ? nodeOrderById.get(String(b.nodeId))
      : (nodeOrderByNum.has(String(b.nodeNumber)) ? nodeOrderByNum.get(String(b.nodeNumber)) : 9999);
    return aOrder - bOrder;
  });

  const mergedPdf = await PDFDocument.create();

  for (const item of sortedPids) {
    if (!item.attachmentPath) continue;
    const diskPath = path.join(__dirname, '..', item.attachmentPath.replace(/^\//, ''));
    if (!fs.existsSync(diskPath)) continue;

    const bytes = fs.readFileSync(diskPath);
    const ext = path.extname(item.originalFileName || diskPath).toLowerCase();
    const mime = (item.mimeType || '').toLowerCase();

    if (ext === '.pdf' || mime === 'application/pdf') {
      const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const copiedPages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
      copiedPages.forEach(page => mergedPdf.addPage(page));
    } else if (ext === '.png' || mime === 'image/png') {
      const img = await mergedPdf.embedPng(bytes);
      const page = mergedPdf.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    } else if (ext === '.jpg' || ext === '.jpeg' || mime === 'image/jpeg') {
      const img = await mergedPdf.embedJpg(bytes);
      const page = mergedPdf.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
  }

  if (mergedPdf.getPageCount() === 0) {
    return { empty: true };
  }

  const pdfBytes = await mergedPdf.save();
  return { buffer: Buffer.from(pdfBytes), empty: false };
}

module.exports = {
  buildHazopReportData,
  buildAttachment10PdfBuffer,
  classifyRiskScore
};
