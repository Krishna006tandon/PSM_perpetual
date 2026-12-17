const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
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
    const parsed = JSON.parse(String(val));
    if (parsed === null || typeof parsed !== 'object') return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    if (!Array.isArray(fallback) && Array.isArray(parsed)) return fallback;
    return parsed;
  } catch (e) {
    return fallback;
  }
};

const toNum = (val, def = 0) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : def;
};

const toBool = (val) => val === true || val === 'true' || val === 'TRUE' || val === 1 || val === '1';

const computeDeviationText = (doc) => {
  const parts = [];
  if (doc.guidewords && String(doc.guidewords).trim()) parts.push(String(doc.guidewords).trim());
  if (doc.parameter && String(doc.parameter).trim()) parts.push(String(doc.parameter).trim());
  if (doc.processFlowMaterial && String(doc.processFlowMaterial).trim()) parts.push(`of ${String(doc.processFlowMaterial).trim()}`);
  if (doc.locationFrom && String(doc.locationFrom).trim()) parts.push(`from ${String(doc.locationFrom).trim()}`);
  if (doc.locationTo && String(doc.locationTo).trim()) parts.push(`to ${String(doc.locationTo).trim()}`);
  return parts.join(' ').trim();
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
    studyName: String(meta.studyName || 'Imported Study Backup').trim() || 'Imported Study Backup',
    studyCoordinator: String(meta.studyCoordinator || 'Imported').trim() || 'Imported',
    contactInfo: String(meta.contactInfo || ''),
    facility: String(meta.facility || 'Imported').trim() || 'Imported',
    owner: String(meta.owner || ''),
    plantUnit: String(meta.plantUnit || 'Imported').trim() || 'Imported',
    projectName: String(meta.projectName || ''),
    clientName: String(meta.clientName || ''),
    facilitator: String(meta.facilitator || ''),
    siteLocation: String(meta.siteLocation || ''),
    businessUnit: String(meta.businessUnit || ''),
    phaType: String(meta.phaType || 'HAZOP'),
    studyStatus: String(meta.studyStatus || 'Planned'),
    scope: String(meta.scope || ''),
    objective: String(meta.objective || ''),
    executiveSummary: String(meta.executiveSummary || ''),
    assumptions: Array.isArray(parsedAssumptions) ? parsedAssumptions : [],
    meetingDates: Array.isArray(parsedMeetingDates) ? parsedMeetingDates.map(String) : [],
    momData: parsedMomData,
    parkingChecklist: parkingRows.map((item, idx) => ({
      quickNotes: String(item.quickNotes || ''),
      customData: parseJsonSafe(item.customData, {}),
      order: toNum(item.order, idx)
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

  // 1. Nodes (batch insert with pre-allocated ObjectIds)
  const rawNodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
  const nodeDocs = rawNodes.map((n, i) => {
    const _id = new mongoose.Types.ObjectId();
    if (n.oldId) nodeMap.set(String(n.oldId), _id);
    if (n.nodeNumber !== undefined && n.nodeNumber !== '') nodeMap.set(`num:${String(n.nodeNumber)}`, _id);
    const parsedEquipments = parseJsonSafe(n.equipments, []);
    return {
      _id,
      companyCode,
      studyId,
      description: String(n.description || ''),
      intention: String(n.intention || ''),
      boundary: String(n.boundary || ''),
      eqCount: String(n.eqCount || ''),
      equipments: Array.isArray(parsedEquipments) ? parsedEquipments : [],
      order: toNum(n.order, i),
      nodeNumber: n.nodeNumber !== undefined && n.nodeNumber !== '' ? String(n.nodeNumber) : String(i + 1),
      customData: parseJsonSafe(n.customData, {})
    };
  });

  if (nodeDocs.length === 0) {
    const fallbackId = new mongoose.Types.ObjectId();
    nodeDocs.push({
      _id: fallbackId,
      companyCode,
      studyId,
      nodeNumber: '1',
      description: 'Imported Node 1',
      order: 0
    });
    nodeMap.set('num:1', fallbackId);
  }
  await Node.insertMany(nodeDocs);
  const defaultNodeId = nodeDocs[0]._id;

  // 2. Deviations (batch insert)
  const rawDevs = Array.isArray(payload?.deviations) ? payload.deviations : [];
  const devDocs = rawDevs.map((d, i) => {
    const _id = new mongoose.Types.ObjectId();
    if (d.oldId) devMap.set(String(d.oldId), _id);
    const computedAuto = computeDeviationText(d);
    const fallbackAuto = String(d.deviationAuto || '').trim();
    return {
      _id,
      companyCode,
      studyId,
      guidewords: String(d.guidewords || ''),
      parameter: String(d.parameter || ''),
      processFlowMaterial: String(d.processFlowMaterial || ''),
      locationFrom: String(d.locationFrom || ''),
      locationTo: String(d.locationTo || ''),
      deviationAuto: computedAuto || (fallbackAuto === 'of from to' ? '' : fallbackAuto),
      order: toNum(d.order, i),
      customData: parseJsonSafe(d.customData, {})
    };
  });
  if (devDocs.length > 0) await Deviation.insertMany(devDocs);

  // 3. Causes (batch insert)
  const rawCauses = Array.isArray(payload?.causes) ? payload.causes : [];
  const causeDocs = rawCauses.map((c, i) => {
    const _id = new mongoose.Types.ObjectId();
    if (c.oldId) causeMap.set(String(c.oldId), _id);
    return {
      _id,
      companyCode,
      studyId,
      description: String(c.description || ''),
      categoryType: String(c.categoryType || ''),
      equipment: String(c.equipment || ''),
      instrument: String(c.instrument || ''),
      sourceReference: String(c.sourceReference || ''),
      comments: String(c.comments || ''),
      order: toNum(c.order, i),
      customData: parseJsonSafe(c.customData, {})
    };
  });
  if (causeDocs.length > 0) await Cause.insertMany(causeDocs);

  // 4. Scenarios (batch insert with pre-allocated ObjectIds)
  const rawScenarios = Array.isArray(payload?.scenarios) ? payload.scenarios : [];
  const scenarioDocs = rawScenarios.map((s, i) => {
    const _id = new mongoose.Types.ObjectId();
    if (s.oldId) scenarioMap.set(String(s.oldId), _id);

    let resolvedNodeId = s.oldNodeId ? nodeMap.get(String(s.oldNodeId)) : null;
    if (!resolvedNodeId && s.nodeNumber !== undefined && s.nodeNumber !== '') {
      resolvedNodeId = nodeMap.get(`num:${String(s.nodeNumber)}`);
    }
    if (!resolvedNodeId) resolvedNodeId = defaultNodeId;

    const resolvedDevId = s.oldDeviationId ? devMap.get(String(s.oldDeviationId)) : null;
    const resolvedCauseId = s.oldCauseId ? causeMap.get(String(s.oldCauseId)) : null;

    const rawHistory = parseJsonSafe(s.actionHistory, []);
    const cleanHistory = Array.isArray(rawHistory)
      ? rawHistory
          .filter(h => h && typeof h === 'object' && h.field)
          .map(h => ({
            field: String(h.field),
            oldValue: String(h.oldValue || ''),
            newValue: String(h.newValue || ''),
            comment: String(h.comment || ''),
            updatedByName: String(h.updatedByName || ''),
            updatedByEmail: String(h.updatedByEmail || ''),
            updatedByRole: String(h.updatedByRole || ''),
            updatedAt: h.updatedAt ? new Date(h.updatedAt) : new Date()
          }))
      : [];

    return {
      _id,
      companyCode,
      studyId,
      nodeId: resolvedNodeId,
      ...(resolvedDevId ? { deviationId: resolvedDevId } : {}),
      ...(resolvedCauseId ? { causeId: resolvedCauseId } : {}),
      consequenceGroupId: remapGroupId(consGroupMap, 'grp', s.consequenceGroupId),
      consequenceCategory: String(s.consequenceCategory || ''),
      safeguardGroupId: remapGroupId(safeGroupMap, 'sgrp', s.safeguardGroupId),
      consequencesImmediate: String(s.consequencesImmediate || ''),
      consequencesUltimate: String(s.consequencesUltimate || ''),
      inherentRiskS: String(s.inherentRiskS ?? ''),
      inherentRiskL: String(s.inherentRiskL ?? ''),
      inherentRiskRR: String(s.inherentRiskRR ?? ''),
      presentProtection: String(s.presentProtection || ''),
      safeguardType: ['P', 'M', ''].includes(s.safeguardType) ? s.safeguardType : '',
      mitigatedRiskS: String(s.mitigatedRiskS ?? ''),
      mitigatedRiskL: String(s.mitigatedRiskL ?? ''),
      mitigatedRiskRR: String(s.mitigatedRiskRR ?? ''),
      residualRiskS: String(s.residualRiskS ?? ''),
      residualRiskL: String(s.residualRiskL ?? ''),
      residualRiskRR: String(s.residualRiskRR ?? ''),
      additionalProtection: String(s.additionalProtection || ''),
      additionalProtectionType: ['P', 'M', ''].includes(s.additionalProtectionType) ? s.additionalProtectionType : '',
      recommendationNo: String(s.recommendationNo || ''),
      recommendationAgainst: String(s.recommendationAgainst || ''),
      recommendationGroupId: remapGroupId(recGroupMap, 'rgrp', s.recommendationGroupId),
      remarks: String(s.remarks || ''),
      remarksColor: String(s.remarksColor || ''),
      status: String(s.status || ''),
      isLopa: toBool(s.isLopa),
      isBowtie: toBool(s.isBowtie),
      safeguardData: parseJsonSafe(s.safeguardData, {}),
      recommendationData: parseJsonSafe(s.recommendationData, {}),
      riskData: parseJsonSafe(s.riskData, {}),
      checklistData: parseJsonSafe(s.checklistData, {}),
      actionTrackingData: parseJsonSafe(s.actionTrackingData, {}),
      actionHistory: cleanHistory,
      lopaData: parseJsonSafe(s.lopaData, {}),
      order: toNum(s.order, i)
    };
  });
  if (scenarioDocs.length > 0) await Scenario.insertMany(scenarioDocs);

  // 5. Team Members, Sessions, Revisions, Risk Criteria, Column Settings (parallelizable)
  const rawTeam = Array.isArray(payload?.teamMembers) ? payload.teamMembers : [];
  const teamDocs = rawTeam
    .filter(m => m && m.fullName && m.email)
    .map(m => ({
      companyCode,
      studyId,
      fullName: String(m.fullName).trim(),
      email: String(m.email).trim().toLowerCase(),
      phone: String(m.phone || ''),
      company: String(m.company || ''),
      role: String(m.role || 'Observer'),
      discipline: String(m.discipline || 'Process Safety'),
      attendanceDates: parseJsonSafe(m.attendanceDates, {})
    }));

  const rawSessions = Array.isArray(payload?.sessions) ? payload.sessions : [];
  const sessionDocs = rawSessions
    .filter(s => s && s.date)
    .map(s => ({
      companyCode,
      studyId,
      date: String(s.date),
      duration: String(s.duration || ''),
      description: String(s.description || ''),
      placesUsed: String(s.placesUsed || ''),
      comment: String(s.comment || '')
    }));

  const rawRevisions = Array.isArray(payload?.revisions) ? payload.revisions : [];
  const revDocs = rawRevisions
    .filter(r => r && r.revision !== undefined && r.revision !== '')
    .map(r => ({
      companyCode,
      studyId,
      revision: String(r.revision),
      startDate: String(r.startDate || ''),
      endDate: String(r.endDate || ''),
      changesMade: String(r.changesMade || ''),
      changedBy: String(r.changedBy || ''),
      reviewBy: String(r.reviewBy || ''),
      approvedBy: String(r.approvedBy || ''),
      comments: String(r.comments || '')
    }));

  const parallelSaves = [];
  if (teamDocs.length > 0) parallelSaves.push(TeamMember.insertMany(teamDocs));
  if (sessionDocs.length > 0) parallelSaves.push(Session.insertMany(sessionDocs));
  if (revDocs.length > 0) parallelSaves.push(StudyRevision.insertMany(revDocs));

  if (payload?.riskCriteria && typeof payload.riskCriteria === 'object') {
    const rc = payload.riskCriteria;
    parallelSaves.push(
      RiskCriteria.findOneAndUpdate(
        { studyId },
        {
          $set: {
            companyCode,
            studyId,
            consequenceCategories: parseJsonSafe(rc.consequenceCategories, []),
            severityLevels: parseJsonSafe(rc.severityLevels, []),
            likelihoodLevels: parseJsonSafe(rc.likelihoodLevels, []),
            matrixCells: parseJsonSafe(rc.matrixCells, []),
            riskCategories: parseJsonSafe(rc.riskCategories, [])
          }
        },
        { upsert: true, new: true }
      )
    );
  }

  const rawColSettings = Array.isArray(payload?.columnSettings) ? payload.columnSettings : [];
  for (const cs of rawColSettings) {
    if (!cs || !cs.registryType) continue;
    const cols = parseJsonSafe(cs.columns, []);
    parallelSaves.push(
      ColumnSetting.findOneAndUpdate(
        { studyId, registryType: String(cs.registryType) },
        {
          $set: {
            studyId,
            registryType: String(cs.registryType),
            columns: Array.isArray(cols) ? cols : []
          }
        },
        { upsert: true, new: true }
      )
    );
  }

  // 6. BowTies + Barriers (pre-allocated ObjectIds so mergedFromIds remap in 1 pass!)
  const rawBowties = Array.isArray(payload?.bowties) ? payload.bowties : [];
  const rawBowtieBarriers = Array.isArray(payload?.bowtieBarriers) ? payload.bowtieBarriers : [];

  rawBowties.forEach(bt => {
    if (bt && bt.oldId) {
      bowtieIdMap.set(String(bt.oldId), new mongoose.Types.ObjectId());
    }
  });

  const barriersByOldBowtie = new Map();
  for (const b of rawBowtieBarriers) {
    if (!b) continue;
    const key = String(b.oldBowtieId || '');
    if (!barriersByOldBowtie.has(key)) barriersByOldBowtie.set(key, []);
    const pbArr = parseJsonSafe(b.pb, []);
    const tagArr = parseJsonSafe(b.pb_tag_no, []);
    const ownerArr = parseJsonSafe(b.barrier_owner, []);
    barriersByOldBowtie.get(key).push({
      event_name: String(b.event_name || ''),
      barrier_type: b.barrier_type === 'consequence' ? 'consequence' : 'cause',
      threat_or_consequence_name: String(b.threat_or_consequence_name || ''),
      pb: Array.isArray(pbArr) ? pbArr.map(String) : [],
      pb_tag_no: Array.isArray(tagArr) ? tagArr.map(String) : [],
      barrier_owner: Array.isArray(ownerArr) ? ownerArr.map(String) : [],
      escalation_factor: String(b.escalation_factor || ''),
      escalation_control: String(b.escalation_control || ''),
      escalation_control_owner: String(b.escalation_control_owner || ''),
      available_new: String(b.available_new || 'Available'),
      type: String(b.type || 'Engg'),
      c: toNum(b.c, 0),
      p: toNum(b.p, 0),
      r: toNum(b.r, 0),
      recommendation: String(b.recommendation || ''),
      c_rec: toNum(b.c_rec, 0),
      p_rec: toNum(b.p_rec, 0),
      r_rec: toNum(b.r_rec, 0),
      action_by: String(b.action_by || ''),
      target_completion: String(b.target_completion || ''),
      remark: String(b.remark || ''),
      status: String(b.status || 'Open'),
      phaScenarioId: b.oldPhaScenarioId ? scenarioMap.get(String(b.oldPhaScenarioId)) || null : null,
      phaSafeguardKey: String(b.phaSafeguardKey || '')
    });
  }

  const bowtieDocs = rawBowties.map(bt => {
    const oldBtId = String(bt.oldId || '');
    const _id = (oldBtId && bowtieIdMap.get(oldBtId)) || new mongoose.Types.ObjectId();
    const barriers = barriersByOldBowtie.get(oldBtId) || parseJsonSafe(bt.barriers, []);
    const remappedGroupIds = (parseJsonSafe(bt.consequenceGroupIds, []) || [])
      .map(gid => remapGroupId(consGroupMap, 'grp', gid))
      .filter(Boolean);
    const oldMergedFrom = parseJsonSafe(bt.mergedFromIds, []);
    const remappedMergedIds = Array.isArray(oldMergedFrom)
      ? oldMergedFrom.map(id => bowtieIdMap.get(String(id))).filter(Boolean)
      : [];

    return {
      _id,
      studyId,
      scenarioId: bt.oldScenarioId ? scenarioMap.get(String(bt.oldScenarioId)) || null : null,
      consequenceGroupId: remapGroupId(consGroupMap, 'grp', bt.consequenceGroupId),
      consequenceGroupIds: remappedGroupIds,
      isFromPha: toBool(bt.isFromPha),
      isMerged: toBool(bt.isMerged),
      mergedFromIds: remappedMergedIds,
      defaultThreatName: String(bt.defaultThreatName || ''),
      defaultThreatNames: Array.isArray(parseJsonSafe(bt.defaultThreatNames, [])) ? parseJsonSafe(bt.defaultThreatNames, []) : [],
      defaultConsequenceName: String(bt.defaultConsequenceName || ''),
      defaultConsequenceNames: Array.isArray(parseJsonSafe(bt.defaultConsequenceNames, [])) ? parseJsonSafe(bt.defaultConsequenceNames, []) : [],
      unclassifiedSafeguardCount: toNum(bt.unclassifiedSafeguardCount, 0),
      nodeId: bt.oldNodeId ? nodeMap.get(String(bt.oldNodeId)) || null : null,
      deviationId: bt.oldDeviationId ? devMap.get(String(bt.oldDeviationId)) || null : null,
      eventName: String(bt.eventName || 'Top Event').trim() || 'Top Event',
      section: String(bt.section || ''),
      hazardDescription: String(bt.hazardDescription || ''),
      riskRating: toNum(bt.riskRating, 0),
      barriers: Array.isArray(barriers) ? barriers : []
    };
  });

  if (bowtieDocs.length > 0) parallelSaves.push(BowTie.insertMany(bowtieDocs));

  await Promise.all(parallelSaves);

  return {
    study: savedStudy,
    counts: {
      nodes: nodeDocs.length,
      deviations: devDocs.length,
      causes: causeDocs.length,
      scenarios: scenarioDocs.length,
      bowties: bowtieDocs.length,
      teamMembers: teamDocs.length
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

const deterministicGroupId = (studyId, prefix, oldVal) => {
  const key = String(oldVal || '').trim();
  if (!key) return '';
  const hash = crypto.createHash('sha1').update(`${String(studyId)}:${prefix}:${key}`).digest('hex').slice(0, 12);
  return `${prefix}_${hash}`;
};

async function initChunkedStudyImport(payload, user) {
  const companyCode = user?.companyCode || '';
  const meta = payload?.studyMeta || {};

  const parsedAssumptions = parseJsonSafe(meta.assumptions, []);
  const parsedMeetingDates = parseJsonSafe(meta.meetingDates, []);
  const parsedMomData = parseJsonSafe(meta.momData, {});
  const parkingRows = Array.isArray(payload?.parkingChecklist) ? payload.parkingChecklist : [];

  const newStudy = new Study({
    companyCode,
    studyName: String(meta.studyName || 'Imported Study Backup').trim() || 'Imported Study Backup',
    studyCoordinator: String(meta.studyCoordinator || 'Imported').trim() || 'Imported',
    contactInfo: String(meta.contactInfo || ''),
    facility: String(meta.facility || 'Imported').trim() || 'Imported',
    owner: String(meta.owner || ''),
    plantUnit: String(meta.plantUnit || 'Imported').trim() || 'Imported',
    projectName: String(meta.projectName || ''),
    clientName: String(meta.clientName || ''),
    facilitator: String(meta.facilitator || ''),
    siteLocation: String(meta.siteLocation || ''),
    businessUnit: String(meta.businessUnit || ''),
    phaType: String(meta.phaType || 'HAZOP'),
    studyStatus: String(meta.studyStatus || 'Planned'),
    scope: String(meta.scope || ''),
    objective: String(meta.objective || ''),
    executiveSummary: String(meta.executiveSummary || ''),
    assumptions: Array.isArray(parsedAssumptions) ? parsedAssumptions : [],
    meetingDates: Array.isArray(parsedMeetingDates) ? parsedMeetingDates.map(String) : [],
    momData: parsedMomData,
    parkingChecklist: parkingRows.map((item, idx) => ({
      quickNotes: String(item.quickNotes || ''),
      customData: parseJsonSafe(item.customData, {}),
      order: toNum(item.order, idx)
    })),
    lastAccessed: new Date()
  });

  const savedStudy = await newStudy.save();
  const bowtieOldIds = Array.isArray(payload?.bowtieOldIds) ? payload.bowtieOldIds : [];
  const bowtieIdMap = {};
  bowtieOldIds.forEach(oldId => {
    if (oldId) bowtieIdMap[String(oldId)] = String(new mongoose.Types.ObjectId());
  });
  return { study: savedStudy, bowtieIdMap };
}

async function importBackupChunk(studyId, body, user) {
  const companyCode = user?.companyCode || '';
  const { type } = body || {};

  if (type === 'nodes') {
    const rawNodes = Array.isArray(body.items) ? body.items : [];
    const idPairs = [];
    const docs = rawNodes.map((n, i) => {
      const _id = new mongoose.Types.ObjectId();
      if (n.oldId) idPairs.push([String(n.oldId), String(_id)]);
      if (n.nodeNumber !== undefined && n.nodeNumber !== '') {
        idPairs.push([`num:${String(n.nodeNumber)}`, String(_id)]);
      }
      const parsedEquipments = parseJsonSafe(n.equipments, []);
      return {
        _id,
        companyCode,
        studyId,
        description: String(n.description || ''),
        intention: String(n.intention || ''),
        boundary: String(n.boundary || ''),
        eqCount: String(n.eqCount || ''),
        equipments: Array.isArray(parsedEquipments) ? parsedEquipments : [],
        order: toNum(n.order, i),
        nodeNumber: n.nodeNumber !== undefined && n.nodeNumber !== '' ? String(n.nodeNumber) : String(i + 1),
        customData: parseJsonSafe(n.customData, {})
      };
    });
    if (docs.length > 0) await Node.insertMany(docs);
    return { inserted: docs.length, idPairs, firstId: docs[0]?._id ? String(docs[0]._id) : null };
  }

  if (type === 'deviations') {
    const rawDevs = Array.isArray(body.items) ? body.items : [];
    const idPairs = [];
    const docs = rawDevs.map((d, i) => {
      const _id = new mongoose.Types.ObjectId();
      if (d.oldId) idPairs.push([String(d.oldId), String(_id)]);
      const computedAuto = computeDeviationText(d);
      const fallbackAuto = String(d.deviationAuto || '').trim();
      return {
        _id,
        companyCode,
        studyId,
        guidewords: String(d.guidewords || ''),
        parameter: String(d.parameter || ''),
        processFlowMaterial: String(d.processFlowMaterial || ''),
        locationFrom: String(d.locationFrom || ''),
        locationTo: String(d.locationTo || ''),
        deviationAuto: computedAuto || (fallbackAuto === 'of from to' ? '' : fallbackAuto),
        order: toNum(d.order, i),
        customData: parseJsonSafe(d.customData, {})
      };
    });
    if (docs.length > 0) await Deviation.insertMany(docs);
    return { inserted: docs.length, idPairs };
  }

  if (type === 'causes') {
    const rawCauses = Array.isArray(body.items) ? body.items : [];
    const idPairs = [];
    const docs = rawCauses.map((c, i) => {
      const _id = new mongoose.Types.ObjectId();
      if (c.oldId) idPairs.push([String(c.oldId), String(_id)]);
      return {
        _id,
        companyCode,
        studyId,
        description: String(c.description || ''),
        categoryType: String(c.categoryType || ''),
        equipment: String(c.equipment || ''),
        instrument: String(c.instrument || ''),
        sourceReference: String(c.sourceReference || ''),
        comments: String(c.comments || ''),
        order: toNum(c.order, i),
        customData: parseJsonSafe(c.customData, {})
      };
    });
    if (docs.length > 0) await Cause.insertMany(docs);
    return { inserted: docs.length, idPairs };
  }

  if (type === 'scenarios') {
    const rawScenarios = Array.isArray(body.items) ? body.items : [];
    const nodeMap = body.nodeMap || {};
    const devMap = body.devMap || {};
    const causeMap = body.causeMap || {};
    let defaultNodeId = body.defaultNodeId || null;

    if (!defaultNodeId) {
      const existingNode = await Node.findOne({ studyId }).select('_id').lean();
      if (existingNode?._id) {
        defaultNodeId = existingNode._id;
      } else {
        const createdNode = await new Node({
          companyCode,
          studyId,
          nodeNumber: '1',
          description: 'Imported Node 1',
          order: 0
        }).save();
        defaultNodeId = createdNode._id;
      }
    }

    const idPairs = [];
    const docs = rawScenarios.map((s, i) => {
      const _id = new mongoose.Types.ObjectId();
      if (s.oldId) idPairs.push([String(s.oldId), String(_id)]);

      let resolvedNodeId = s.oldNodeId ? nodeMap[String(s.oldNodeId)] : null;
      if (!resolvedNodeId && s.nodeNumber !== undefined && s.nodeNumber !== '') {
        resolvedNodeId = nodeMap[`num:${String(s.nodeNumber)}`];
      }
      if (!resolvedNodeId) resolvedNodeId = defaultNodeId;

      const resolvedDevId = s.oldDeviationId ? devMap[String(s.oldDeviationId)] : null;
      const resolvedCauseId = s.oldCauseId ? causeMap[String(s.oldCauseId)] : null;

      const rawHistory = parseJsonSafe(s.actionHistory, []);
      const cleanHistory = Array.isArray(rawHistory)
        ? rawHistory
            .filter(h => h && typeof h === 'object' && h.field)
            .map(h => ({
              field: String(h.field),
              oldValue: String(h.oldValue || ''),
              newValue: String(h.newValue || ''),
              comment: String(h.comment || ''),
              updatedByName: String(h.updatedByName || ''),
              updatedByEmail: String(h.updatedByEmail || ''),
              updatedByRole: String(h.updatedByRole || ''),
              updatedAt: h.updatedAt ? new Date(h.updatedAt) : new Date()
            }))
        : [];

      return {
        _id,
        companyCode,
        studyId,
        nodeId: resolvedNodeId,
        ...(resolvedDevId ? { deviationId: resolvedDevId } : {}),
        ...(resolvedCauseId ? { causeId: resolvedCauseId } : {}),
        consequenceGroupId: deterministicGroupId(studyId, 'grp', s.consequenceGroupId),
        consequenceCategory: String(s.consequenceCategory || ''),
        safeguardGroupId: deterministicGroupId(studyId, 'sgrp', s.safeguardGroupId),
        consequencesImmediate: String(s.consequencesImmediate || ''),
        consequencesUltimate: String(s.consequencesUltimate || ''),
        inherentRiskS: String(s.inherentRiskS ?? ''),
        inherentRiskL: String(s.inherentRiskL ?? ''),
        inherentRiskRR: String(s.inherentRiskRR ?? ''),
        presentProtection: String(s.presentProtection || ''),
        safeguardType: ['P', 'M', ''].includes(s.safeguardType) ? s.safeguardType : '',
        mitigatedRiskS: String(s.mitigatedRiskS ?? ''),
        mitigatedRiskL: String(s.mitigatedRiskL ?? ''),
        mitigatedRiskRR: String(s.mitigatedRiskRR ?? ''),
        residualRiskS: String(s.residualRiskS ?? ''),
        residualRiskL: String(s.residualRiskL ?? ''),
        residualRiskRR: String(s.residualRiskRR ?? ''),
        additionalProtection: String(s.additionalProtection || ''),
        additionalProtectionType: ['P', 'M', ''].includes(s.additionalProtectionType) ? s.additionalProtectionType : '',
        recommendationNo: String(s.recommendationNo || ''),
        recommendationAgainst: String(s.recommendationAgainst || ''),
        recommendationGroupId: deterministicGroupId(studyId, 'rgrp', s.recommendationGroupId),
        remarks: String(s.remarks || ''),
        remarksColor: String(s.remarksColor || ''),
        status: String(s.status || ''),
        isLopa: toBool(s.isLopa),
        isBowtie: toBool(s.isBowtie),
        safeguardData: parseJsonSafe(s.safeguardData, {}),
        recommendationData: parseJsonSafe(s.recommendationData, {}),
        riskData: parseJsonSafe(s.riskData, {}),
        checklistData: parseJsonSafe(s.checklistData, {}),
        actionTrackingData: parseJsonSafe(s.actionTrackingData, {}),
        actionHistory: cleanHistory,
        lopaData: parseJsonSafe(s.lopaData, {}),
        order: toNum(s.order, i)
      };
    });

    if (docs.length > 0) await Scenario.insertMany(docs);
    return { inserted: docs.length, idPairs };
  }

  if (type === 'teamMembers') {
    const rawTeam = Array.isArray(body.items) ? body.items : [];
    const docs = rawTeam
      .filter(m => m && m.fullName && m.email)
      .map(m => ({
        companyCode,
        studyId,
        fullName: String(m.fullName).trim(),
        email: String(m.email).trim().toLowerCase(),
        phone: String(m.phone || ''),
        company: String(m.company || ''),
        role: String(m.role || 'Observer'),
        discipline: String(m.discipline || 'Process Safety'),
        attendanceDates: parseJsonSafe(m.attendanceDates, {})
      }));
    if (docs.length > 0) await TeamMember.insertMany(docs);
    return { inserted: docs.length };
  }

  if (type === 'sessions') {
    const rawSessions = Array.isArray(body.items) ? body.items : [];
    const docs = rawSessions
      .filter(s => s && s.date)
      .map(s => ({
        companyCode,
        studyId,
        date: String(s.date),
        duration: String(s.duration || ''),
        description: String(s.description || ''),
        placesUsed: String(s.placesUsed || ''),
        comment: String(s.comment || '')
      }));
    if (docs.length > 0) await Session.insertMany(docs);
    return { inserted: docs.length };
  }

  if (type === 'revisions') {
    const rawRevs = Array.isArray(body.items) ? body.items : [];
    const docs = rawRevs
      .filter(r => r && r.revision !== undefined && r.revision !== '')
      .map(r => ({
        companyCode,
        studyId,
        revision: String(r.revision),
        startDate: String(r.startDate || ''),
        endDate: String(r.endDate || ''),
        changesMade: String(r.changesMade || ''),
        changedBy: String(r.changedBy || ''),
        reviewBy: String(r.reviewBy || ''),
        approvedBy: String(r.approvedBy || ''),
        comments: String(r.comments || '')
      }));
    if (docs.length > 0) await StudyRevision.insertMany(docs);
    return { inserted: docs.length };
  }

  if (type === 'riskCriteria' && body.riskCriteria) {
    const rc = body.riskCriteria;
    await RiskCriteria.findOneAndUpdate(
      { studyId },
      {
        $set: {
          companyCode,
          studyId,
          consequenceCategories: parseJsonSafe(rc.consequenceCategories, []),
          severityLevels: parseJsonSafe(rc.severityLevels, []),
          likelihoodLevels: parseJsonSafe(rc.likelihoodLevels, []),
          matrixCells: parseJsonSafe(rc.matrixCells, []),
          riskCategories: parseJsonSafe(rc.riskCategories, [])
        }
      },
      { upsert: true, new: true }
    );
    return { inserted: 1 };
  }

  if (type === 'columnSettings') {
    const rawCols = Array.isArray(body.items) ? body.items : [];
    for (const cs of rawCols) {
      if (!cs || !cs.registryType) continue;
      const cols = parseJsonSafe(cs.columns, []);
      await ColumnSetting.findOneAndUpdate(
        { studyId, registryType: String(cs.registryType) },
        {
          $set: {
            studyId,
            registryType: String(cs.registryType),
            columns: Array.isArray(cols) ? cols : []
          }
        },
        { upsert: true, new: true }
      );
    }
    return { inserted: rawCols.length };
  }

  if (type === 'bowties') {
    const rawBowties = Array.isArray(body.items) ? body.items : [];
    const rawBarriers = Array.isArray(body.barriers) ? body.barriers : [];
    const nodeMap = body.nodeMap || {};
    const devMap = body.devMap || {};
    const scenarioMap = body.scenarioMap || {};
    const bowtieIdMap = body.bowtieIdMap || {};

    const barriersByOldBt = new Map();
    for (const b of rawBarriers) {
      if (!b) continue;
      const key = String(b.oldBowtieId || '');
      if (!barriersByOldBt.has(key)) barriersByOldBt.set(key, []);
      const pbArr = parseJsonSafe(b.pb, []);
      const tagArr = parseJsonSafe(b.pb_tag_no, []);
      const ownerArr = parseJsonSafe(b.barrier_owner, []);
      barriersByOldBt.get(key).push({
        event_name: String(b.event_name || ''),
        barrier_type: b.barrier_type === 'consequence' ? 'consequence' : 'cause',
        threat_or_consequence_name: String(b.threat_or_consequence_name || ''),
        pb: Array.isArray(pbArr) ? pbArr.map(String) : [],
        pb_tag_no: Array.isArray(tagArr) ? tagArr.map(String) : [],
        barrier_owner: Array.isArray(ownerArr) ? ownerArr.map(String) : [],
        escalation_factor: String(b.escalation_factor || ''),
        escalation_control: String(b.escalation_control || ''),
        escalation_control_owner: String(b.escalation_control_owner || ''),
        available_new: String(b.available_new || 'Available'),
        type: String(b.type || 'Engg'),
        c: toNum(b.c, 0),
        p: toNum(b.p, 0),
        r: toNum(b.r, 0),
        recommendation: String(b.recommendation || ''),
        c_rec: toNum(b.c_rec, 0),
        p_rec: toNum(b.p_rec, 0),
        r_rec: toNum(b.r_rec, 0),
        action_by: String(b.action_by || ''),
        target_completion: String(b.target_completion || ''),
        remark: String(b.remark || ''),
        status: String(b.status || 'Open'),
        phaScenarioId: b.oldPhaScenarioId ? scenarioMap[String(b.oldPhaScenarioId)] || null : null,
        phaSafeguardKey: String(b.phaSafeguardKey || '')
      });
    }

    const docs = rawBowties.map(bt => {
      const oldBtId = String(bt.oldId || '');
      const _id = (oldBtId && bowtieIdMap[oldBtId]) || new mongoose.Types.ObjectId();
      const barriers = barriersByOldBt.get(oldBtId) || parseJsonSafe(bt.barriers, []);
      const remappedGroupIds = (parseJsonSafe(bt.consequenceGroupIds, []) || [])
        .map(gid => deterministicGroupId(studyId, 'grp', gid))
        .filter(Boolean);
      const oldMergedFrom = parseJsonSafe(bt.mergedFromIds, []);
      const remappedMergedIds = Array.isArray(oldMergedFrom)
        ? oldMergedFrom.map(id => bowtieIdMap[String(id)]).filter(Boolean)
        : [];

      return {
        _id,
        studyId,
        scenarioId: bt.oldScenarioId ? scenarioMap[String(bt.oldScenarioId)] || null : null,
        consequenceGroupId: deterministicGroupId(studyId, 'grp', bt.consequenceGroupId),
        consequenceGroupIds: remappedGroupIds,
        isFromPha: toBool(bt.isFromPha),
        isMerged: toBool(bt.isMerged),
        mergedFromIds: remappedMergedIds,
        defaultThreatName: String(bt.defaultThreatName || ''),
        defaultThreatNames: Array.isArray(parseJsonSafe(bt.defaultThreatNames, [])) ? parseJsonSafe(bt.defaultThreatNames, []) : [],
        defaultConsequenceName: String(bt.defaultConsequenceName || ''),
        defaultConsequenceNames: Array.isArray(parseJsonSafe(bt.defaultConsequenceNames, [])) ? parseJsonSafe(bt.defaultConsequenceNames, []) : [],
        unclassifiedSafeguardCount: toNum(bt.unclassifiedSafeguardCount, 0),
        nodeId: bt.oldNodeId ? nodeMap[String(bt.oldNodeId)] || null : null,
        deviationId: bt.oldDeviationId ? devMap[String(bt.oldDeviationId)] || null : null,
        eventName: String(bt.eventName || 'Top Event').trim() || 'Top Event',
        section: String(bt.section || ''),
        hazardDescription: String(bt.hazardDescription || ''),
        riskRating: toNum(bt.riskRating, 0),
        barriers: Array.isArray(barriers) ? barriers : []
      };
    });

    if (docs.length > 0) await BowTie.insertMany(docs);
    return { inserted: docs.length };
  }

  return { inserted: 0 };
}

module.exports = {
  toPlainObject,
  exportStudyBackupData,
  importStudyBackupData,
  initChunkedStudyImport,
  importBackupChunk,
  deleteStudyCascade
};
