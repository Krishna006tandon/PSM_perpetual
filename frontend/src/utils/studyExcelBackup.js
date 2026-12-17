import * as XLSX from 'xlsx';
import { getApiUrl } from './apiConfig';

const API_BASE = getApiUrl();

const safeStringify = (val) => {
  if (val === undefined || val === null) return '';
  if (typeof val === 'string') return val;
  try {
    return JSON.stringify(val);
  } catch (e) {
    return '';
  }
};

export async function downloadStudyExcelBackup(studyId, studyName, token) {
  const res = await fetch(`${API_BASE}/api/studies/${studyId}/backup-export`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Export failed (HTTP ${res.status})`);
  }

  const data = await res.json();
  const wb = XLSX.utils.book_new();
  const study = data.study || {};

  // 1. Study_Meta
  const metaRows = [{
    backupVersion: data.backupVersion || '2.0',
    exportedAt: data.exportedAt || new Date().toISOString(),
    studyName: study.studyName || '',
    studyCoordinator: study.studyCoordinator || '',
    contactInfo: study.contactInfo || '',
    facility: study.facility || '',
    owner: study.owner || '',
    plantUnit: study.plantUnit || '',
    projectName: study.projectName || '',
    clientName: study.clientName || '',
    facilitator: study.facilitator || '',
    siteLocation: study.siteLocation || '',
    businessUnit: study.businessUnit || '',
    phaType: study.phaType || 'HAZOP',
    studyStatus: study.studyStatus || 'Planned',
    scope: study.scope || '',
    objective: study.objective || '',
    executiveSummary: study.executiveSummary || '',
    assumptions: safeStringify(study.assumptions || []),
    meetingDates: safeStringify(study.meetingDates || []),
    momData: safeStringify(study.momData || {})
  }];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(metaRows), 'Study_Meta');

  // 2. Nodes
  const nodeRows = (data.nodes || []).map(n => ({
    oldId: String(n._id || ''),
    nodeNumber: n.nodeNumber || '',
    description: n.description || '',
    intention: n.intention || '',
    boundary: n.boundary || '',
    eqCount: n.eqCount || '',
    order: n.order ?? 0,
    equipments: safeStringify(n.equipments || []),
    customData: safeStringify(n.customData || {})
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(nodeRows.length ? nodeRows : [{ oldId: '', nodeNumber: '', description: '' }]),
    'Nodes'
  );

  // Build quick nodeNumber lookup for human readability in Scenarios sheet
  const nodeNumberById = new Map();
  (data.nodes || []).forEach(n => nodeNumberById.set(String(n._id), n.nodeNumber || ''));

  // 3. Deviations
  const devRows = (data.deviations || []).map(d => ({
    oldId: String(d._id || ''),
    guidewords: d.guidewords || '',
    parameter: d.parameter || '',
    processFlowMaterial: d.processFlowMaterial || '',
    locationFrom: d.locationFrom || '',
    locationTo: d.locationTo || '',
    deviationAuto: d.deviationAuto || '',
    order: d.order ?? 0,
    customData: safeStringify(d.customData || {})
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(devRows.length ? devRows : [{ oldId: '', deviationAuto: '' }]),
    'Deviations'
  );

  // 4. Causes
  const causeRows = (data.causes || []).map(c => ({
    oldId: String(c._id || ''),
    description: c.description || '',
    categoryType: c.categoryType || '',
    equipment: c.equipment || '',
    instrument: c.instrument || '',
    sourceReference: c.sourceReference || '',
    comments: c.comments || '',
    order: c.order ?? 0,
    customData: safeStringify(c.customData || {})
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(causeRows.length ? causeRows : [{ oldId: '', description: '' }]),
    'Causes'
  );

  // 5. Scenarios_PHA_LOPA
  const scenarioRows = (data.scenarios || []).map(s => ({
    oldId: String(s._id || ''),
    oldNodeId: String(s.nodeId || ''),
    nodeNumber: nodeNumberById.get(String(s.nodeId || '')) || '',
    oldDeviationId: String(s.deviationId || ''),
    oldCauseId: String(s.causeId || ''),
    consequenceGroupId: s.consequenceGroupId || '',
    consequenceCategory: s.consequenceCategory || '',
    safeguardGroupId: s.safeguardGroupId || '',
    consequencesImmediate: s.consequencesImmediate || '',
    consequencesUltimate: s.consequencesUltimate || '',
    inherentRiskS: s.inherentRiskS || '',
    inherentRiskL: s.inherentRiskL || '',
    inherentRiskRR: s.inherentRiskRR || '',
    presentProtection: s.presentProtection || '',
    safeguardType: s.safeguardType || '',
    mitigatedRiskS: s.mitigatedRiskS || '',
    mitigatedRiskL: s.mitigatedRiskL || '',
    mitigatedRiskRR: s.mitigatedRiskRR || '',
    residualRiskS: s.residualRiskS || '',
    residualRiskL: s.residualRiskL || '',
    residualRiskRR: s.residualRiskRR || '',
    additionalProtection: s.additionalProtection || '',
    additionalProtectionType: s.additionalProtectionType || '',
    recommendationNo: s.recommendationNo || '',
    recommendationAgainst: s.recommendationAgainst || '',
    recommendationGroupId: s.recommendationGroupId || '',
    remarks: s.remarks || '',
    remarksColor: s.remarksColor || '',
    status: s.status || '',
    isLopa: Boolean(s.isLopa),
    isBowtie: Boolean(s.isBowtie),
    order: s.order ?? 0,
    safeguardData: safeStringify(s.safeguardData || {}),
    recommendationData: safeStringify(s.recommendationData || {}),
    riskData: safeStringify(s.riskData || {}),
    checklistData: safeStringify(s.checklistData || {}),
    actionTrackingData: safeStringify(s.actionTrackingData || {}),
    actionHistory: safeStringify(s.actionHistory || []),
    lopaData: safeStringify(s.lopaData || {})
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(scenarioRows.length ? scenarioRows : [{ oldId: '', consequencesImmediate: '' }]),
    'Scenarios_PHA_LOPA'
  );

  // 6. Team_Members
  const teamRows = (data.teamMembers || []).map(m => ({
    fullName: m.fullName || '',
    email: m.email || '',
    phone: m.phone || '',
    company: m.company || '',
    role: m.role || 'Observer',
    discipline: m.discipline || 'Process Safety',
    attendanceDates: safeStringify(m.attendanceDates || {})
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(teamRows.length ? teamRows : [{ fullName: '', email: '' }]),
    'Team_Members'
  );

  // 7. Sessions
  const sessionRows = (data.sessions || []).map(s => ({
    date: s.date || '',
    duration: s.duration || '',
    description: s.description || '',
    placesUsed: s.placesUsed || '',
    comment: s.comment || ''
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(sessionRows.length ? sessionRows : [{ date: '' }]),
    'Sessions'
  );

  // 8. Revisions
  const revRows = (data.revisions || []).map(r => ({
    revision: r.revision || '',
    startDate: r.startDate || '',
    endDate: r.endDate || '',
    changesMade: r.changesMade || '',
    changedBy: r.changedBy || '',
    reviewBy: r.reviewBy || '',
    approvedBy: r.approvedBy || '',
    comments: r.comments || ''
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(revRows.length ? revRows : [{ revision: '' }]),
    'Revisions'
  );

  // 9. Parking_Checklist
  const parkingRows = (study.parkingChecklist || []).map((p, idx) => ({
    order: p.order ?? idx,
    quickNotes: p.quickNotes || '',
    customData: safeStringify(p.customData || {})
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(parkingRows.length ? parkingRows : [{ order: 0, quickNotes: '' }]),
    'Parking_Checklist'
  );

  // 10. Risk_Criteria
  const rc = data.riskCriteria;
  const rcRows = rc
    ? [{
        consequenceCategories: safeStringify(rc.consequenceCategories || []),
        severityLevels: safeStringify(rc.severityLevels || []),
        likelihoodLevels: safeStringify(rc.likelihoodLevels || []),
        matrixCells: safeStringify(rc.matrixCells || []),
        riskCategories: safeStringify(rc.riskCategories || [])
      }]
    : [{ consequenceCategories: '' }];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rcRows), 'Risk_Criteria');

  // 11. Column_Settings
  const colRows = (data.columnSettings || []).map(cs => ({
    registryType: cs.registryType || '',
    columns: safeStringify(cs.columns || [])
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(colRows.length ? colRows : [{ registryType: '' }]),
    'Column_Settings'
  );

  // 12. BowTies + BowTie_Barriers
  const bowtieRows = (data.bowties || []).map(bt => ({
    oldId: String(bt._id || ''),
    oldScenarioId: String(bt.scenarioId || ''),
    consequenceGroupId: bt.consequenceGroupId || '',
    consequenceGroupIds: safeStringify(bt.consequenceGroupIds || []),
    isFromPha: Boolean(bt.isFromPha),
    isMerged: Boolean(bt.isMerged),
    mergedFromIds: safeStringify(bt.mergedFromIds || []),
    defaultThreatName: bt.defaultThreatName || '',
    defaultThreatNames: safeStringify(bt.defaultThreatNames || []),
    defaultConsequenceName: bt.defaultConsequenceName || '',
    defaultConsequenceNames: safeStringify(bt.defaultConsequenceNames || []),
    unclassifiedSafeguardCount: bt.unclassifiedSafeguardCount ?? 0,
    oldNodeId: String(bt.nodeId || ''),
    oldDeviationId: String(bt.deviationId || ''),
    eventName: bt.eventName || '',
    section: bt.section || '',
    hazardDescription: bt.hazardDescription || '',
    riskRating: bt.riskRating ?? 0
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(bowtieRows.length ? bowtieRows : [{ oldId: '', eventName: '' }]),
    'BowTies'
  );

  const barrierRows = [];
  (data.bowties || []).forEach(bt => {
    (bt.barriers || []).forEach(b => {
      barrierRows.push({
        oldBowtieId: String(bt._id || ''),
        event_name: b.event_name || bt.eventName || '',
        barrier_type: b.barrier_type || 'cause',
        threat_or_consequence_name: b.threat_or_consequence_name || '',
        pb: safeStringify(b.pb || []),
        pb_tag_no: safeStringify(b.pb_tag_no || []),
        barrier_owner: safeStringify(b.barrier_owner || []),
        escalation_factor: b.escalation_factor || '',
        escalation_control: b.escalation_control || '',
        escalation_control_owner: b.escalation_control_owner || '',
        available_new: b.available_new || 'Available',
        type: b.type || 'Engg',
        c: b.c ?? 0,
        p: b.p ?? 0,
        r: b.r ?? 0,
        recommendation: b.recommendation || '',
        c_rec: b.c_rec ?? 0,
        p_rec: b.p_rec ?? 0,
        r_rec: b.r_rec ?? 0,
        action_by: b.action_by || '',
        target_completion: b.target_completion || '',
        remark: b.remark || '',
        status: b.status || 'Open',
        oldPhaScenarioId: String(b.phaScenarioId || ''),
        phaSafeguardKey: b.phaSafeguardKey || ''
      });
    });
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(barrierRows.length ? barrierRows : [{ oldBowtieId: '', barrier_type: '' }]),
    'BowTie_Barriers'
  );

  const safeFile = (studyName || study.studyName || 'Study').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const dateStamp = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `${safeFile}_Backup_${dateStamp}.xlsx`);
}

export function isFullBackupWorkbook(workbook) {
  const names = workbook?.SheetNames || [];
  return names.includes('Study_Meta') && names.includes('Nodes');
}

const readSheetRows = (workbook, name) => {
  const sheet = workbook.Sheets[name];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
};

export function parseStudyBackupWorkbook(workbook) {
  const metaRows = readSheetRows(workbook, 'Study_Meta');
  const studyMeta = metaRows[0] || {};

  const nodes = readSheetRows(workbook, 'Nodes').filter(r => r.oldId || r.description || r.nodeNumber);
  const deviations = readSheetRows(workbook, 'Deviations').filter(r => r.oldId || r.deviationAuto || r.parameter || r.guidewords);
  const causes = readSheetRows(workbook, 'Causes').filter(r => r.oldId || r.description);
  const scenarios = readSheetRows(workbook, 'Scenarios_PHA_LOPA').filter(r => r.oldId || r.oldNodeId || r.consequencesImmediate || r.presentProtection || r.additionalProtection);
  const teamMembers = readSheetRows(workbook, 'Team_Members').filter(r => r.fullName && r.email);
  const sessions = readSheetRows(workbook, 'Sessions').filter(r => r.date);
  const revisions = readSheetRows(workbook, 'Revisions').filter(r => r.revision !== '');
  const parkingChecklist = readSheetRows(workbook, 'Parking_Checklist').filter(r => r.quickNotes || r.customData);
  const riskRows = readSheetRows(workbook, 'Risk_Criteria');
  const riskCriteria = riskRows[0] && riskRows[0].severityLevels ? riskRows[0] : null;
  const columnSettings = readSheetRows(workbook, 'Column_Settings').filter(r => r.registryType);
  const bowties = readSheetRows(workbook, 'BowTies').filter(r => r.oldId || r.eventName);
  const bowtieBarriers = readSheetRows(workbook, 'BowTie_Barriers').filter(r => r.oldBowtieId && r.barrier_type);

  return {
    studyMeta,
    nodes,
    deviations,
    causes,
    scenarios,
    teamMembers,
    sessions,
    revisions,
    parkingChecklist,
    riskCriteria,
    columnSettings,
    bowties,
    bowtieBarriers
  };
}

const chunkByByteSize = (items, maxBytes = 50000) => {
  if (!Array.isArray(items) || items.length === 0) return [];
  const chunks = [];
  let current = [];
  let currentBytes = 2; // '[]'

  for (const item of items) {
    const itemSize = JSON.stringify(item).length + 1;
    if (current.length > 0 && currentBytes + itemSize > maxBytes) {
      chunks.push(current);
      current = [item];
      currentBytes = 2 + itemSize;
    } else {
      current.push(item);
      currentBytes += itemSize;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
};

const pickMapSubset = (fullMap, keys) => {
  const out = {};
  for (const k of keys) {
    if (k !== undefined && k !== null && k !== '') {
      const sk = String(k);
      if (fullMap[sk] !== undefined) out[sk] = fullMap[sk];
    }
  }
  return out;
};

export async function importStudyBackupChunked(backupPayload, token) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  // 1. Init Study + Parking Checklist (and pre-allocate BowTie IDs)
  const bowtieOldIds = (backupPayload.bowties || []).map(b => b.oldId).filter(Boolean);
  const initRes = await fetch(`${API_BASE}/api/studies/import-backup/init`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      studyMeta: backupPayload.studyMeta || {},
      parkingChecklist: backupPayload.parkingChecklist || [],
      bowtieOldIds
    })
  });
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok || !initData.study?._id) {
    throw new Error(initData.message || `Failed to initialize study import (HTTP ${initRes.status})`);
  }

  const studyId = initData.study._id;
  const bowtieIdMap = initData.bowtieIdMap || {};
  const nodeMap = {};
  const devMap = {};
  const causeMap = {};
  const scenarioMap = {};
  let defaultNodeId = null;

  const sendChunk = async (bodyObj) => {
    const res = await fetch(`${API_BASE}/api/studies/import-backup/${studyId}/chunk`, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `Import chunk failed (HTTP ${res.status})`);
    }
    return data;
  };

  try {
    // 2. Nodes
    for (const chunk of chunkByByteSize(backupPayload.nodes || [])) {
      const res = await sendChunk({ type: 'nodes', items: chunk });
      if (!defaultNodeId && res.firstId) defaultNodeId = res.firstId;
      (res.idPairs || []).forEach(([k, v]) => {
        nodeMap[k] = v;
      });
    }

    // 3. Deviations
    for (const chunk of chunkByByteSize(backupPayload.deviations || [])) {
      const res = await sendChunk({ type: 'deviations', items: chunk });
      (res.idPairs || []).forEach(([k, v]) => {
        devMap[k] = v;
      });
    }

    // 4. Causes
    for (const chunk of chunkByByteSize(backupPayload.causes || [])) {
      const res = await sendChunk({ type: 'causes', items: chunk });
      (res.idPairs || []).forEach(([k, v]) => {
        causeMap[k] = v;
      });
    }

    // 5. Scenarios
    let scenarioCount = 0;
    for (const chunk of chunkByByteSize(backupPayload.scenarios || [], 45000)) {
      const nodeKeys = new Set();
      const devKeys = [];
      const causeKeys = [];
      chunk.forEach(s => {
        if (s.oldNodeId) nodeKeys.add(String(s.oldNodeId));
        if (s.nodeNumber !== undefined && s.nodeNumber !== '') nodeKeys.add(`num:${String(s.nodeNumber)}`);
        if (s.oldDeviationId) devKeys.push(String(s.oldDeviationId));
        if (s.oldCauseId) causeKeys.push(String(s.oldCauseId));
      });

      const res = await sendChunk({
        type: 'scenarios',
        items: chunk,
        defaultNodeId,
        nodeMap: pickMapSubset(nodeMap, Array.from(nodeKeys)),
        devMap: pickMapSubset(devMap, devKeys),
        causeMap: pickMapSubset(causeMap, causeKeys)
      });
      scenarioCount += res.inserted || chunk.length;
      (res.idPairs || []).forEach(([k, v]) => {
        scenarioMap[k] = v;
      });
    }

    // 6. Team Members, Sessions, Revisions, Risk Criteria, Column Settings
    for (const chunk of chunkByByteSize(backupPayload.teamMembers || [])) {
      await sendChunk({ type: 'teamMembers', items: chunk });
    }
    for (const chunk of chunkByByteSize(backupPayload.sessions || [])) {
      await sendChunk({ type: 'sessions', items: chunk });
    }
    for (const chunk of chunkByByteSize(backupPayload.revisions || [])) {
      await sendChunk({ type: 'revisions', items: chunk });
    }
    if (backupPayload.riskCriteria) {
      await sendChunk({ type: 'riskCriteria', riskCriteria: backupPayload.riskCriteria });
    }
    for (const chunk of chunkByByteSize(backupPayload.columnSettings || [])) {
      await sendChunk({ type: 'columnSettings', items: chunk });
    }

    // 7. BowTies + Barriers (send each BowTie with its barriers in <= 50KB chunks)
    const barriersByBt = new Map();
    (backupPayload.bowtieBarriers || []).forEach(b => {
      const k = String(b.oldBowtieId || '');
      if (!barriersByBt.has(k)) barriersByBt.set(k, []);
      barriersByBt.get(k).push(b);
    });

    const btList = backupPayload.bowties || [];
    for (let i = 0; i < btList.length; i++) {
      const bt = btList[i];
      const btBarriers = barriersByBt.get(String(bt.oldId || '')) || [];
      const scKeys = btBarriers.map(b => b.oldPhaScenarioId).filter(Boolean);
      if (bt.oldScenarioId) scKeys.push(String(bt.oldScenarioId));
      const mergedKeys = [];
      try {
        const parsedMerged = typeof bt.mergedFromIds === 'string' ? JSON.parse(bt.mergedFromIds) : (bt.mergedFromIds || []);
        if (Array.isArray(parsedMerged)) mergedKeys.push(...parsedMerged.map(String));
      } catch (e) {}
      if (bt.oldId) mergedKeys.push(String(bt.oldId));

      await sendChunk({
        type: 'bowties',
        items: [bt],
        barriers: btBarriers,
        nodeMap: pickMapSubset(nodeMap, [bt.oldNodeId]),
        devMap: pickMapSubset(devMap, [bt.oldDeviationId]),
        scenarioMap: pickMapSubset(scenarioMap, scKeys),
        bowtieIdMap: pickMapSubset(bowtieIdMap, mergedKeys)
      });
    }

    return {
      study: initData.study,
      counts: {
        nodes: (backupPayload.nodes || []).length,
        deviations: (backupPayload.deviations || []).length,
        causes: (backupPayload.causes || []).length,
        scenarios: scenarioCount,
        bowties: btList.length,
        teamMembers: (backupPayload.teamMembers || []).length
      }
    };
  } catch (err) {
    // Roll back partial study if chunked import fails midway
    await fetch(`${API_BASE}/api/studies/${studyId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    }).catch(() => {});
    throw err;
  }
}
