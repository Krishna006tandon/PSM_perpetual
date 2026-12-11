const fs = require('fs');
const path = require('path');
const Study = require('../models/Study');
const Node = require('../models/Node');
const Deviation = require('../models/Deviation');
const Cause = require('../models/Cause');
const Scenario = require('../models/Scenario');
const TeamMember = require('../models/TeamMember');
const Session = require('../models/Session');
const StudyRevision = require('../models/StudyRevision');
const StudyDocument = require('../models/StudyDocument');
const RiskCriteria = require('../models/RiskCriteria');
const ColumnSetting = require('../models/ColumnSetting');
const BowTie = require('../models/BowTie');
const { sortNodes } = require('../utils/nodeSortHelper');

const parseJsonSafe = (val, fallback) => {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(String(val));
  } catch (e) {
    return fallback;
  }
};

const toPlainObject = (val) => {
  if (!val) return {};
  if (val instanceof Map) return Object.fromEntries(val.entries());
  if (typeof val.toObject === 'function') return val.toObject();
  return typeof val === 'object' ? { ...val } : {};
};

async function exportStudyBackupData(studyId) {
  const study = await Study.findById(studyId).lean();
  if (!study) return null;

  const [
    rawNodes,
    deviations,
    causes,
    scenarios,
    teamMembers,
    sessions,
    revisions,
    riskCriteria,
    columnSettings,
    bowties
  ] = await Promise.all([
    Node.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    Deviation.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    Cause.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    Scenario.find({ studyId }).sort({ order: 1, createdAt: 1 }).lean(),
    TeamMember.find({ studyId }).sort({ createdAt: 1 }).lean(),
    Session.find({ studyId }).sort({ date: 1, createdAt: 1 }).lean(),
    StudyRevision.find({ studyId }).sort({ revision: 1, createdAt: 1 }).lean(),
    RiskCriteria.findOne({ studyId }).lean(),
    ColumnSetting.find({ studyId }).lean(),
    BowTie.find({ studyId }).sort({ createdAt: 1 }).lean()
  ]);

  const nodes = sortNodes(rawNodes);

  return {
    backupVersion: '2.0',
    exportedAt: new Date().toISOString(),
    study,
    nodes,
    deviations,
    causes,
    scenarios,
    teamMembers,
    sessions,
    revisions,
    riskCriteria,
    columnSettings,
    bowties
  };
}

async function importStudyBackupData(payload, user) {
  const companyCode = user?.companyCode || '';
  const meta = payload?.studyMeta || {};

  const parsedAssumptions = parseJsonSafe(meta.assumptions, []);
  const parsedMeetingDates = parseJsonSafe(meta.meetingDates, []);
  const parsedMomData = parseJsonSafe(meta.momData, {});
  const parkingRows = Array.isArray(payload?.parkingChecklist) ? payload.parkingChecklist : [];

  const newStudy = new Study({
    companyCode,
    studyName: String(meta.studyName || 'Imported Study Backup').trim(),
    studyCoordinator: String(meta.studyCoordinator || 'Imported').trim() || 'Imported',
    contactInfo: meta.contactInfo || '',
    facility: String(meta.facility || 'Imported').trim() || 'Imported',
    owner: meta.owner || '',
    plantUnit: String(meta.plantUnit || 'Imported').trim() || 'Imported',
    projectName: meta.projectName || '',
    clientName: meta.clientName || '',
    facilitator: meta.facilitator || '',
    siteLocation: meta.siteLocation || '',
    businessUnit: meta.businessUnit || '',
    phaType: meta.phaType || 'HAZOP',
    studyStatus: meta.studyStatus || 'Planned',
    scope: meta.scope || '',
    objective: meta.objective || '',
    executiveSummary: meta.executiveSummary || '',
    assumptions: Array.isArray(parsedAssumptions) ? parsedAssumptions : [],
    meetingDates: Array.isArray(parsedMeetingDates) ? parsedMeetingDates : [],
    momData: parsedMomData,
    parkingChecklist: parkingRows.map((item, idx) => ({
      quickNotes: item.quickNotes || '',
      customData: parseJsonSafe(item.customData, {}),
      order: item.order !== undefined ? Number(item.order) : idx
    })),
    lastAccessed: new Date()
  });

  const savedStudy = await newStudy.save();
  const studyId = savedStudy._id;

  const nodeMap = new Map();
  const devMap = new Map();
  const causeMap = new Map();
  const scenarioMap = new Map();
  const consGroupMap = new Map();
  const safeGroupMap = new Map();
  const recGroupMap = new Map();
  const bowtieIdMap = new Map();

  const remapGroupId = (map, prefix, oldVal) => {
    const key = String(oldVal || '').trim();
    if (!key) return '';
    if (!map.has(key)) {
      map.set(key, `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`);
    }
    return map.get(key);
  };

  // 1. Nodes
  const rawNodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
  for (let i = 0; i < rawNodes.length; i++) {
    const n = rawNodes[i];
    const created = await new Node({
      companyCode,
      studyId,
      description: n.description || '',
      intention: n.intention || '',
      boundary: n.boundary || '',
      eqCount: n.eqCount || '',
      equipments: Array.isArray(parseJsonSafe(n.equipments, [])) ? parseJsonSafe(n.equipments, []) : [],
      order: n.order !== undefined && n.order !== '' ? Number(n.order) : i,
      nodeNumber: n.nodeNumber !== undefined ? String(n.nodeNumber) : String(i + 1),
      customData: parseJsonSafe(n.customData, {})
    }).save();

    if (n.oldId) nodeMap.set(String(n.oldId), created._id);
    if (n.nodeNumber) nodeMap.set(`num:${String(n.nodeNumber)}`, created._id);
  }

  let fallbackNodeId = nodeMap.values().next().value || null;
  const ensureFallbackNode = async () => {
    if (fallbackNodeId) return fallbackNodeId;
    const n = await new Node({
      companyCode,
      studyId,
      nodeNumber: '1',
      description: 'Imported Node 1',
      order: 0
    }).save();
    fallbackNodeId = n._id;
    return fallbackNodeId;
  };

  // 2. Deviations
  const rawDevs = Array.isArray(payload?.deviations) ? payload.deviations : [];
  for (let i = 0; i < rawDevs.length; i++) {
    const d = rawDevs[i];
    const created = await new Deviation({
      companyCode,
      studyId,
      guidewords: d.guidewords || '',
      parameter: d.parameter || '',
      processFlowMaterial: d.processFlowMaterial || '',
      locationFrom: d.locationFrom || '',
      locationTo: d.locationTo || '',
      deviationAuto: d.deviationAuto || '',
      order: d.order !== undefined && d.order !== '' ? Number(d.order) : i,
      customData: parseJsonSafe(d.customData, {})
    }).save();
    if (d.oldId) devMap.set(String(d.oldId), created._id);
  }

  // 3. Causes
  const rawCauses = Array.isArray(payload?.causes) ? payload.causes : [];
  for (let i = 0; i < rawCauses.length; i++) {
    const c = rawCauses[i];
    const created = await new Cause({
      companyCode,
      studyId,
      description: c.description || '',
      categoryType: c.categoryType || '',
      equipment: c.equipment || '',
      instrument: c.instrument || '',
      sourceReference: c.sourceReference || '',
      comments: c.comments || '',
      order: c.order !== undefined && c.order !== '' ? Number(c.order) : i,
      customData: parseJsonSafe(c.customData, {})
    }).save();
    if (c.oldId) causeMap.set(String(c.oldId), created._id);
  }

  // 4. Scenarios
  const rawScenarios = Array.isArray(payload?.scenarios) ? payload.scenarios : [];
  for (let i = 0; i < rawScenarios.length; i++) {
    const s = rawScenarios[i];
    let resolvedNodeId = s.oldNodeId ? nodeMap.get(String(s.oldNodeId)) : null;
    if (!resolvedNodeId && s.nodeNumber) {
      resolvedNodeId = nodeMap.get(`num:${String(s.nodeNumber)}`);
    }
    if (!resolvedNodeId) {
      resolvedNodeId = await ensureFallbackNode();
    }

    const resolvedDevId = s.oldDeviationId ? devMap.get(String(s.oldDeviationId)) : null;
    const resolvedCauseId = s.oldCauseId ? causeMap.get(String(s.oldCauseId)) : null;

    const created = await new Scenario({
      companyCode,
      studyId,
      nodeId: resolvedNodeId,
      ...(resolvedDevId ? { deviationId: resolvedDevId } : {}),
      ...(resolvedCauseId ? { causeId: resolvedCauseId } : {}),
      consequenceGroupId: remapGroupId(consGroupMap, 'grp', s.consequenceGroupId),
      consequenceCategory: s.consequenceCategory || '',
      safeguardGroupId: remapGroupId(safeGroupMap, 'sgrp', s.safeguardGroupId),
      consequencesImmediate: s.consequencesImmediate || '',
      consequencesUltimate: s.consequencesUltimate || '',
      inherentRiskS: String(s.inherentRiskS ?? ''),
      inherentRiskL: String(s.inherentRiskL ?? ''),
      inherentRiskRR: String(s.inherentRiskRR ?? ''),
      presentProtection: s.presentProtection || '',
      safeguardType: ['P', 'M', ''].includes(s.safeguardType) ? s.safeguardType : '',
      mitigatedRiskS: String(s.mitigatedRiskS ?? ''),
      mitigatedRiskL: String(s.mitigatedRiskL ?? ''),
      mitigatedRiskRR: String(s.mitigatedRiskRR ?? ''),
      residualRiskS: String(s.residualRiskS ?? ''),
      residualRiskL: String(s.residualRiskL ?? ''),
      residualRiskRR: String(s.residualRiskRR ?? ''),
      additionalProtection: s.additionalProtection || '',
      additionalProtectionType: ['P', 'M', ''].includes(s.additionalProtectionType) ? s.additionalProtectionType : '',
      recommendationNo: s.recommendationNo || '',
      recommendationAgainst: s.recommendationAgainst || '',
      recommendationGroupId: remapGroupId(recGroupMap, 'rgrp', s.recommendationGroupId),
      remarks: s.remarks || '',
      remarksColor: s.remarksColor || '',
      status: s.status || '',
      isLopa: s.isLopa === true || s.isLopa === 'true' || s.isLopa === 'TRUE',
      isBowtie: s.isBowtie === true || s.isBowtie === 'true' || s.isBowtie === 'TRUE',
      safeguardData: parseJsonSafe(s.safeguardData, {}),
      recommendationData: parseJsonSafe(s.recommendationData, {}),
      riskData: parseJsonSafe(s.riskData, {}),
      checklistData: parseJsonSafe(s.checklistData, {}),
      actionTrackingData: parseJsonSafe(s.actionTrackingData, {}),
      actionHistory: Array.isArray(parseJsonSafe(s.actionHistory, [])) ? parseJsonSafe(s.actionHistory, []) : [],
      lopaData: parseJsonSafe(s.lopaData, {}),
      order: s.order !== undefined && s.order !== '' ? Number(s.order) : i
    }).save();

    if (s.oldId) scenarioMap.set(String(s.oldId), created._id);
  }

  // 5. Team Members (roster metadata only)
  const rawTeam = Array.isArray(payload?.teamMembers) ? payload.teamMembers : [];
  if (rawTeam.length > 0) {
    const teamDocs = rawTeam
      .filter(m => m.fullName && m.email)
      .map(m => ({
        companyCode,
        studyId,
        fullName: String(m.fullName).trim(),
        email: String(m.email).trim().toLowerCase(),
        phone: m.phone || '',
        company: m.company || '',
        role: m.role || 'Observer',
        discipline: m.discipline || 'Process Safety',
        attendanceDates: parseJsonSafe(m.attendanceDates, {})
      }));
    if (teamDocs.length > 0) await TeamMember.insertMany(teamDocs);
  }

  // 6. Sessions
  const rawSessions = Array.isArray(payload?.sessions) ? payload.sessions : [];
  if (rawSessions.length > 0) {
    const sessionDocs = rawSessions
      .filter(s => s.date)
      .map(s => ({
        companyCode,
        studyId,
        date: String(s.date),
        duration: s.duration || '',
        description: s.description || '',
        placesUsed: s.placesUsed || '',
        comment: s.comment || ''
      }));
    if (sessionDocs.length > 0) await Session.insertMany(sessionDocs);
  }

  // 7. Revisions
  const rawRevisions = Array.isArray(payload?.revisions) ? payload.revisions : [];
  if (rawRevisions.length > 0) {
    const revDocs = rawRevisions
      .filter(r => r.revision !== undefined && r.revision !== '')
      .map(r => ({
        companyCode,
        studyId,
        revision: String(r.revision),
        startDate: r.startDate || '',
        endDate: r.endDate || '',
        changesMade: r.changesMade || '',
        changedBy: r.changedBy || '',
        reviewBy: r.reviewBy || '',
        approvedBy: r.approvedBy || '',
        comments: r.comments || ''
      }));
    if (revDocs.length > 0) await StudyRevision.insertMany(revDocs);
  }

  // 8. Risk Criteria
  if (payload?.riskCriteria) {
    const rc = payload.riskCriteria;
    await new RiskCriteria({
      companyCode,
      studyId,
      consequenceCategories: parseJsonSafe(rc.consequenceCategories, []),
      severityLevels: parseJsonSafe(rc.severityLevels, []),
      likelihoodLevels: parseJsonSafe(rc.likelihoodLevels, []),
      matrixCells: parseJsonSafe(rc.matrixCells, []),
      riskCategories: parseJsonSafe(rc.riskCategories, [])
    }).save();
  }

  // 9. Column Settings
  const rawColSettings = Array.isArray(payload?.columnSettings) ? payload.columnSettings : [];
  for (const cs of rawColSettings) {
    if (!cs.registryType) continue;
    await ColumnSetting.findOneAndUpdate(
      { studyId, registryType: cs.registryType },
      {
        $set: {
          studyId,
          registryType: cs.registryType,
          columns: parseJsonSafe(cs.columns, [])
        }
      },
      { upsert: true, new: true }
    );
  }

  // 10. BowTies + Barriers
  const rawBowties = Array.isArray(payload?.bowties) ? payload.bowties : [];
  const rawBowtieBarriers = Array.isArray(payload?.bowtieBarriers) ? payload.bowtieBarriers : [];
  const barriersByOldBowtie = new Map();
  for (const b of rawBowtieBarriers) {
    const key = String(b.oldBowtieId || '');
    if (!barriersByOldBowtie.has(key)) barriersByOldBowtie.set(key, []);
    barriersByOldBowtie.get(key).push({
      event_name: b.event_name || '',
      barrier_type: b.barrier_type === 'consequence' ? 'consequence' : 'cause',
      threat_or_consequence_name: b.threat_or_consequence_name || '',
      pb: Array.isArray(parseJsonSafe(b.pb, [])) ? parseJsonSafe(b.pb, []) : [],
      pb_tag_no: Array.isArray(parseJsonSafe(b.pb_tag_no, [])) ? parseJsonSafe(b.pb_tag_no, []) : [],
      barrier_owner: Array.isArray(parseJsonSafe(b.barrier_owner, [])) ? parseJsonSafe(b.barrier_owner, []) : [],
      escalation_factor: b.escalation_factor || '',
      escalation_control: b.escalation_control || '',
      escalation_control_owner: b.escalation_control_owner || '',
      available_new: b.available_new || 'Available',
      type: b.type || 'Engg',
      c: Number(b.c) || 0,
      p: Number(b.p) || 0,
      r: Number(b.r) || 0,
      recommendation: b.recommendation || '',
      c_rec: Number(b.c_rec) || 0,
      p_rec: Number(b.p_rec) || 0,
      r_rec: Number(b.r_rec) || 0,
      action_by: b.action_by || '',
      target_completion: b.target_completion || '',
      remark: b.remark || '',
      status: b.status || 'Open',
      phaScenarioId: b.oldPhaScenarioId ? scenarioMap.get(String(b.oldPhaScenarioId)) || null : null,
      phaSafeguardKey: b.phaSafeguardKey || ''
    });
  }

  for (const bt of rawBowties) {
    const oldBtId = String(bt.oldId || '');
    const barriers = barriersByOldBowtie.get(oldBtId) || parseJsonSafe(bt.barriers, []);
    const remappedGroupIds = (parseJsonSafe(bt.consequenceGroupIds, []) || [])
      .map(gid => remapGroupId(consGroupMap, 'grp', gid))
      .filter(Boolean);

    const createdBt = await new BowTie({
      studyId,
      scenarioId: bt.oldScenarioId ? scenarioMap.get(String(bt.oldScenarioId)) || null : null,
      consequenceGroupId: remapGroupId(consGroupMap, 'grp', bt.consequenceGroupId),
      consequenceGroupIds: remappedGroupIds,
      isFromPha: bt.isFromPha === true || bt.isFromPha === 'true' || bt.isFromPha === 'TRUE',
      isMerged: bt.isMerged === true || bt.isMerged === 'true' || bt.isMerged === 'TRUE',
      defaultThreatName: bt.defaultThreatName || '',
      defaultConsequenceName: bt.defaultConsequenceName || '',
      unclassifiedSafeguardCount: Number(bt.unclassifiedSafeguardCount) || 0,
      nodeId: bt.oldNodeId ? nodeMap.get(String(bt.oldNodeId)) || null : null,
      deviationId: bt.oldDeviationId ? devMap.get(String(bt.oldDeviationId)) || null : null,
      eventName: bt.eventName || 'Top Event',
      section: bt.section || '',
      hazardDescription: bt.hazardDescription || '',
      riskRating: Number(bt.riskRating) || 0,
      barriers: Array.isArray(barriers) ? barriers : []
    }).save();

    if (oldBtId) bowtieIdMap.set(oldBtId, createdBt._id);
  }

  // Second pass to remap mergedFromIds on imported merged BowTies
  for (const bt of rawBowties) {
    const oldBtId = String(bt.oldId || '');
    const oldMergedFrom = parseJsonSafe(bt.mergedFromIds, []);
    if (oldBtId && Array.isArray(oldMergedFrom) && oldMergedFrom.length > 0 && bowtieIdMap.has(oldBtId)) {
      const remappedMergedIds = oldMergedFrom
        .map(id => bowtieIdMap.get(String(id)))
        .filter(Boolean);
      if (remappedMergedIds.length > 0) {
        await BowTie.updateOne(
          { _id: bowtieIdMap.get(oldBtId) },
          { $set: { mergedFromIds: remappedMergedIds } }
        );
      }
    }
  }

  return {
    study: savedStudy,
    counts: {
      nodes: nodeMap.size,
      deviations: devMap.size,
      causes: causeMap.size,
      scenarios: scenarioMap.size,
      bowties: bowtieIdMap.size,
      teamMembers: rawTeam.length
    }
  };
}

async function deleteStudyCascade(studyId) {
  const docs = await StudyDocument.find({ studyId }).select('filePath').lean();
  const uploadsRoot = path.resolve(__dirname, '..', 'uploads');
  for (const d of docs) {
    if (d.filePath) {
      const candidate = path.resolve(__dirname, '..', d.filePath.replace(/^\/+/, ''));
      if (candidate.startsWith(uploadsRoot) && fs.existsSync(candidate)) {
        fs.unlink(candidate, () => {});
      }
    }
  }

  await Promise.all([
    Node.deleteMany({ studyId }),
    Deviation.deleteMany({ studyId }),
    Cause.deleteMany({ studyId }),
    Scenario.deleteMany({ studyId }),
    TeamMember.deleteMany({ studyId }),
    Session.deleteMany({ studyId }),
    StudyRevision.deleteMany({ studyId }),
    StudyDocument.deleteMany({ studyId }),
    RiskCriteria.deleteMany({ studyId }),
    ColumnSetting.deleteMany({ studyId }),
    BowTie.deleteMany({ studyId })
  ]);

  return Study.findByIdAndDelete(studyId);
}

module.exports = {
  toPlainObject,
  exportStudyBackupData,
  importStudyBackupData,
  deleteStudyCascade
};
