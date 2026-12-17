const BowTie = require('../models/BowTie');
const Scenario = require('../models/Scenario');

function collectUniqueBranchNames(...sources) {
  const result = [];
  const seenLower = new Set();

  const addOne = (val) => {
    if (Array.isArray(val)) {
      val.forEach(addOne);
      return;
    }
    const trimmed = String(val || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seenLower.has(key)) return;
    seenLower.add(key);
    result.push(trimmed);
  };

  sources.forEach(addOne);
  return result;
}

/**
 * Builds normalized BowTie metadata and barriers from a group of PHA Scenarios
 * belonging to the same consequence group.
 *
 * Mapping rules:
 *  - Immediate Consequence -> BowTie Top Event (center)
 *  - Cause                 -> Left side Threat/Cause
 *  - Ultimate Consequence  -> Right side Consequence
 *  - Preventive ('P')      -> Cause Barriers (Cause -> Immediate Consequence)
 *  - Mitigative ('M')      -> Consequence Barriers (Immediate Consequence -> Ultimate Consequence)
 */
function buildPhaBowtiePayload(groupScenarios, customEventName = '') {
  if (!groupScenarios || groupScenarios.length === 0) return null;

  const firstSc = groupScenarios[0];
  const immCons = (firstSc.consequencesImmediate || '').trim();
  const ultCons = (firstSc.consequencesUltimate || '').trim();
  const devAuto = (firstSc.deviationId?.deviationAuto || '').trim();
  const causeName = (firstSc.causeId?.description || '').trim() || firstSc.causeId?.categoryType || 'Identified Cause';

  const eventName = (customEventName && customEventName.trim())
    || immCons
    || ultCons
    || devAuto
    || 'Top Event';

  const ultimateConsName = ultCons || immCons || 'Ultimate Consequence';

  const defaultThreatNames = collectUniqueBranchNames(
    groupScenarios.map(sc => (sc.causeId?.description || '').trim() || sc.causeId?.categoryType || ''),
    causeName
  );
  const defaultConsequenceNames = collectUniqueBranchNames(
    groupScenarios.map(sc => (sc.consequencesUltimate || '').trim() || (sc.consequencesImmediate || '').trim()),
    ultimateConsName
  );

  const node = firstSc.nodeId;
  let section = '';
  if (node) {
    if (node.nodeNumber && node.description) {
      section = `Node ${node.nodeNumber} - ${node.description}`;
    } else if (node.nodeNumber) {
      section = `Node ${node.nodeNumber}`;
    } else if (node.description) {
      section = node.description;
    }
  }

  const hazardParts = [];
  if (devAuto) hazardParts.push(`Deviation: ${devAuto}`);
  if (defaultThreatNames.length > 0) hazardParts.push(`Cause: ${defaultThreatNames.join('; ')}`);
  const explicitUltList = collectUniqueBranchNames(groupScenarios.map(sc => (sc.consequencesUltimate || '').trim()));
  if (explicitUltList.length > 0) {
    hazardParts.push(`Ultimate Consequence: ${explicitUltList.join('; ')}`);
  }
  const hazardDescription = hazardParts.join(' | ');

  const riskRating = Number(firstSc.inherentRiskRR) || Number(firstSc.mitigatedRiskRR) || 0;

  // Deduplicate safeguards within the consequence group by safeguardGroupId (or scenario _id)
  const safeGroupMap = new Map();
  const recGroupMap = new Map();
  for (const sc of groupScenarios) {
    const scCauseName = (sc.causeId?.description || '').trim() || sc.causeId?.categoryType || causeName;
    const scUltConsName = (sc.consequencesUltimate || '').trim() || (sc.consequencesImmediate || '').trim() || ultimateConsName;

    const safeKey = sc.safeguardGroupId || String(sc._id);
    if (!safeGroupMap.has(safeKey)) {
      safeGroupMap.set(safeKey, {
        safeKey,
        scenarioId: sc._id,
        causeName: scCauseName,
        ultimateConsName: scUltConsName,
        presentProtection: (sc.presentProtection || '').trim(),
        safeguardType: sc.safeguardType || '',
        recommendations: [],
        inherentS: Number(sc.inherentRiskS) || 3,
        inherentL: Number(sc.inherentRiskL) || 2,
        inherentRR: Number(sc.inherentRiskRR) || 6,
        mitigatedS: Number(sc.mitigatedRiskS) || 2,
        mitigatedL: Number(sc.mitigatedRiskL) || 1,
        mitigatedRR: Number(sc.mitigatedRiskRR) || 2,
        residualS: Number(sc.residualRiskS) || 2,
        residualL: Number(sc.residualRiskL) || 1,
        residualRR: Number(sc.residualRiskRR) || 2
      });
    }
    const entry = safeGroupMap.get(safeKey);
    if (!entry.presentProtection && (sc.presentProtection || '').trim()) {
      entry.presentProtection = sc.presentProtection.trim();
    }
    if (!entry.safeguardType && sc.safeguardType) {
      entry.safeguardType = sc.safeguardType;
    }
    const recText = (sc.additionalProtection || '').trim();
    if (recText && !entry.recommendations.includes(recText)) {
      entry.recommendations.push(recText);
    }

    const recKey = sc.recommendationGroupId
      ? String(sc.recommendationGroupId)
      : (recText ? 'text:' + recText.toLowerCase() : String(sc._id));
    if (!recGroupMap.has(recKey)) {
      recGroupMap.set(recKey, {
        recKey,
        scenarioId: sc._id,
        causeName: scCauseName,
        ultimateConsName: scUltConsName,
        additionalProtection: recText,
        additionalProtectionType: sc.additionalProtectionType || '',
        mitigatedS: Number(sc.mitigatedRiskS) || 2,
        mitigatedL: Number(sc.mitigatedRiskL) || 1,
        mitigatedRR: Number(sc.mitigatedRiskRR) || 2,
        residualS: Number(sc.residualRiskS) || 2,
        residualL: Number(sc.residualRiskL) || 1,
        residualRR: Number(sc.residualRiskRR) || 2
      });
    }
    const recEntry = recGroupMap.get(recKey);
    if (!recEntry.additionalProtection && recText) {
      recEntry.additionalProtection = recText;
    }
    if (!recEntry.additionalProtectionType && sc.additionalProtectionType) {
      recEntry.additionalProtectionType = sc.additionalProtectionType;
    }
  }

  const barriers = [];
  let unclassifiedSafeguardCount = 0;

  for (const entry of safeGroupMap.values()) {
    if (!entry.presentProtection) continue;

    if (entry.safeguardType !== 'P' && entry.safeguardType !== 'M') {
      unclassifiedSafeguardCount++;
      continue;
    }

    const isPreventive = entry.safeguardType === 'P';
    barriers.push({
      event_name: eventName,
      barrier_type: isPreventive ? 'cause' : 'consequence',
      threat_or_consequence_name: isPreventive ? entry.causeName : entry.ultimateConsName,
      pb: [entry.presentProtection],
      pb_tag_no: [],
      barrier_owner: [],
      escalation_factor: '',
      escalation_control: '',
      escalation_control_owner: '',
      available_new: 'Available',
      type: 'Engg',
      c: isPreventive ? entry.inherentS : entry.mitigatedS,
      p: isPreventive ? entry.inherentL : entry.mitigatedL,
      r: isPreventive ? entry.inherentRR : entry.mitigatedRR,
      recommendation: entry.recommendations.join(' | '),
      c_rec: isPreventive ? entry.mitigatedS : entry.residualS,
      p_rec: isPreventive ? entry.mitigatedL : entry.residualL,
      r_rec: isPreventive ? entry.mitigatedRR : entry.residualRR,
      phaScenarioId: entry.scenarioId,
      phaSafeguardKey: entry.safeKey
    });
  }

  for (const recEntry of recGroupMap.values()) {
    if (!recEntry.additionalProtection) continue;

    if (recEntry.additionalProtectionType !== 'P' && recEntry.additionalProtectionType !== 'M') {
      unclassifiedSafeguardCount++;
      continue;
    }

    const isPreventive = recEntry.additionalProtectionType === 'P';
    barriers.push({
      event_name: eventName,
      barrier_type: isPreventive ? 'cause' : 'consequence',
      threat_or_consequence_name: isPreventive ? recEntry.causeName : recEntry.ultimateConsName,
      pb: [recEntry.additionalProtection],
      pb_tag_no: [],
      barrier_owner: [],
      escalation_factor: '',
      escalation_control: '',
      escalation_control_owner: '',
      available_new: 'New',
      type: 'Engg',
      c: recEntry.mitigatedS,
      p: recEntry.mitigatedL,
      r: recEntry.mitigatedRR,
      recommendation: recEntry.additionalProtection,
      c_rec: recEntry.residualS,
      p_rec: recEntry.residualL,
      r_rec: recEntry.residualRR,
      phaScenarioId: recEntry.scenarioId,
      phaSafeguardKey: 'rec:' + recEntry.recKey
    });
  }

  return {
    scenarioId: firstSc._id,
    nodeId: firstSc.nodeId?._id || firstSc.nodeId || null,
    deviationId: firstSc.deviationId?._id || firstSc.deviationId || null,
    eventName,
    section,
    hazardDescription,
    riskRating,
    defaultThreatName: defaultThreatNames[0] || causeName,
    defaultThreatNames,
    defaultConsequenceName: defaultConsequenceNames[0] || ultimateConsName,
    defaultConsequenceNames,
    unclassifiedSafeguardCount,
    barriers
  };
}

/**
 * Synchronizes all BowTie records linked to PHA scenarios (`isBowtie: true`)
 * for a given study while preserving manual BowTie enrichments and standalone BowTies.
 */
async function syncBowTiesFromPHA(studyId) {
  if (!studyId) return;

  const flaggedScenarios = await Scenario.find({ studyId, isBowtie: true })
    .populate('nodeId', 'nodeNumber description')
    .populate('deviationId', 'deviationAuto parameter')
    .populate('causeId', 'description categoryType')
    .sort({ order: 1, createdAt: 1 });

  // Group scenarios by consequenceGroupId (fallback to scenario _id for ungrouped rows)
  const groupMap = new Map();
  for (const sc of flaggedScenarios) {
    const groupKey = sc.consequenceGroupId && String(sc.consequenceGroupId).trim() !== ''
      ? String(sc.consequenceGroupId)
      : String(sc._id);
    if (!groupMap.has(groupKey)) groupMap.set(groupKey, []);
    groupMap.get(groupKey).push(sc);
  }

  const existingPhaBowties = await BowTie.find({ studyId, isFromPha: true, isMerged: { $ne: true } });
  const matchedBowtieIds = new Set();

  for (const [groupKey, groupScenarios] of groupMap.entries()) {
    const payload = buildPhaBowtiePayload(groupScenarios);
    if (!payload) continue;

    const scenarioIdSet = new Set(groupScenarios.map(s => String(s._id)));

    // Find matching existing BowTie by consequenceGroupId or by scenarioId
    const existing = existingPhaBowties.find(bt =>
      !matchedBowtieIds.has(String(bt._id)) && (
        (bt.consequenceGroupId && bt.consequenceGroupId === groupKey) ||
        (bt.scenarioId && scenarioIdSet.has(String(bt.scenarioId)))
      )
    );

    if (existing) {
      matchedBowtieIds.add(String(existing._id));

      // Preserve BowTie-side enrichments on matched PHA barriers and keep any manual barriers
      const existingBarriers = existing.barriers || [];
      const manualBarriers = existingBarriers.filter(b => !b.phaSafeguardKey && !b.phaScenarioId);

      const mergedPhaBarriers = payload.barriers.map(pbItem => {
        const isRecBarrier = String(pbItem.phaSafeguardKey || '').startsWith('rec:');
        const match = existingBarriers.find(b => {
          if (b.phaSafeguardKey && pbItem.phaSafeguardKey) {
            return b.phaSafeguardKey === pbItem.phaSafeguardKey;
          }
          return !isRecBarrier && b.phaScenarioId && String(b.phaScenarioId) === String(pbItem.phaScenarioId);
        });
        if (!match) return pbItem;

        const baseObj = match.toObject ? match.toObject() : { ...match };
        return {
          ...baseObj,
          event_name: payload.eventName,
          barrier_type: pbItem.barrier_type,
          threat_or_consequence_name: pbItem.threat_or_consequence_name,
          pb: pbItem.pb,
          recommendation: pbItem.recommendation || baseObj.recommendation || '',
          phaScenarioId: pbItem.phaScenarioId,
          phaSafeguardKey: pbItem.phaSafeguardKey
        };
      });

      existing.scenarioId = payload.scenarioId;
      existing.nodeId = payload.nodeId;
      existing.deviationId = payload.deviationId;
      existing.consequenceGroupId = groupKey;
      existing.isFromPha = true;
      existing.eventName = payload.eventName;
      existing.section = payload.section;
      existing.hazardDescription = payload.hazardDescription;
      existing.riskRating = payload.riskRating;
      existing.defaultThreatName = payload.defaultThreatName;
      existing.defaultThreatNames = payload.defaultThreatNames;
      existing.defaultConsequenceName = payload.defaultConsequenceName;
      existing.defaultConsequenceNames = payload.defaultConsequenceNames;
      existing.unclassifiedSafeguardCount = payload.unclassifiedSafeguardCount;
      existing.barriers = [...mergedPhaBarriers, ...manualBarriers];

      await existing.save();
    } else {
      const created = new BowTie({
        studyId,
        scenarioId: payload.scenarioId,
        nodeId: payload.nodeId,
        deviationId: payload.deviationId,
        consequenceGroupId: groupKey,
        isFromPha: true,
        eventName: payload.eventName,
        section: payload.section,
        hazardDescription: payload.hazardDescription,
        riskRating: payload.riskRating,
        defaultThreatName: payload.defaultThreatName,
        defaultThreatNames: payload.defaultThreatNames,
        defaultConsequenceName: payload.defaultConsequenceName,
        defaultConsequenceNames: payload.defaultConsequenceNames,
        unclassifiedSafeguardCount: payload.unclassifiedSafeguardCount,
        barriers: payload.barriers
      });
      await created.save();
      matchedBowtieIds.add(String(created._id));
    }
  }

  // Remove any PHA-linked BowTies whose scenarios were unticked from BowTie
  const staleIds = existingPhaBowties
    .filter(bt => !matchedBowtieIds.has(String(bt._id)))
    .map(bt => bt._id);

  if (staleIds.length > 0) {
    await BowTie.deleteMany({ _id: { $in: staleIds } });
  }
}

/**
 * Combines barriers and metadata from multiple BowTies or PHA Scenario groups
 * into a single Merged BowTie payload while preserving distinct Threat & Consequence branches.
 */
function buildMergedBowtiePayload({
  sourceBowties = [],
  phaGroupPayloads = [],
  eventName,
  section,
  hazardDescription,
  riskRating
}) {
  const cleanEventName = String(eventName || '').trim() || 'Merged Top Event';
  const combinedBarriers = [];
  const seenBarrierKeys = new Set();
  const consGroupSet = new Set();
  const mergedFromIds = [];
  const sections = [];
  const hazards = [];
  const threatNamePool = [];
  const consequenceNamePool = [];
  let maxRisk = 0;
  let totalUnclassified = 0;
  let firstNodeId = null;
  let firstDeviationId = null;
  let firstScenarioId = null;

  const pushBarrierDeduped = (bObj, fallbackThreat, fallbackCons) => {
    const type = bObj.barrier_type === 'consequence' ? 'consequence' : 'cause';
    const branchName =
      (bObj.threat_or_consequence_name && bObj.threat_or_consequence_name.trim()) ||
      (type === 'cause' ? fallbackThreat : fallbackCons) ||
      '';
    const pbText = Array.isArray(bObj.pb) ? bObj.pb.join('|').trim().toLowerCase() : String(bObj.pb || '').trim().toLowerCase();
    const dedupKey = bObj.phaSafeguardKey
      ? `${type}::${branchName.toLowerCase()}::key:${bObj.phaSafeguardKey}`
      : `${type}::${branchName.toLowerCase()}::pb:${pbText}`;

    if (seenBarrierKeys.has(dedupKey)) return;
    seenBarrierKeys.add(dedupKey);

    const { _id, createdAt, updatedAt, ...rest } = bObj;
    combinedBarriers.push({
      ...rest,
      event_name: cleanEventName,
      barrier_type: type,
      threat_or_consequence_name: branchName
    });
  };

  for (const bt of sourceBowties) {
    if (bt._id) mergedFromIds.push(bt._id);
    if (!firstNodeId && bt.nodeId) firstNodeId = bt.nodeId?._id || bt.nodeId;
    if (!firstDeviationId && bt.deviationId) firstDeviationId = bt.deviationId?._id || bt.deviationId;
    if (!firstScenarioId && bt.scenarioId) firstScenarioId = bt.scenarioId?._id || bt.scenarioId;

    if (bt.consequenceGroupId) consGroupSet.add(bt.consequenceGroupId);
    (bt.consequenceGroupIds || []).forEach(gid => gid && consGroupSet.add(gid));
    if (bt.section && !sections.includes(bt.section)) sections.push(bt.section);
    if (bt.hazardDescription && !hazards.includes(bt.hazardDescription)) hazards.push(bt.hazardDescription);
    if (Number(bt.riskRating) > maxRisk) maxRisk = Number(bt.riskRating);
    totalUnclassified += Number(bt.unclassifiedSafeguardCount) || 0;

    if (Array.isArray(bt.defaultThreatNames)) threatNamePool.push(...bt.defaultThreatNames);
    if (bt.defaultThreatName) threatNamePool.push(bt.defaultThreatName);
    if (Array.isArray(bt.defaultConsequenceNames)) consequenceNamePool.push(...bt.defaultConsequenceNames);
    if (bt.defaultConsequenceName) consequenceNamePool.push(bt.defaultConsequenceName);

    const fallbackThreat = bt.defaultThreatName || bt.eventName || 'Threat';
    const fallbackCons = bt.defaultConsequenceName || bt.eventName || 'Consequence';
    (bt.barriers || []).forEach(b => {
      const bObj = b.toObject ? b.toObject() : { ...b };
      pushBarrierDeduped(bObj, fallbackThreat, fallbackCons);
    });
  }

  for (const p of phaGroupPayloads) {
    if (!p) continue;
    if (!firstNodeId && p.nodeId) firstNodeId = p.nodeId;
    if (!firstDeviationId && p.deviationId) firstDeviationId = p.deviationId;
    if (!firstScenarioId && p.scenarioId) firstScenarioId = p.scenarioId;
    if (p.consequenceGroupId) consGroupSet.add(p.consequenceGroupId);
    if (p.section && !sections.includes(p.section)) sections.push(p.section);
    if (p.hazardDescription && !hazards.includes(p.hazardDescription)) hazards.push(p.hazardDescription);
    if (Number(p.riskRating) > maxRisk) maxRisk = Number(p.riskRating);
    totalUnclassified += Number(p.unclassifiedSafeguardCount) || 0;

    if (Array.isArray(p.defaultThreatNames)) threatNamePool.push(...p.defaultThreatNames);
    if (p.defaultThreatName) threatNamePool.push(p.defaultThreatName);
    if (Array.isArray(p.defaultConsequenceNames)) consequenceNamePool.push(...p.defaultConsequenceNames);
    if (p.defaultConsequenceName) consequenceNamePool.push(p.defaultConsequenceName);

    (p.barriers || []).forEach(b => {
      pushBarrierDeduped({ ...b }, p.defaultThreatName || 'Threat', p.defaultConsequenceName || 'Consequence');
    });
  }

  const defaultThreatNames = collectUniqueBranchNames(
    combinedBarriers.filter(b => b.barrier_type === 'cause').map(b => b.threat_or_consequence_name),
    threatNamePool
  );
  const defaultConsequenceNames = collectUniqueBranchNames(
    combinedBarriers.filter(b => b.barrier_type === 'consequence').map(b => b.threat_or_consequence_name),
    consequenceNamePool
  );

  return {
    scenarioId: firstScenarioId,
    nodeId: firstNodeId,
    deviationId: firstDeviationId,
    consequenceGroupIds: Array.from(consGroupSet),
    mergedFromIds,
    isFromPha: false,
    isMerged: true,
    eventName: cleanEventName,
    section: section !== undefined && String(section).trim() !== '' ? String(section).trim() : sections.slice(0, 3).join(' | '),
    hazardDescription:
      hazardDescription !== undefined && String(hazardDescription).trim() !== ''
        ? String(hazardDescription).trim()
        : hazards.slice(0, 4).join(' || '),
    riskRating: riskRating !== undefined && riskRating !== '' ? Number(riskRating) : maxRisk,
    defaultThreatName: defaultThreatNames[0] || '',
    defaultThreatNames,
    defaultConsequenceName: defaultConsequenceNames[0] || '',
    defaultConsequenceNames,
    unclassifiedSafeguardCount: totalUnclassified,
    barriers: combinedBarriers
  };
}

/**
 * Backfills defaultThreatNames / defaultConsequenceNames on legacy merged BowTie
 * documents that were saved before multi-branch defaults were persisted.
 */
async function ensureMergedBowtieBranchDefaults(bowtiesInput) {
  const list = Array.isArray(bowtiesInput) ? bowtiesInput : [bowtiesInput];
  const targets = list.filter(
    bt => bt && bt.isMerged && (
      !Array.isArray(bt.defaultThreatNames) || bt.defaultThreatNames.length === 0 ||
      !Array.isArray(bt.defaultConsequenceNames) || bt.defaultConsequenceNames.length === 0
    ) && (
      (Array.isArray(bt.mergedFromIds) && bt.mergedFromIds.length > 0) ||
      (Array.isArray(bt.consequenceGroupIds) && bt.consequenceGroupIds.length > 0)
    )
  );

  if (targets.length === 0) return;

  const sourceBowtieIds = [];
  const studyConsGroupPairs = new Map();

  targets.forEach(bt => {
    (bt.mergedFromIds || []).forEach(id => id && sourceBowtieIds.push(id));
    if (bt.studyId && Array.isArray(bt.consequenceGroupIds) && bt.consequenceGroupIds.length > 0) {
      const sid = String(bt.studyId?._id || bt.studyId);
      if (!studyConsGroupPairs.has(sid)) studyConsGroupPairs.set(sid, new Set());
      bt.consequenceGroupIds.forEach(gid => gid && studyConsGroupPairs.get(sid).add(gid));
    }
  });

  const sourceBowtieMap = new Map();
  if (sourceBowtieIds.length > 0) {
    const sources = await BowTie.find({ _id: { $in: sourceBowtieIds } })
      .select('defaultThreatName defaultThreatNames defaultConsequenceName defaultConsequenceNames barriers');
    sources.forEach(src => sourceBowtieMap.set(String(src._id), src));
  }

  const scenarioGroupMap = new Map();
  for (const [sid, gidSet] of studyConsGroupPairs.entries()) {
    const gids = Array.from(gidSet);
    if (gids.length === 0) continue;
    const scs = await Scenario.find({ studyId: sid, consequenceGroupId: { $in: gids } })
      .populate('causeId', 'description categoryType')
      .select('consequenceGroupId causeId consequencesImmediate consequencesUltimate')
      .sort({ order: 1, createdAt: 1 });
    scs.forEach(sc => {
      const key = `${sid}::${sc.consequenceGroupId}`;
      if (!scenarioGroupMap.has(key)) scenarioGroupMap.set(key, []);
      scenarioGroupMap.get(key).push(sc);
    });
  }

  for (const bt of targets) {
    const threatPool = [];
    const consPool = [];

    (bt.mergedFromIds || []).forEach(id => {
      const src = sourceBowtieMap.get(String(id));
      if (!src) return;
      if (Array.isArray(src.defaultThreatNames)) threatPool.push(...src.defaultThreatNames);
      if (src.defaultThreatName) threatPool.push(src.defaultThreatName);
      if (Array.isArray(src.defaultConsequenceNames)) consPool.push(...src.defaultConsequenceNames);
      if (src.defaultConsequenceName) consPool.push(src.defaultConsequenceName);
      (src.barriers || []).forEach(b => {
        if (b.barrier_type === 'cause' && b.threat_or_consequence_name) threatPool.push(b.threat_or_consequence_name);
        if (b.barrier_type === 'consequence' && b.threat_or_consequence_name) consPool.push(b.threat_or_consequence_name);
      });
    });

    const sid = String(bt.studyId?._id || bt.studyId || '');
    (bt.consequenceGroupIds || []).forEach(gid => {
      const scs = scenarioGroupMap.get(`${sid}::${gid}`) || [];
      scs.forEach(sc => {
        const cName = (sc.causeId?.description || '').trim() || sc.causeId?.categoryType || '';
        const uName = (sc.consequencesUltimate || '').trim() || (sc.consequencesImmediate || '').trim() || '';
        if (cName) threatPool.push(cName);
        if (uName) consPool.push(uName);
      });
    });

    const nextThreats = collectUniqueBranchNames(
      bt.defaultThreatNames,
      bt.defaultThreatName,
      (bt.barriers || []).filter(b => b.barrier_type === 'cause').map(b => b.threat_or_consequence_name),
      threatPool
    );
    const nextCons = collectUniqueBranchNames(
      bt.defaultConsequenceNames,
      bt.defaultConsequenceName,
      (bt.barriers || []).filter(b => b.barrier_type === 'consequence').map(b => b.threat_or_consequence_name),
      consPool
    );

    const threatsChanged = nextThreats.length > 0 && (!Array.isArray(bt.defaultThreatNames) || bt.defaultThreatNames.length === 0);
    const consChanged = nextCons.length > 0 && (!Array.isArray(bt.defaultConsequenceNames) || bt.defaultConsequenceNames.length === 0);

    if (threatsChanged) {
      bt.defaultThreatNames = nextThreats;
      if (!bt.defaultThreatName) bt.defaultThreatName = nextThreats[0];
    }
    if (consChanged) {
      bt.defaultConsequenceNames = nextCons;
      if (!bt.defaultConsequenceName) bt.defaultConsequenceName = nextCons[0];
    }

    if ((threatsChanged || consChanged) && typeof bt.save === 'function') {
      await bt.save();
    }
  }
}

module.exports = {
  buildPhaBowtiePayload,
  syncBowTiesFromPHA,
  buildMergedBowtiePayload,
  ensureMergedBowtieBranchDefaults
};
