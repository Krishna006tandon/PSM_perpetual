const express = require('express');
const router = express.Router();
const BowTie = require('../models/BowTie');
const Scenario = require('../models/Scenario');
const Study = require('../models/Study');
const auth = require('../middleware/auth');
const checkStudyAccess = require('../middleware/checkStudyAccess');
const { requireStudyEditor } = require('../middleware/roleAuth');
const {
  buildPhaBowtiePayload,
  syncBowTiesFromPHA,
  buildMergedBowtiePayload
} = require('../services/bowtieSyncService');

// Helper to chunk barriers for Cytoscape mapping
function formatGraphData(bowtie) {
  const barriers = bowtie.barriers || [];
  const eventName = bowtie.eventName || "Top Event";

  const causeBarriers = barriers.filter(b => b.barrier_type === 'cause');
  const consBarriers = barriers.filter(b => b.barrier_type === 'consequence');

  function chunkBarriers(barrierArray, defaultGroupName, explicitFallbackName = '') {
    const groups = [];
    
    // Group by custom threat_or_consequence_name if present, otherwise group every 5
    const namedGroups = {};
    const unNamed = [];

    barrierArray.forEach(b => {
      const name = (b.threat_or_consequence_name && b.threat_or_consequence_name.trim()) 
        ? b.threat_or_consequence_name.trim() 
        : null;
      if (name) {
        if (!namedGroups[name]) namedGroups[name] = [];
        namedGroups[name].push(b);
      } else {
        unNamed.push(b);
      }
    });

    Object.keys(namedGroups).forEach(name => {
      groups.push({
        name: name,
        barriers: namedGroups[name].map(b => ({
          id: b._id,
          description: (b.pb && b.pb.length > 0) ? b.pb.join(', ') : 'Barrier',
          tagNo: (b.pb_tag_no && b.pb_tag_no.length > 0) ? b.pb_tag_no.join(', ') : '',
          owner: (b.barrier_owner && b.barrier_owner.length > 0) ? b.barrier_owner.join(', ') : '',
          severity: b.r >= 10 ? 'crit' : b.r >= 6 ? 'high' : b.r >= 3 ? 'med' : 'low',
          escalation_factor: b.escalation_factor || '',
          escalation_control: b.escalation_control || '',
          escalation_control_owner: b.escalation_control_owner || '',
          type: b.type || 'Engg',
          available_new: b.available_new || 'Available',
          c: b.c || 0,
          p: b.p || 0,
          r: b.r || 0,
          recommendation: b.recommendation || '',
          c_rec: b.c_rec || 0,
          p_rec: b.p_rec || 0,
          r_rec: b.r_rec || 0
        }))
      });
    });

    let currentGroup = null;
    unNamed.forEach((b, i) => {
      if (i % 5 === 0) {
        currentGroup = {
          name: `${defaultGroupName} ${groups.length + 1}`,
          barriers: []
        };
        groups.push(currentGroup);
      }
      currentGroup.barriers.push({
        id: b._id,
        description: (b.pb && b.pb.length > 0) ? b.pb.join(', ') : 'Barrier',
        tagNo: (b.pb_tag_no && b.pb_tag_no.length > 0) ? b.pb_tag_no.join(', ') : '',
        owner: (b.barrier_owner && b.barrier_owner.length > 0) ? b.barrier_owner.join(', ') : '',
        severity: b.r >= 10 ? 'crit' : b.r >= 6 ? 'high' : b.r >= 3 ? 'med' : 'low',
        escalation_factor: b.escalation_factor || '',
        escalation_control: b.escalation_control || '',
        escalation_control_owner: b.escalation_control_owner || '',
        type: b.type || 'Engg',
        available_new: b.available_new || 'Available',
        c: b.c || 0,
        p: b.p || 0,
        r: b.r || 0,
        recommendation: b.recommendation || '',
        c_rec: b.c_rec || 0,
        p_rec: b.p_rec || 0,
        r_rec: b.r_rec || 0
      });
    });

    // If no barriers, provide an empty threat/consequence placeholder (preserving PHA Cause / Ultimate Consequence name when present)
    if (groups.length === 0) {
      const fallbackName = (explicitFallbackName && explicitFallbackName.trim())
        ? explicitFallbackName.trim()
        : `${defaultGroupName} 1`;
      groups.push({
        name: fallbackName,
        barriers: []
      });
    }

    return groups;
  }

  return {
    title: eventName,
    section: bowtie.section || '',
    causes: chunkBarriers(causeBarriers, "Threat", bowtie.defaultThreatName),
    consequences: chunkBarriers(consBarriers, "Consequence", bowtie.defaultConsequenceName)
  };
}

// Apply auth middleware
router.use(auth);
router.use((req, res, next) => (req.method === 'GET' ? next() : requireStudyEditor(req, res, next)));

// 1. GET all BowTie analyses for a specific study (syncs PHA-flagged BowTies first)
router.get('/study/:studyId', checkStudyAccess, async (req, res) => {
  try {
    await syncBowTiesFromPHA(req.params.studyId);

    const bowties = await BowTie.find({ studyId: req.params.studyId })
      .populate('nodeId', 'nodeNumber name description')
      .populate('deviationId', 'deviationAuto parameter')
      .populate('scenarioId')
      .sort({ createdAt: -1 });

    res.json(bowties);
  } catch (err) {
    console.error('Error fetching bowties:', err);
    res.status(500).json({ message: err.message });
  }
});

// 1b. POST force re-sync BowTies from PHA
router.post('/study/:studyId/sync-from-pha', checkStudyAccess, async (req, res) => {
  try {
    await syncBowTiesFromPHA(req.params.studyId);
    const bowties = await BowTie.find({ studyId: req.params.studyId })
      .populate('nodeId', 'nodeNumber name description')
      .populate('deviationId', 'deviationAuto parameter')
      .populate('scenarioId')
      .sort({ createdAt: -1 });
    res.json(bowties);
  } catch (err) {
    console.error('Error syncing bowties from PHA:', err);
    res.status(500).json({ message: err.message });
  }
});

// 1c. POST merge multiple BowTies and/or PHA Scenarios into one combined BowTie (keeps originals as-is)
router.post('/study/:studyId/merge', checkStudyAccess, async (req, res) => {
  try {
    const {
      sourceBowtieIds = [],
      scenarioIds = [],
      eventName,
      section,
      hazardDescription,
      riskRating
    } = req.body || {};

    if (!eventName || !String(eventName).trim()) {
      return res.status(400).json({ message: 'Merged Top Event Name is required' });
    }

    const hasBowties = Array.isArray(sourceBowtieIds) && sourceBowtieIds.length > 0;
    const hasScenarios = Array.isArray(scenarioIds) && scenarioIds.length > 0;
    if (!hasBowties && !hasScenarios) {
      return res.status(400).json({ message: 'Select at least 2 BowTies or PHA Scenarios to merge' });
    }

    const sourceBowties = hasBowties
      ? await BowTie.find({ _id: { $in: sourceBowtieIds }, studyId: req.params.studyId })
      : [];

    const phaGroupPayloads = [];
    if (hasScenarios) {
      const selectedScenarios = await Scenario.find({
        _id: { $in: scenarioIds },
        studyId: req.params.studyId
      })
        .populate('nodeId', 'nodeNumber description')
        .populate('causeId', 'description categoryType')
        .populate('deviationId', 'deviationAuto parameter')
        .sort({ order: 1, createdAt: 1 });

      const consGroupIds = [...new Set(
        selectedScenarios.map(s => (s.consequenceGroupId || '').trim()).filter(Boolean)
      )];

      let allGroupScenarios = [...selectedScenarios];
      if (consGroupIds.length > 0) {
        const extra = await Scenario.find({
          studyId: req.params.studyId,
          consequenceGroupId: { $in: consGroupIds }
        })
          .populate('nodeId', 'nodeNumber description')
          .populate('causeId', 'description categoryType')
          .populate('deviationId', 'deviationAuto parameter')
          .sort({ order: 1, createdAt: 1 });

        const byId = new Map();
        [...selectedScenarios, ...extra].forEach(s => byId.set(String(s._id), s));
        allGroupScenarios = Array.from(byId.values());
      }

      const groups = new Map();
      for (const sc of allGroupScenarios) {
        const key = (sc.consequenceGroupId && String(sc.consequenceGroupId).trim()) || String(sc._id);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(sc);
      }

      for (const [groupKey, groupScs] of groups.entries()) {
        const built = buildPhaBowtiePayload(groupScs, eventName.trim());
        if (built) {
          built.consequenceGroupId = groupKey;
          phaGroupPayloads.push(built);
        }
      }
    }

    const mergedPayload = buildMergedBowtiePayload({
      sourceBowties,
      phaGroupPayloads,
      eventName,
      section,
      hazardDescription,
      riskRating
    });

    const mergedDoc = new BowTie({
      studyId: req.params.studyId,
      ...mergedPayload
    });

    const saved = await mergedDoc.save();
    res.status(201).json(saved);
  } catch (err) {
    console.error('Error merging bowties:', err);
    res.status(500).json({ message: err.message });
  }
});

// 2. POST create a new BowTie analysis (optionally prefilled from a PHA Scenario)
router.post('/study/:studyId', checkStudyAccess, async (req, res) => {
  try {
    const { 
      eventName, 
      section, 
      hazardDescription, 
      riskRating, 
      scenarioId, 
      nodeId, 
      deviationId, 
      barriers = [] 
    } = req.body;

    if (!eventName || !eventName.trim()) {
      return res.status(400).json({ message: 'Event Name is required' });
    }

    let newBarriers = [...barriers];
    let defaultThreatName = '';
    let defaultConsequenceName = '';
    let unclassifiedSafeguardCount = 0;
    let resolvedNodeId = nodeId || null;
    let resolvedDevId = deviationId || null;

    // If a scenarioId was provided and no custom barriers given, auto-seed from PHA Scenario group
    if (scenarioId && newBarriers.length === 0) {
      const scenario = await Scenario.findById(scenarioId)
        .populate('nodeId', 'nodeNumber description')
        .populate('causeId', 'description categoryType')
        .populate('deviationId', 'deviationAuto parameter');

      if (scenario) {
        let groupScenarios = [scenario];
        if (scenario.consequenceGroupId && String(scenario.consequenceGroupId).trim() !== '') {
          groupScenarios = await Scenario.find({
            studyId: req.params.studyId,
            consequenceGroupId: scenario.consequenceGroupId
          })
            .populate('nodeId', 'nodeNumber description')
            .populate('causeId', 'description categoryType')
            .populate('deviationId', 'deviationAuto parameter')
            .sort({ order: 1, createdAt: 1 });
        }

        const seeded = buildPhaBowtiePayload(groupScenarios, eventName.trim());
        if (seeded) {
          newBarriers = seeded.barriers;
          defaultThreatName = seeded.defaultThreatName;
          defaultConsequenceName = seeded.defaultConsequenceName;
          unclassifiedSafeguardCount = seeded.unclassifiedSafeguardCount;
          resolvedNodeId = resolvedNodeId || seeded.nodeId;
          resolvedDevId = resolvedDevId || seeded.deviationId;
        }
      }
    }

    const bowtie = new BowTie({
      studyId: req.params.studyId,
      scenarioId: scenarioId || null,
      nodeId: resolvedNodeId,
      deviationId: resolvedDevId,
      eventName: eventName.trim(),
      section: section || '',
      hazardDescription: hazardDescription || '',
      riskRating: Number(riskRating) || 0,
      defaultThreatName,
      defaultConsequenceName,
      unclassifiedSafeguardCount,
      barriers: newBarriers
    });

    const saved = await bowtie.save();
    res.status(201).json(saved);
  } catch (err) {
    console.error('Error creating bowtie:', err);
    res.status(500).json({ message: err.message });
  }
});

// 3. GET detail of a specific BowTie with graph-ready format
router.get('/detail/:id', async (req, res) => {
  try {
    let bowtie = await BowTie.findById(req.params.id);
    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    if (bowtie.isFromPha && bowtie.studyId) {
      await syncBowTiesFromPHA(bowtie.studyId);
    }

    bowtie = await BowTie.findById(req.params.id)
      .populate('studyId', 'title plant companyCode studyType')
      .populate('nodeId', 'nodeNumber name description')
      .populate('deviationId', 'deviationAuto parameter');

    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    const graphData = formatGraphData(bowtie);
    res.json({ bowtie, graphData });
  } catch (err) {
    console.error('Error fetching bowtie detail:', err);
    res.status(500).json({ message: err.message });
  }
});

// 4. PUT update BowTie general info
router.put('/detail/:id', async (req, res) => {
  try {
    const { eventName, section, hazardDescription, riskRating, riskOwnerName } = req.body;
    const bowtie = await BowTie.findById(req.params.id);

    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    if (eventName && eventName.trim()) {
      const trimmed = eventName.trim();
      bowtie.eventName = trimmed;
      (bowtie.barriers || []).forEach(b => {
        b.event_name = trimmed;
      });
    }
    if (section !== undefined) bowtie.section = section;
    if (hazardDescription !== undefined) bowtie.hazardDescription = hazardDescription;
    if (riskRating !== undefined) bowtie.riskRating = Number(riskRating);
    if (riskOwnerName !== undefined) bowtie.riskOwnerName = riskOwnerName;

    await bowtie.save();
    const graphData = formatGraphData(bowtie);
    res.json({ bowtie, graphData });
  } catch (err) {
    console.error('Error updating bowtie:', err);
    res.status(500).json({ message: err.message });
  }
});

// 5. POST add a barrier to a BowTie (Cause or Consequence barrier)
router.post('/detail/:id/barrier', async (req, res) => {
  try {
    const bowtie = await BowTie.findById(req.params.id);
    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    const {
      event_name,
      barrier_type,
      threat_or_consequence_name,
      pb = [],
      pb_tag_no = [],
      barrier_owner = [],
      escalation_factor = '',
      escalation_control = '',
      escalation_control_owner = '',
      available_new = 'Available',
      type = 'Engg',
      c = 0,
      p = 0,
      r = 0,
      recommendation = '',
      c_rec = 0,
      p_rec = 0,
      r_rec = 0,
      action_by = '',
      target_completion = '',
      remark = '',
      status = 'Open'
    } = req.body;

    const toArray = (v) => Array.isArray(v) ? v : (v !== undefined && v !== null && v !== '') ? [v] : [];

    const calculatedR = Number(c) * Number(p);
    const calculatedRRec = Number(c_rec) * Number(p_rec);

    bowtie.barriers.push({
      event_name: event_name || bowtie.eventName,
      barrier_type: barrier_type || 'cause',
      threat_or_consequence_name: threat_or_consequence_name || '',
      pb: toArray(pb),
      pb_tag_no: toArray(pb_tag_no),
      barrier_owner: toArray(barrier_owner),
      escalation_factor,
      escalation_control,
      escalation_control_owner,
      available_new,
      type,
      c: Number(c),
      p: Number(p),
      r: r ? Number(r) : calculatedR,
      recommendation,
      c_rec: Number(c_rec),
      p_rec: Number(p_rec),
      r_rec: r_rec ? Number(r_rec) : calculatedRRec,
      action_by,
      target_completion,
      remark,
      status
    });

    await bowtie.save();
    const graphData = formatGraphData(bowtie);
    res.status(201).json({ bowtie, graphData });
  } catch (err) {
    console.error('Error adding barrier:', err);
    res.status(500).json({ message: err.message });
  }
});

// 6. PUT update a specific barrier
router.put('/detail/:id/barrier/:barrierId', async (req, res) => {
  try {
    const bowtie = await BowTie.findById(req.params.id);
    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    const barrier = bowtie.barriers.id(req.params.barrierId);
    if (!barrier) {
      return res.status(404).json({ message: 'Barrier not found' });
    }

    const toArray = (v) => Array.isArray(v) ? v : (v !== undefined && v !== null && v !== '') ? [v] : [];

    Object.assign(barrier, {
      ...req.body,
      pb: req.body.pb ? toArray(req.body.pb) : barrier.pb,
      pb_tag_no: req.body.pb_tag_no ? toArray(req.body.pb_tag_no) : barrier.pb_tag_no,
      barrier_owner: req.body.barrier_owner ? toArray(req.body.barrier_owner) : barrier.barrier_owner,
      c: req.body.c !== undefined ? Number(req.body.c) : barrier.c,
      p: req.body.p !== undefined ? Number(req.body.p) : barrier.p,
      r: (req.body.c !== undefined || req.body.p !== undefined) 
        ? Number(req.body.c ?? barrier.c) * Number(req.body.p ?? barrier.p) 
        : barrier.r,
      c_rec: req.body.c_rec !== undefined ? Number(req.body.c_rec) : barrier.c_rec,
      p_rec: req.body.p_rec !== undefined ? Number(req.body.p_rec) : barrier.p_rec,
      r_rec: (req.body.c_rec !== undefined || req.body.p_rec !== undefined) 
        ? Number(req.body.c_rec ?? barrier.c_rec) * Number(req.body.p_rec ?? barrier.p_rec) 
        : barrier.r_rec
    });

    await bowtie.save();
    const graphData = formatGraphData(bowtie);
    res.json({ bowtie, graphData });
  } catch (err) {
    console.error('Error updating barrier:', err);
    res.status(500).json({ message: err.message });
  }
});

// 7. DELETE remove a barrier
router.delete('/detail/:id/barrier/:barrierId', async (req, res) => {
  try {
    const bowtie = await BowTie.findById(req.params.id);
    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    bowtie.barriers.pull({ _id: req.params.barrierId });
    await bowtie.save();

    const graphData = formatGraphData(bowtie);
    res.json({ bowtie, graphData });
  } catch (err) {
    console.error('Error deleting barrier:', err);
    res.status(500).json({ message: err.message });
  }
});

// 8. PUT bulk update RM recommendations
router.put('/detail/:id/rm-recommendations', async (req, res) => {
  try {
    const bowtie = await BowTie.findById(req.params.id);
    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    const { updates = [] } = req.body; // array of { barrierId, action_by, target_completion, remark, status }

    updates.forEach(u => {
      const b = bowtie.barriers.id(u.barrierId);
      if (b) {
        if (u.action_by !== undefined) b.action_by = u.action_by;
        if (u.target_completion !== undefined) b.target_completion = u.target_completion;
        if (u.remark !== undefined) b.remark = u.remark;
        if (u.status !== undefined) b.status = u.status;
      }
    });

    await bowtie.save();
    res.json({ message: 'Recommendations updated successfully', bowtie });
  } catch (err) {
    console.error('Error updating RM recommendations:', err);
    res.status(500).json({ message: err.message });
  }
});

// 8b. PUT bulk update Barrier Health Check
router.put('/detail/:id/health-check', async (req, res) => {
  try {
    const bowtie = await BowTie.findById(req.params.id);
    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }

    const { updates = [] } = req.body;

    updates.forEach(u => {
      const b = bowtie.barriers.id(u.barrierId);
      if (!b) return;
      const idx = Number(u.elementIndex) || 0;
      if (!Array.isArray(b.health_checks)) {
        b.health_checks = [];
      }
      while (b.health_checks.length <= idx) {
        b.health_checks.push({});
      }

      const current = b.health_checks[idx] ? b.health_checks[idx].toObject?.() || { ...b.health_checks[idx] } : {};
      const next = {
        ...current,
        frequency: u.frequency !== undefined ? u.frequency : (current.frequency || '12 Months'),
        procedure_available: u.procedure_available !== undefined ? u.procedure_available : (current.procedure_available || ''),
        accountability_defined: u.accountability_defined !== undefined ? u.accountability_defined : (current.accountability_defined || ''),
        competency_defined: u.competency_defined !== undefined ? u.competency_defined : (current.competency_defined || ''),
        assurance_defined: u.assurance_defined !== undefined ? u.assurance_defined : (current.assurance_defined || ''),
        observations: u.observations !== undefined ? u.observations : (current.observations || ''),
        audit_date: u.audit_date !== undefined ? u.audit_date : (current.audit_date || ''),
        audit_status: u.audit_status !== undefined ? u.audit_status : (current.audit_status || 'Pending'),
        post_audit_action: u.post_audit_action !== undefined ? u.post_audit_action : (current.post_audit_action || ''),
        action_by: u.action_by !== undefined ? u.action_by : (current.action_by || ''),
        target_completion: u.target_completion !== undefined ? u.target_completion : (current.target_completion || ''),
        remark: u.remark !== undefined ? u.remark : (current.remark || '')
      };

      const checks = [
        next.procedure_available,
        next.accountability_defined,
        next.competency_defined,
        next.assurance_defined
      ];
      if (checks.some(v => v === 'N')) {
        next.health_status = 'BAD';
      } else if (checks.some(v => v === 'Y')) {
        next.health_status = 'Good';
      } else {
        next.health_status = u.health_status || '';
      }

      b.health_checks[idx] = next;
    });

    await bowtie.save();
    res.json({ message: 'Barrier Health Check updated successfully', bowtie });
  } catch (err) {
    console.error('Error updating Barrier Health Check:', err);
    res.status(500).json({ message: err.message });
  }
});

// 9. DELETE an entire BowTie
router.delete('/detail/:id', async (req, res) => {
  try {
    const bowtie = await BowTie.findByIdAndDelete(req.params.id);
    if (!bowtie) {
      return res.status(404).json({ message: 'BowTie analysis not found' });
    }
    if (bowtie.isFromPha && bowtie.studyId) {
      const clearFilter = { studyId: bowtie.studyId };
      if (bowtie.consequenceGroupId) {
        clearFilter.$or = [{ consequenceGroupId: bowtie.consequenceGroupId }];
        if (bowtie.scenarioId) clearFilter.$or.push({ _id: bowtie.scenarioId });
      } else if (bowtie.scenarioId) {
        clearFilter._id = bowtie.scenarioId;
      }
      if (clearFilter.$or || clearFilter._id) {
        await Scenario.updateMany(clearFilter, { $set: { isBowtie: false } });
      }
    }
    res.json({ message: 'BowTie deleted successfully' });
  } catch (err) {
    console.error('Error deleting bowtie:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
