const Study = require('../models/Study');
const Node = require('../models/Node');
const Scenario = require('../models/Scenario');
const RiskCriteria = require('../models/RiskCriteria');
const BowTie = require('../models/BowTie');
const MOCTicket = require('../models/MOCTicket');
const Incident = require('../models/Incident');
const WhyWhyNode = require('../models/WhyWhyNode');
const CAPA = require('../models/CAPA');
const User = require('../models/User');
const TeamMember = require('../models/TeamMember');

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MOC_STAGES = [
  'MOC Creation',
  'Area Head Approval',
  'CTS Verification',
  'CTS Head Verification',
  'Review Group',
  'Cost Estimation',
  'Secondary Approval',
  'Site Head Approval',
  'PM Assignment',
  'Revalidation & Docs',
  'Formal Closure'
];

const getMapOrObjVal = (mapOrObj, key) => {
  if (!mapOrObj) return '';
  if (typeof mapOrObj.get === 'function') return mapOrObj.get(key) || '';
  return mapOrObj[key] || '';
};

const normalizeRiskBand = (sVal, lVal, rrVal, criteria) => {
  const s = parseInt(sVal, 10);
  const l = parseInt(lVal, 10);

  if (criteria && Array.isArray(criteria.matrixCells) && !Number.isNaN(s) && !Number.isNaN(l) && s > 0 && l > 0) {
    const cell = criteria.matrixCells.find(
      (c) => Number(c.severityLevel) === s && Number(c.likelihoodLevel) === l
    );
    if (cell && cell.category) {
      const cat = String(cell.category).toLowerCase();
      if (cat.includes('extreme') || cat.includes('critical') || cat.includes('intolerable') || cat.includes('high') || cat.includes('unacceptable')) {
        return 'High';
      }
      if (cat.includes('medium') || cat.includes('moderate') || cat.includes('alarp') || cat.includes('tolerable with')) {
        return 'Medium';
      }
      if (cat.includes('low') || cat.includes('negligible') || cat.includes('broadly') || cat.includes('acceptable')) {
        return 'Low';
      }
    }
  }

  const rrStr = String(rrVal || '').trim();
  const rrLower = rrStr.toLowerCase();
  if (rrLower) {
    if (['high', 'critical', 'extreme', 'intolerable', 'unacceptable', 'h', 'vh', 'e'].includes(rrLower)) return 'High';
    if (['medium', 'moderate', 'alarp', 'm', 'med'].includes(rrLower)) return 'Medium';
    if (['low', 'negligible', 'tolerable', 'acceptable', 'l'].includes(rrLower)) return 'Low';
    const numRr = parseFloat(rrStr);
    if (!Number.isNaN(numRr) && numRr > 0) {
      if (numRr >= 15) return 'High';
      if (numRr >= 8) return 'Medium';
      return 'Low';
    }
  }

  if (!Number.isNaN(s) && !Number.isNaN(l) && s > 0 && l > 0) {
    const score = s * l;
    if (score >= 15) return 'High';
    if (score >= 8) return 'Medium';
    return 'Low';
  }

  return 'Unrated';
};

const normalizeActionStatus = (rawStatus) => {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (!s || s === 'open' || s === 'pending') return 'Open';
  if (s === 'in progress' || s === 'in-progress' || s === 'ongoing') return 'In Progress';
  if (s === 'submitted for verification' || s === 'pending verification') return 'Pending Verification';
  if (s === 'completed' || s === 'complete' || s === 'verified & closed' || s === 'closed') return 'Closed';
  if (s === 'rejected / rework' || s === 'rework') return 'Rework';
  return 'Open';
};

const getSuggestedSIL = (rrfVal) => {
  const r = parseFloat(rrfVal);
  if (!r || Number.isNaN(r) || r <= 1) return 'None';
  if (r < 10) return '<1';
  if (r < 100) return '1';
  if (r < 1000) return '2';
  if (r < 10000) return '3';
  return '4';
};

const normalizeIncidentBucket = (cat = '') => {
  if (cat === 'Tier 1 PSE' || cat === 'Tier 1') return 'tier1';
  if (cat === 'Tier 2 PSE' || cat === 'Tier 2') return 'tier2';
  if (cat === 'Tier 3 Indicator' || cat === 'Tier 3') return 'tier3';
  if (cat === 'Tier 4 Indicator' || cat === 'Tier 4') return 'tier4';
  if (cat === 'Near Miss') return 'nearMiss';
  if (cat === 'Other Incident') return 'other';
  if (cat === 'Pending Classification' || String(cat).includes('Pending')) return 'pending';
  return 'nearMiss';
};

const resolveAccessibleStudies = async (reqUser) => {
  const user = await User.findById(reqUser.userId).select('role email companyCode').lean();
  const userRole = String(user?.role || reqUser.role || '').trim().toLowerCase();

  if (userRole === 'superadmin') {
    return Study.find({}).lean();
  }

  const companyCode = user?.companyCode || reqUser.companyCode;
  if (userRole === 'admin' || userRole === 'owner') {
    return Study.find({ companyCode }).lean();
  }

  const userEmail = String(user?.email || reqUser.email || '').trim();
  if (!userEmail) {
    return Study.find({ companyCode }).lean();
  }

  const escapedEmail = userEmail.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const memberships = await TeamMember.find({
    email: { $regex: new RegExp(`^${escapedEmail}$`, 'i') }
  }).select('studyId').lean();

  const memberStudyIds = memberships.map((m) => m.studyId);
  return Study.find({
    $or: [
      { companyCode },
      { _id: { $in: memberStudyIds } }
    ]
  }).lean();
};

const parseDateRange = (startDate, endDate) => {
  let start = null;
  let end = null;
  if (startDate) {
    const s = new Date(startDate);
    if (!Number.isNaN(s.getTime())) start = s;
  }
  if (endDate) {
    const e = new Date(endDate);
    if (!Number.isNaN(e.getTime())) {
      e.setHours(23, 59, 59, 999);
      end = e;
    }
  }
  return { start, end };
};

const inDateRange = (dateVal, start, end) => {
  if (!start && !end) return true;
  if (!dateVal) return false;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return false;
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
};

// GET /api/analytics/overview
exports.getUnifiedAnalytics = async (req, res) => {
  try {
    const { facility = 'all', studyId = 'all', startDate = '', endDate = '' } = req.query;
    const { start, end } = parseDateRange(startDate, endDate);
    const now = new Date();

    const userRole = String(req.user?.role || '').trim().toLowerCase();
    const isSuperAdmin = userRole === 'superadmin';
    const companyCode = req.user?.companyCode;

    // 1. Fetch Accessible Studies
    const allStudies = await resolveAccessibleStudies(req.user);

    const availableFacilities = Array.from(
      new Set(
        allStudies
          .map((s) => String(s.facility || s.plantUnit || '').trim())
          .filter(Boolean)
      )
    ).sort();

    let filteredStudies = allStudies;
    if (facility && facility !== 'all') {
      filteredStudies = filteredStudies.filter(
        (s) => String(s.facility || '').trim() === facility || String(s.plantUnit || '').trim() === facility
      );
    }
    if (studyId && studyId !== 'all') {
      filteredStudies = filteredStudies.filter((s) => String(s._id) === String(studyId));
    }

    const filteredStudyIds = filteredStudies.map((s) => s._id);
    const studyMap = new Map(filteredStudies.map((s) => [String(s._id), s]));

    // 2. Build Tenant Filters for MOC & Incidents
    const mocFilter = {};
    if (!isSuperAdmin && companyCode) {
      mocFilter.$or = [
        { companyCode },
        { 'requestor.orgNumber': companyCode },
        { companyCode: 'DEFAULT' },
        { companyCode: { $exists: false } },
        { companyCode: null }
      ];
    }
    if (facility && facility !== 'all') {
      mocFilter.plant = facility;
    }

    const incidentFilter = {};
    if (!isSuperAdmin && companyCode) {
      incidentFilter.companyCode = companyCode;
    }
    if (facility && facility !== 'all') {
      incidentFilter.$or = [{ plantZone: facility }, { facilityName: facility }];
    }

    // 3. Parallel Data Queries
    const [
      nodes,
      scenarios,
      criteriaDocs,
      bowties,
      mocsRaw,
      incidentsRaw
    ] = await Promise.all([
      filteredStudyIds.length > 0 ? Node.find({ studyId: { $in: filteredStudyIds } }).lean() : [],
      filteredStudyIds.length > 0
        ? Scenario.find({ studyId: { $in: filteredStudyIds } })
            .select(
              'studyId nodeId consequencesImmediate consequencesUltimate consequenceCategory inherentRiskS inherentRiskL inherentRiskRR mitigatedRiskS mitigatedRiskL mitigatedRiskRR residualRiskS residualRiskL residualRiskRR presentProtection safeguardType additionalProtection additionalProtectionType recommendationNo status isLopa isBowtie lopaData actionTrackingData actionHistory createdAt updatedAt'
            )
            .lean()
        : [],
      filteredStudyIds.length > 0 ? RiskCriteria.find({ studyId: { $in: filteredStudyIds } }).lean() : [],
      filteredStudyIds.length > 0 ? BowTie.find({ studyId: { $in: filteredStudyIds } }).lean() : [],
      MOCTicket.find(mocFilter).lean(),
      Incident.find(incidentFilter).sort({ dateTime: 1 }).lean()
    ]);

    const mocs = mocsRaw.filter((m) => inDateRange(m.createdAt, start, end));
    const incidents = incidentsRaw.filter((i) => inDateRange(i.dateTime || i.createdAt, start, end));
    const filteredScenarios = scenarios.filter((sc) => inDateRange(sc.createdAt, start, end));

    const incidentIds = incidents.map((i) => i._id);
    const [rootCauseNodes, capas] = incidentIds.length > 0
      ? await Promise.all([
          WhyWhyNode.find({ incidentId: { $in: incidentIds }, isRootCause: true }).lean(),
          CAPA.find({ incidentId: { $in: incidentIds } }).lean()
        ])
      : [[], []];

    const criteriaMap = new Map(criteriaDocs.map((c) => [String(c.studyId), c]));
    const nodeMap = new Map(nodes.map((n) => [String(n._id), n]));

    // =========================================================
    // SECTION A: PHA & RISK MATRIX ANALYTICS
    // =========================================================
    const studyStatusMap = new Map();
    const phaTypeMap = new Map();
    filteredStudies.forEach((st) => {
      const status = st.studyStatus || 'Planned';
      const type = st.phaType || 'HAZOP';
      studyStatusMap.set(status, (studyStatusMap.get(status) || 0) + 1);
      phaTypeMap.set(type, (phaTypeMap.get(type) || 0) + 1);
    });

    const riskBands = {
      inherent: { High: 0, Medium: 0, Low: 0, Unrated: 0 },
      mitigated: { High: 0, Medium: 0, Low: 0, Unrated: 0 },
      residual: { High: 0, Medium: 0, Low: 0, Unrated: 0 }
    };

    const safeguardMix = { preventive: 0, mitigative: 0, unspecified: 0, withSafeguard: 0 };
    const addProtectionMix = { preventive: 0, mitigative: 0, totalRecommendations: 0 };

    // 5x5 Matrices (S: 1..5, L: 1..5)
    const buildEmptyMatrix = () => {
      const cells = [];
      for (let s = 5; s >= 1; s--) {
        for (let l = 1; l <= 5; l++) {
          cells.push({ s, l, count: 0, band: normalizeRiskBand(s, l, '', null), samples: [] });
        }
      }
      return cells;
    };
    const inherentMatrix = buildEmptyMatrix();
    const residualMatrix = buildEmptyMatrix();
    const matrixIndex = (s, l) => (5 - s) * 5 + (l - 1);

    const studyRiskRollup = new Map();
    const nodeCountByStudy = new Map();
    nodes.forEach((n) => {
      const stId = String(n.studyId);
      nodeCountByStudy.set(stId, (nodeCountByStudy.get(stId) || 0) + 1);
    });

    filteredStudies.forEach((st) => {
      const stId = String(st._id);
      studyRiskRollup.set(stId, {
        studyId: stId,
        studyName: st.studyName || 'Untitled Study',
        facility: st.facility || st.plantUnit || '-',
        phaType: st.phaType || 'HAZOP',
        studyStatus: st.studyStatus || 'Planned',
        nodes: nodeCountByStudy.get(stId) || 0,
        scenarios: 0,
        inherentHigh: 0,
        mitigatedHigh: 0,
        residualHigh: 0,
        recommendations: 0,
        openActions: 0,
        overdueActions: 0
      });
    });

    const nodeRiskRollup = new Map();
    const lopaRows = [];

    // LOPA aggregation containers
    const lopaMetrics = {
      totalLopaScenarios: 0,
      toleranceMetCount: 0,
      silGapCount: 0,
      unconfiguredCount: 0,
      silDistribution: { '<1': 0, '1': 0, '2': 0, '3': 0, '4': 0, None: 0 },
      avgIplCount: 0,
      totalIpls: 0,
      highGapScenarios: []
    };

    // PHA Action Tracking aggregation containers
    const unifiedActions = [];
    const ownerMap = new Map();
    const deptActionMap = new Map();
    const agingBuckets = { '0-30d': 0, '31-60d': 0, '61-90d': 0, '90+d': 0 };
    let totalDueDateSlips = 0;

    filteredScenarios.forEach((sc) => {
      const stId = String(sc.studyId);
      const studyObj = studyMap.get(stId);
      const nodeObj = nodeMap.get(String(sc.nodeId));
      const criteria = criteriaMap.get(stId);

      const inhBand = normalizeRiskBand(sc.inherentRiskS, sc.inherentRiskL, sc.inherentRiskRR, criteria);
      const mitBand = normalizeRiskBand(sc.mitigatedRiskS, sc.mitigatedRiskL, sc.mitigatedRiskRR, criteria);
      const resBand = normalizeRiskBand(sc.residualRiskS, sc.residualRiskL, sc.residualRiskRR, criteria);

      riskBands.inherent[inhBand]++;
      riskBands.mitigated[mitBand]++;
      riskBands.residual[resBand]++;

      // Populate 5x5 matrices
      const inhS = parseInt(sc.inherentRiskS, 10);
      const inhL = parseInt(sc.inherentRiskL, 10);
      if (inhS >= 1 && inhS <= 5 && inhL >= 1 && inhL <= 5) {
        const cell = inherentMatrix[matrixIndex(inhS, inhL)];
        cell.count++;
        if (cell.samples.length < 8) {
          cell.samples.push({
            studyName: studyObj?.studyName || 'Study',
            node: nodeObj?.description || nodeObj?.nodeNumber || 'Node',
            consequence: sc.consequencesImmediate || sc.consequencesUltimate || 'Scenario',
            rr: sc.inherentRiskRR || `${inhS}x${inhL}`
          });
        }
      }

      const resS = parseInt(sc.residualRiskS, 10);
      const resL = parseInt(sc.residualRiskL, 10);
      if (resS >= 1 && resS <= 5 && resL >= 1 && resL <= 5) {
        const cell = residualMatrix[matrixIndex(resS, resL)];
        cell.count++;
        if (cell.samples.length < 8) {
          cell.samples.push({
            studyName: studyObj?.studyName || 'Study',
            node: nodeObj?.description || nodeObj?.nodeNumber || 'Node',
            consequence: sc.consequencesImmediate || sc.consequencesUltimate || 'Scenario',
            rr: sc.residualRiskRR || `${resS}x${resL}`
          });
        }
      }

      // Safeguard stats
      if (sc.presentProtection && String(sc.presentProtection).trim()) {
        safeguardMix.withSafeguard++;
      }
      if (sc.safeguardType === 'P') safeguardMix.preventive++;
      else if (sc.safeguardType === 'M') safeguardMix.mitigative++;
      else if (sc.presentProtection && String(sc.presentProtection).trim()) safeguardMix.unspecified++;

      const hasRec = Boolean(
        (sc.additionalProtection && String(sc.additionalProtection).trim()) ||
        (sc.recommendationNo && String(sc.recommendationNo).trim())
      );

      if (hasRec) {
        addProtectionMix.totalRecommendations++;
        if (sc.additionalProtectionType === 'P') addProtectionMix.preventive++;
        else if (sc.additionalProtectionType === 'M') addProtectionMix.mitigative++;
      }

      // Study & Node Rollup
      if (!studyRiskRollup.has(stId)) {
        studyRiskRollup.set(stId, {
          studyId: stId,
          studyName: studyObj?.studyName || 'Untitled Study',
          facility: studyObj?.facility || studyObj?.plantUnit || '-',
          phaType: studyObj?.phaType || 'HAZOP',
          studyStatus: studyObj?.studyStatus || 'Planned',
          scenarios: 0,
          inherentHigh: 0,
          residualHigh: 0,
          openActions: 0,
          overdueActions: 0
        });
      }
      const stEntry = studyRiskRollup.get(stId);
      stEntry.scenarios++;
      if (inhBand === 'High') stEntry.inherentHigh++;
      if (mitBand === 'High') stEntry.mitigatedHigh++;
      if (resBand === 'High') stEntry.residualHigh++;
      if (hasRec) stEntry.recommendations++;

      const nKey = String(sc.nodeId || stId);
      if (!nodeRiskRollup.has(nKey)) {
        nodeRiskRollup.set(nKey, {
          nodeId: nKey,
          nodeLabel: nodeObj?.description || nodeObj?.nodeNumber || 'Unnamed Node',
          studyName: studyObj?.studyName || 'Study',
          scenarios: 0,
          highInherent: 0,
          highResidual: 0,
          recommendations: 0
        });
      }
      const nEntry = nodeRiskRollup.get(nKey);
      nEntry.scenarios++;
      if (inhBand === 'High') nEntry.highInherent++;
      if (resBand === 'High') nEntry.highResidual++;
      if (hasRec) nEntry.recommendations++;

      // LOPA Calculations
      if (sc.isLopa) {
        lopaMetrics.totalLopaScenarios++;
        const ld = sc.lopaData || {};
        const freq = parseFloat(ld.freqOfInitiatingEvent);
        const tol = parseFloat(ld.tolerance);
        const cmPfd = parseFloat(ld.cmPfd) || 1;
        const cmTime = parseFloat(ld.cmTimeAtRisk) || 1;
        const cmOcc = parseFloat(ld.cmOccupancy) || 1;
        const iplCredit = parseFloat(ld.iplCredit) || 1;

        const recCredits = Array.isArray(ld.recommendations)
          ? ld.recommendations.reduce((acc, r) => acc * (parseFloat(r.credit) || 1), 1)
          : 1;

        if (!Number.isNaN(freq) && freq > 0 && !Number.isNaN(tol) && tol > 0) {
          const mef = freq * cmPfd * cmTime * cmOcc * iplCredit;
          const rrf = mef / tol;
          const residualMef = mef * recCredits;
          const residualRrf = residualMef / tol;
          const sil = String(ld.requiredSil || getSuggestedSIL(rrf));

          lopaMetrics.silDistribution[sil] = (lopaMetrics.silDistribution[sil] !== undefined)
            ? lopaMetrics.silDistribution[sil] + 1
            : 1;

          lopaRows.push({
            studyName: studyObj?.studyName || 'Study',
            node: nodeObj?.description || nodeObj?.nodeNumber || 'Node',
            scenario: sc.consequencesImmediate || sc.consequencesUltimate || 'LOPA Scenario',
            initiatingFreq: freq,
            iplCredit,
            tolerance: tol,
            initialRrf: Number(rrf.toFixed(2)),
            residualRrf: Number(residualRrf.toFixed(2)),
            requiredSil: sil,
            status: rrf <= 1 ? 'Tolerance Met' : 'SIL Gap Present'
          });

          if (rrf <= 1) {
            lopaMetrics.toleranceMetCount++;
          } else {
            lopaMetrics.silGapCount++;
            if (lopaMetrics.highGapScenarios.length < 15) {
              lopaMetrics.highGapScenarios.push({
                studyName: studyObj?.studyName || 'Study',
                node: nodeObj?.description || 'Node',
                scenario: sc.consequencesImmediate || 'LOPA Scenario',
                rrf: Number(rrf.toFixed(2)),
                residualRrf: Number(residualRrf.toFixed(2)),
                requiredSil: sil
              });
            }
          }
        } else {
          lopaMetrics.unconfiguredCount++;
          lopaMetrics.silDistribution.None++;
          lopaRows.push({
            studyName: studyObj?.studyName || 'Study',
            node: nodeObj?.description || nodeObj?.nodeNumber || 'Node',
            scenario: sc.consequencesImmediate || sc.consequencesUltimate || 'LOPA Scenario',
            initiatingFreq: ld.freqOfInitiatingEvent || '',
            iplCredit,
            tolerance: ld.tolerance || '',
            initialRrf: '',
            residualRrf: '',
            requiredSil: 'Unconfigured',
            status: 'Incomplete Inputs'
          });
        }
      }

      // PHA Action Tracking aggregation
      if (hasRec) {
        const normStatus = normalizeActionStatus(sc.status);
        const dueDateStr = getMapOrObjVal(sc.actionTrackingData, 'dueDate');
        const owner = String(getMapOrObjVal(sc.actionTrackingData, 'assignAction') || 'Unassigned').trim() || 'Unassigned';
        const dueDate = dueDateStr ? new Date(dueDateStr) : null;
        const hasValidDue = dueDate && !Number.isNaN(dueDate.getTime());
        const isOverdue = normStatus !== 'Closed' && hasValidDue && now > dueDate;

        if (normStatus !== 'Closed') {
          stEntry.openActions++;
          if (isOverdue) stEntry.overdueActions++;
          const refDate = hasValidDue && now > dueDate ? dueDate : new Date(sc.createdAt || now);
          const ageDays = Math.max(0, Math.floor((now - refDate) / (1000 * 60 * 60 * 24)));
          if (ageDays <= 30) agingBuckets['0-30d']++;
          else if (ageDays <= 60) agingBuckets['31-60d']++;
          else if (ageDays <= 90) agingBuckets['61-90d']++;
          else agingBuckets['90+d']++;
        }

        const slips = Array.isArray(sc.actionHistory)
          ? sc.actionHistory.filter((h) => h.field === 'Due Date' && h.oldValue && h.newValue && h.oldValue !== h.newValue).length
          : 0;
        totalDueDateSlips += slips;

        if (!ownerMap.has(owner)) {
          ownerMap.set(owner, { owner, total: 0, open: 0, overdue: 0, closed: 0, slips: 0 });
        }
        const oEntry = ownerMap.get(owner);
        oEntry.total++;
        oEntry.slips += slips;
        if (normStatus === 'Closed') oEntry.closed++;
        else oEntry.open++;
        if (isOverdue) oEntry.overdue++;

        unifiedActions.push({
          source: 'PHA',
          refId: sc.recommendationNo || 'REC',
          title: sc.additionalProtection || 'PHA Recommendation',
          context: `${studyObj?.studyName || 'Study'} / ${nodeObj?.description || 'Node'}`,
          owner,
          department: studyObj?.facility || 'Engineering',
          dueDate: hasValidDue ? dueDate.toISOString().slice(0, 10) : '',
          status: normStatus,
          isOverdue
        });
      }
    });

    // =========================================================
    // SECTION B: BOWTIE BARRIER HEALTH
    // =========================================================
    const bowtieMetrics = {
      totalDiagrams: bowties.length,
      totalBarriers: 0,
      causeBarriers: 0,
      consequenceBarriers: 0,
      availableCount: 0,
      newRequiredCount: 0,
      escalationFactorsCount: 0,
      openRecommendations: 0,
      closedRecommendations: 0,
      byType: {}
    };

    bowties.forEach((bt) => {
      (bt.barriers || []).forEach((b) => {
        bowtieMetrics.totalBarriers++;
        if (b.barrier_type === 'cause') bowtieMetrics.causeBarriers++;
        else bowtieMetrics.consequenceBarriers++;

        if (String(b.available_new || '').toLowerCase() === 'new') bowtieMetrics.newRequiredCount++;
        else bowtieMetrics.availableCount++;

        if (b.escalation_factor && String(b.escalation_factor).trim()) {
          bowtieMetrics.escalationFactorsCount++;
        }

        const bType = String(b.type || 'Engg').trim() || 'Engg';
        bowtieMetrics.byType[bType] = (bowtieMetrics.byType[bType] || 0) + 1;

        if (b.recommendation && String(b.recommendation).trim()) {
          const st = String(b.status || '').toLowerCase();
          if (st === 'closed' || st === 'completed') bowtieMetrics.closedRecommendations++;
          else bowtieMetrics.openRecommendations++;
        }
      });
    });

    // =========================================================
    // SECTION C: MOC ANALYTICS
    // =========================================================
    const mocStageFunnel = MOC_STAGES.map((name, idx) => ({
      stageIndex: idx,
      stageName: name,
      activeCount: 0,
      avgCycleDays: 0,
      _durations: []
    }));

    const mocStatusMap = new Map();
    const mocRiskMap = { Low: 0, Medium: 0, High: 0, Unspecified: 0 };
    const mocTypeMap = { Permanent: 0, Temporary: 0, Unspecified: 0 };
    const mocDeptCostMap = new Map();

    let mocTotalRejections = 0;
    let mocOpenQueries = 0;
    let mocResolvedQueries = 0;
    let mocLongTempCount = 0;
    let mocTotalCost = 0;
    const mocRows = [];

    mocs.forEach((m) => {
      const status = m.status || 'Active';
      mocStatusMap.set(status, (mocStatusMap.get(status) || 0) + 1);

      const risk = m.riskLevel || 'Unspecified';
      mocRiskMap[risk] = (mocRiskMap[risk] !== undefined) ? mocRiskMap[risk] + 1 : 1;

      const cType = m.changeType || 'Unspecified';
      mocTypeMap[cType] = (mocTypeMap[cType] !== undefined) ? mocTypeMap[cType] + 1 : 1;

      if (status === 'Active') {
        const sIdx = Math.min(Math.max(Number(m.currentStageIndex) || 0, 0), 10);
        mocStageFunnel[sIdx].activeCount++;

        if (cType === 'Temporary' && m.createdAt) {
          const ageDays = (now - new Date(m.createdAt)) / (1000 * 60 * 60 * 24);
          if (ageDays > 30) mocLongTempCount++;
        }
      }

      // Compute stage cycle durations from stageHistory
      const hist = Array.isArray(m.stageHistory)
        ? [...m.stageHistory].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
        : [];
      for (let i = 0; i < hist.length; i++) {
        const curr = hist[i];
        const prevTime = i === 0 ? new Date(m.createdAt) : new Date(hist[i - 1].timestamp);
        const currTime = new Date(curr.timestamp);
        const idx = Number(curr.stageIndex);
        if (!Number.isNaN(prevTime.getTime()) && !Number.isNaN(currTime.getTime()) && idx >= 0 && idx <= 10) {
          const days = Math.max(0, (currTime - prevTime) / (1000 * 60 * 60 * 24));
          mocStageFunnel[idx]._durations.push(days);
        }
      }

      mocTotalRejections += Number(m.rejectionCount || 0);
      (m.queries || []).forEach((q) => {
        if (q.status === 'Resolved') mocResolvedQueries++;
        else mocOpenQueries++;
      });

      let ticketCost = 0;
      (m.costEstimation?.departments || []).forEach((d) => {
        const dName = d.name || 'General';
        const mat = Number(d.materialCost || 0);
        const tp = Number(d.thirdPartyCost || 0);
        const total = mat + tp;
        ticketCost += total;

        if (!mocDeptCostMap.has(dName)) {
          mocDeptCostMap.set(dName, { department: dName, materialCost: 0, thirdPartyCost: 0, totalCost: 0 });
        }
        const dc = mocDeptCostMap.get(dName);
        dc.materialCost += mat;
        dc.thirdPartyCost += tp;
        dc.totalCost += total;
      });
      mocTotalCost += ticketCost;

      mocRows.push({
        mocId: m.mocId || String(m._id),
        title: m.title,
        plant: m.plant || '',
        department: m.department || '',
        changeType: cType,
        riskLevel: risk,
        currentStage: MOC_STAGES[Math.min(Math.max(Number(m.currentStageIndex) || 0, 0), 10)],
        status,
        rejections: Number(m.rejectionCount || 0),
        estimatedCost: ticketCost,
        createdAt: m.createdAt ? new Date(m.createdAt).toISOString().slice(0, 10) : ''
      });
    });

    const mocFunnelClean = mocStageFunnel.map((st) => {
      const avg = st._durations.length > 0
        ? Number((st._durations.reduce((a, b) => a + b, 0) / st._durations.length).toFixed(1))
        : 0;
      return {
        stageIndex: st.stageIndex,
        stageName: st.stageName,
        activeCount: st.activeCount,
        avgCycleDays: avg
      };
    });

    // =========================================================
    // SECTION D: INCIDENTS & CAPA ROLLUP
    // =========================================================
    const incSummary = {
      total: incidents.length,
      tier1: 0,
      tier2: 0,
      tier3: 0,
      tier4: 0,
      nearMiss: 0,
      other: 0,
      pending: 0,
      totalLopcKg: 0,
      totalDirectCostUSD: 0,
      overdueTriageCount: 0,
      phaRevalidationPendingCount: 0,
      closedCount: 0
    };

    const incMonthlyMap = new Map();
    const barrierFailureMap = new Map();
    const incidentMap = new Map(incidents.map((i) => [String(i._id), i]));
    const incidentRows = [];
    const barrierRows = [];

    incidents.forEach((inc) => {
      const rawCat = inc.api754Classification?.category || inc.api754Classification?.tier || 'Near Miss';
      const bucket = normalizeIncidentBucket(rawCat);
      incSummary[bucket]++;

      const lopc = inc.isActualRelease === 'Yes' ? Number(inc.materialDetails?.quantityInOneHourKg || 0) : 0;
      incSummary.totalLopcKg += lopc;
      incSummary.totalDirectCostUSD += Number(inc.fireExplosionDetails?.directCostUSD || 0);

      if (inc.status === 'Closed' || inc.status === 'Administratively Closed') incSummary.closedCount++;
      if (inc.triage?.status === 'Pending' && inc.managerReviewDeadline && now > new Date(inc.managerReviewDeadline)) {
        incSummary.overdueTriageCount++;
      }
      if (inc.phaBowTieLink?.phaRevalidationRequired && inc.phaBowTieLink?.revalidationStatus !== 'Completed') {
        incSummary.phaRevalidationPendingCount++;
      }

      const dt = new Date(inc.dateTime || inc.createdAt || now);
      const mKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const mLabel = `${MONTH_NAMES[dt.getMonth()]} ${dt.getFullYear()}`;
      if (!incMonthlyMap.has(mKey)) {
        incMonthlyMap.set(mKey, { monthKey: mKey, label: mLabel, tier1: 0, tier2: 0, tier3: 0, tier4: 0, nearMiss: 0, other: 0, pending: 0, total: 0, lopcKg: 0 });
      }
      const mEntry = incMonthlyMap.get(mKey);
      if (mEntry[bucket] !== undefined) mEntry[bucket]++;
      mEntry.total++;
      mEntry.lopcKg += lopc;

      (inc.barrierAnalysis || []).forEach((b) => {
        const layer = b.layerName || 'Unnamed Barrier';
        if (!barrierFailureMap.has(layer)) {
          barrierFailureMap.set(layer, { layerName: layer, barrierType: b.barrierType || 'Prevention', worked: 0, failed: 0, bypassed: 0, missing: 0 });
        }
        const br = barrierFailureMap.get(layer);
        if (b.status === 'Worked as Intended') br.worked++;
        else if (b.status === 'Failed / Degraded') br.failed++;
        else if (b.status === 'Bypassed / Defeated') br.bypassed++;
        else if (b.status === 'Missing / Not Installed') br.missing++;

        barrierRows.push({
          incidentNumber: inc.incidentNumber,
          plantZone: inc.plantZone || '',
          layerName: layer,
          barrierType: b.barrierType || '',
          safeguardTag: b.safeguardTag || '',
          status: b.status || '',
          failureReason: b.failureReason || ''
        });
      });

      incidentRows.push({
        incidentNumber: inc.incidentNumber,
        title: inc.title,
        dateTime: dt.toISOString().slice(0, 10),
        plantZone: inc.plantZone || '',
        equipmentTag: inc.equipmentTag || '',
        api754Category: rawCat,
        tier1SeverityPoints: Number(inc.api754Classification?.tier1SeverityPoints || 0),
        actualRelease: inc.isActualRelease || 'No',
        lopcQuantityKgHr: lopc,
        directCostUSD: Number(inc.fireExplosionDetails?.directCostUSD || 0),
        status: inc.status || '',
        triageStatus: inc.triage?.status || 'Pending',
        cftLeader: inc.cft?.leader?.name || '',
        phaRevalidationStatus: inc.phaBowTieLink?.revalidationStatus || 'Not Required'
      });
    });

    // Root Cause Pareto
    const rcTypeMap = new Map();
    const rootCauseRows = [];
    rootCauseNodes.forEach((n) => {
      const parentInc = incidentMap.get(String(n.incidentId));
      const k = n.rootCauseType || 'Unclassified';
      rcTypeMap.set(k, (rcTypeMap.get(k) || 0) + 1);
      rootCauseRows.push({
        incidentNumber: parentInc?.incidentNumber || '',
        plantZone: parentInc?.plantZone || '',
        whyLevel: n.whyLevel,
        rootCauseType: k,
        api754Category: n.api754Category || '',
        statement: n.statement || ''
      });
    });

    // Add Incident CAPAs into Unified Actions
    capas.forEach((c) => {
      const parentInc = incidentMap.get(String(c.incidentId));
      const normStatus = normalizeActionStatus(c.status);
      const due = c.targetDate ? new Date(c.targetDate) : null;
      const hasValidDue = due && !Number.isNaN(due.getTime());
      const isOverdue = normStatus !== 'Closed' && hasValidDue && now > due;
      const owner = String(c.assignee?.name || 'Unassigned').trim() || 'Unassigned';
      const dept = c.department || 'Operations';

      if (normStatus !== 'Closed') {
        const refDate = hasValidDue && now > due ? due : new Date(c.createdAt || now);
        const ageDays = Math.max(0, Math.floor((now - refDate) / (1000 * 60 * 60 * 24)));
        if (ageDays <= 30) agingBuckets['0-30d']++;
        else if (ageDays <= 60) agingBuckets['31-60d']++;
        else if (ageDays <= 90) agingBuckets['61-90d']++;
        else agingBuckets['90+d']++;
      }

      if (!ownerMap.has(owner)) {
        ownerMap.set(owner, { owner, total: 0, open: 0, overdue: 0, closed: 0, slips: 0 });
      }
      const oEntry = ownerMap.get(owner);
      oEntry.total++;
      if (normStatus === 'Closed') oEntry.closed++;
      else oEntry.open++;
      if (isOverdue) oEntry.overdue++;

      if (!deptActionMap.has(dept)) {
        deptActionMap.set(dept, { department: dept, total: 0, open: 0, overdue: 0, closed: 0 });
      }
      const dEntry = deptActionMap.get(dept);
      dEntry.total++;
      if (normStatus === 'Closed') dEntry.closed++;
      else dEntry.open++;
      if (isOverdue) dEntry.overdue++;

      unifiedActions.push({
        source: 'CAPA',
        refId: c.actionNumber || 'CAPA',
        title: c.description || 'CAPA Action',
        context: parentInc ? `${parentInc.incidentNumber} (${parentInc.plantZone || ''})` : 'Incident CAPA',
        owner,
        department: dept,
        dueDate: hasValidDue ? due.toISOString().slice(0, 10) : '',
        status: normStatus,
        isOverdue
      });
    });

    // Summarize Unified Actions
    const actionStatusCounts = { Open: 0, 'In Progress': 0, 'Pending Verification': 0, Closed: 0, Rework: 0, Overdue: 0 };
    unifiedActions.forEach((a) => {
      actionStatusCounts[a.status] = (actionStatusCounts[a.status] || 0) + 1;
      if (a.isOverdue) actionStatusCounts.Overdue++;
    });

    const totalActionsCount = unifiedActions.length;
    const closedActionsCount = actionStatusCounts.Closed;
    const actionClosureRate = totalActionsCount > 0 ? Math.round((closedActionsCount / totalActionsCount) * 100) : 100;

    // =========================================================
    // SECTION E: COMPOSITE PLANT PSM HEALTH SCORE (0 - 100)
    // =========================================================
    const totalRatedResidual = riskBands.residual.High + riskBands.residual.Medium + riskBands.residual.Low;
    const lowResidualRate = totalRatedResidual > 0
      ? Math.round(((riskBands.residual.Low + riskBands.residual.Medium * 0.5) / totalRatedResidual) * 100)
      : 100;

    const totalTriageRelevant = incSummary.total;
    const triageSlaRate = totalTriageRelevant > 0
      ? Math.round(((totalTriageRelevant - incSummary.overdueTriageCount) / totalTriageRelevant) * 100)
      : 100;

    const mocHealthRate = mocs.length > 0
      ? Math.round(((mocs.length - mocLongTempCount) / mocs.length) * 100)
      : 100;

    const psmHealthScore = Math.round(
      actionClosureRate * 0.35 +
      lowResidualRate * 0.30 +
      triageSlaRate * 0.20 +
      mocHealthRate * 0.15
    );

    res.json({
      filters: {
        availableFacilities,
        availableStudies: allStudies.map((s) => ({
          _id: s._id,
          studyName: s.studyName,
          facility: s.facility || s.plantUnit || ''
        }))
      },
      executiveSummary: {
        psmHealthScore,
        totalStudies: filteredStudies.length,
        totalNodes: nodes.length,
        totalScenarios: filteredScenarios.length,
        highInherentScenarios: riskBands.inherent.High,
        highResidualScenarios: riskBands.residual.High,
        totalActions: totalActionsCount,
        overdueActions: actionStatusCounts.Overdue,
        actionClosureRate,
        activeMocs: mocStatusMap.get('Active') || 0,
        totalMocs: mocs.length,
        mocLongTempCount,
        totalIncidents: incSummary.total,
        tier1And2Count: incSummary.tier1 + incSummary.tier2,
        phaRevalidationPendingCount: incSummary.phaRevalidationPendingCount
      },
      phaAnalytics: {
        studyStatusBreakdown: Array.from(studyStatusMap.entries()).map(([name, count]) => ({ name, count })),
        phaTypeBreakdown: Array.from(phaTypeMap.entries()).map(([name, count]) => ({ name, count })),
        riskBands,
        inherentMatrix,
        residualMatrix,
        safeguardMix,
        addProtectionMix,
        topRiskStudies: Array.from(studyRiskRollup.values())
          .sort((a, b) => (b.residualHigh - a.residualHigh) || (b.inherentHigh - a.inherentHigh))
          .slice(0, 12),
        topRiskNodes: Array.from(nodeRiskRollup.values())
          .sort((a, b) => (b.highResidual - a.highResidual) || (b.highInherent - a.highInherent))
          .slice(0, 10)
      },
      lopaAndBowtie: {
        lopa: lopaMetrics,
        bowtie: {
          ...bowtieMetrics,
          byType: Object.entries(bowtieMetrics.byType).map(([name, count]) => ({ name, count }))
        },
        incidentBarrierCorrelation: Array.from(barrierFailureMap.values())
          .map((b) => ({
            ...b,
            deficiencies: b.failed + b.bypassed + b.missing,
            totalChecks: b.worked + b.failed + b.bypassed + b.missing
          }))
          .sort((a, b) => b.deficiencies - a.deficiencies)
      },
      mocAnalytics: {
        totalMocs: mocs.length,
        statusBreakdown: Array.from(mocStatusMap.entries()).map(([name, count]) => ({ name, count })),
        stageFunnel: mocFunnelClean,
        riskBreakdown: Object.entries(mocRiskMap).map(([name, count]) => ({ name, count })),
        changeTypeBreakdown: Object.entries(mocTypeMap).map(([name, count]) => ({ name, count })),
        longRunningTempMocs: mocLongTempCount,
        totalRejections: mocTotalRejections,
        openQueries: mocOpenQueries,
        resolvedQueries: mocResolvedQueries,
        totalEstimatedCost: Math.round(mocTotalCost),
        departmentCosts: Array.from(mocDeptCostMap.values()).sort((a, b) => b.totalCost - a.totalCost)
      },
      actionAnalytics: {
        totalActions: totalActionsCount,
        phaActionCount: unifiedActions.filter((a) => a.source === 'PHA').length,
        capaActionCount: unifiedActions.filter((a) => a.source === 'CAPA').length,
        closureRate: actionClosureRate,
        statusCounts: actionStatusCounts,
        agingBuckets: Object.entries(agingBuckets).map(([bucket, count]) => ({ bucket, count })),
        totalDueDateSlips,
        byOwner: Array.from(ownerMap.values()).sort((a, b) => (b.overdue - a.overdue) || (b.open - a.open)).slice(0, 15),
        byDepartment: Array.from(deptActionMap.values()).sort((a, b) => b.total - a.total),
        recentOverdue: unifiedActions.filter((a) => a.isOverdue).slice(0, 20)
      },
      incidentAnalytics: {
        summary: {
          ...incSummary,
          totalLopcKg: Math.round(incSummary.totalLopcKg * 100) / 100,
          totalDirectCostUSD: Math.round(incSummary.totalDirectCostUSD)
        },
        monthlyTrend: Array.from(incMonthlyMap.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
        rootCausePareto: Array.from(rcTypeMap.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
      },
      exportDataset: {
        studies: Array.from(studyRiskRollup.values()),
        nodes: Array.from(nodeRiskRollup.values()),
        lopaScenarios: lopaRows,
        lopaGaps: lopaMetrics.highGapScenarios,
        bowtieBarriers: (bowties || []).flatMap((bt) => {
          const stName = studyMap.get(String(bt.studyId))?.studyName || 'Study';
          return (bt.barriers || []).map((b) => ({
            studyName: stName,
            eventName: bt.eventName || '',
            barrierType: b.barrier_type || '',
            threatOrConsequence: b.threat_or_consequence_name || '',
            category: b.type || 'Engg',
            availability: b.available_new || 'Available',
            escalationFactor: b.escalation_factor || '',
            recommendation: b.recommendation || '',
            status: b.status || 'Open'
          }));
        }),
        incidentBarriers: barrierRows,
        mocs: mocRows,
        mocStages: mocFunnelClean,
        mocDeptCosts: Array.from(mocDeptCostMap.values()).sort((a, b) => b.totalCost - a.totalCost),
        actions: unifiedActions,
        actionOwners: Array.from(ownerMap.values()).sort((a, b) => (b.overdue - a.overdue) || (b.open - a.open)),
        actionAging: Object.entries(agingBuckets).map(([bucket, count]) => ({ bucket, count })),
        incidents: incidentRows,
        rootCauses: rootCauseRows
      }
    });
  } catch (error) {
    console.error('Error generating unified PSM analytics:', error);
    res.status(500).json({ error: 'Failed to load unified PSM analytics: ' + error.message });
  }
};
