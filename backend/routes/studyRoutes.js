const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Study = require('../models/Study');
const auth = require('../middleware/auth');
const checkStudyAccess = require('../middleware/checkStudyAccess');
const { requireStudyEditor, requireAdmin, requireNotActionOwner, isAdminRole } = require('../middleware/roleAuth');
const { buildHazopReportData, buildAttachment10PdfBuffer } = require('../services/hazopReportService');
const {
  exportStudyBackupData,
  importStudyBackupData,
  initChunkedStudyImport,
  importBackupChunk,
  deleteStudyCascade
} = require('../services/studyBackupService');

// Multer storage for Client Logo uploads
const clientLogoStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const dir = path.join(__dirname, '..', 'uploads', 'client-logos');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const uploadClientLogo = multer({ storage: clientLogoStorage });

// Apply auth middleware to all study routes
router.use(auth);
router.use((req, res, next) => (req.method === 'GET' ? next() : requireStudyEditor(req, res, next)));

// Helper: build query for studies accessible to the authenticated user (supports cross-company TeamMember invites)
async function buildAccessibleStudiesQuery(userId, companyCode) {
  const User = require('../models/User');
  const TeamMember = require('../models/TeamMember');

  const user = await User.findById(userId);
  const userRole = (user && user.role) ? user.role.toLowerCase() : '';
  if (user && (userRole === 'admin' || userRole === 'superadmin' || userRole === 'owner')) {
    return { companyCode };
  }

  const userEmail = (user && user.email) ? user.email.trim() : '';
  if (!userEmail) return { companyCode, owner: '__none__' };

  const escapedEmail = userEmail.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const memberships = await TeamMember.find({
    email: { $regex: new RegExp(`^${escapedEmail}$`, 'i') }
  }).select('studyId');
  const studyIds = memberships.map(m => m.studyId);

  return {
    $or: [
      { _id: { $in: studyIds } },
      { companyCode, owner: { $regex: new RegExp(`^${escapedEmail}$`, 'i') } }
    ]
  };
}

async function attachMyRoleToStudies(studies, userId) {
  const User = require('../models/User');
  const TeamMember = require('../models/TeamMember');

  const user = await User.findById(userId).select('role email').lean();
  const userRole = user?.role || '';
  const lowerRole = userRole.trim().toLowerCase();
  const isOrgAdmin = ['admin', 'superadmin', 'owner'].includes(lowerRole);

  if (isOrgAdmin || !user?.email || studies.length === 0) {
    return studies.map(s => {
      const obj = s.toObject ? s.toObject() : { ...s };
      obj.myRole = userRole;
      return obj;
    });
  }

  const studyIds = studies.map(s => s._id);
  const escapedEmail = user.email.trim().replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const memberships = await TeamMember.find({
    studyId: { $in: studyIds },
    email: { $regex: new RegExp(`^${escapedEmail}$`, 'i') }
  }).select('studyId role').lean();

  const roleByStudyId = new Map();
  memberships.forEach(m => roleByStudyId.set(String(m.studyId), m.role));

  return studies.map(s => {
    const obj = s.toObject ? s.toObject() : { ...s };
    obj.myRole = roleByStudyId.get(String(obj._id)) || userRole;
    return obj;
  });
}

// GET recent studies
router.get('/recent', async (req, res) => {
  try {
    const fetchAll = req.query.all === 'true';
    const limit = fetchAll ? 0 : (parseInt(req.query.limit) || 10);
    const filter = await buildAccessibleStudiesQuery(req.user.userId, req.user.companyCode);
    const query = Study.find(filter).sort({ lastAccessed: -1, updatedAt: -1 });
    const studies = limit > 0 ? await query.limit(limit) : await query;
    const enriched = await attachMyRoleToStudies(studies, req.user.userId);
    res.json(enriched);
  } catch (err) {
    console.error('Error fetching studies:', err);
    res.status(500).json({ message: err.message });
  }
});

// GET all accessible studies (flat list with project info)
router.get('/all', async (req, res) => {
  try {
    const filter = await buildAccessibleStudiesQuery(req.user.userId, req.user.companyCode);
    const studies = await Study.find(filter)
      .select('_id studyName projectName clientName facility plantUnit phaType studyStatus lastAccessed updatedAt')
      .sort({ projectName: 1, studyName: 1 });
    const enriched = await attachMyRoleToStudies(studies, req.user.userId);
    res.json(enriched);
  } catch (err) {
    console.error('Error fetching all studies:', err);
    res.status(500).json({ message: err.message });
  }
});

// GET /api/studies root fallback
router.get('/', async (req, res) => {
  try {
    const filter = await buildAccessibleStudiesQuery(req.user.userId, req.user.companyCode);
    const studies = await Study.find(filter)
      .select('_id studyName projectName clientName facility plantUnit phaType studyStatus lastAccessed updatedAt')
      .sort({ projectName: 1, studyName: 1 });
    const enriched = await attachMyRoleToStudies(studies, req.user.userId);
    res.json(enriched);
  } catch (err) {
    console.error('Error fetching all studies:', err);
    res.status(500).json({ message: err.message });
  }
});

// POST new study
router.post('/', async (req, res) => {
  const {
    studyName,
    studyCoordinator,
    contactInfo,
    facility,
    owner,
    plantUnit,
    phaType,
    studyStatus
  } = req.body;

  try {
    const newStudy = new Study({ companyCode: req.user.companyCode, studyName,
      studyCoordinator,
      contactInfo,
      facility,
      owner,
      plantUnit,
      phaType,
      studyStatus,
      lastAccessed: new Date()
    });

    const savedStudy = await newStudy.save();
    res.status(201).json(savedStudy);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// POST initialize chunked study backup import (stays small to pass any proxy buffer limit)
router.post('/import-backup/init', requireNotActionOwner, async (req, res) => {
  try {
    const result = await initChunkedStudyImport(req.body, req.user);
    res.status(201).json(result);
  } catch (err) {
    console.error('Error initializing chunked study import:', err);
    res.status(400).json({ message: err.message || 'Failed to initialize study import' });
  }
});

// POST append chunk of records during chunked study backup import
router.post('/import-backup/:studyId/chunk', checkStudyAccess, requireNotActionOwner, async (req, res) => {
  try {
    const result = await importBackupChunk(req.params.studyId, req.body, req.user);
    res.status(200).json(result);
  } catch (err) {
    console.error('Error importing backup chunk:', err);
    res.status(400).json({ message: err.message || 'Failed to import backup chunk' });
  }
});

// POST import full study backup (Excel backup parsed payload) into current user's account
router.post('/import-backup', requireNotActionOwner, async (req, res) => {
  try {
    const result = await importStudyBackupData(req.body, req.user);
    res.status(201).json(result);
  } catch (err) {
    console.error('Error importing study backup:', err);
    res.status(400).json({ message: err.message || 'Failed to import study backup' });
  }
});

// Apply checkStudyAccess middleware to routes targeting a specific study by ID
router.use('/:id', checkStudyAccess);

// GET study summary statistics
router.get('/:id/stats', async (req, res) => {
  try {
    const studyId = req.params.id;
    const Node = require('../models/Node');
    const Scenario = require('../models/Scenario');
    const StudyDocument = require('../models/StudyDocument');

    const [totalNodes, totalScenarios, totalRecommendations, totalDrawings] = await Promise.all([
      Node.countDocuments({ studyId }),
      Scenario.countDocuments({ studyId }),
      Scenario.countDocuments({
        studyId,
        $or: [
          { additionalProtection: { $exists: true, $regex: /\S/ } },
          { recommendationNo: { $exists: true, $regex: /\S/ } }
        ]
      }),
      StudyDocument.countDocuments({ studyId })
    ]);

    res.json({
      totalNodes,
      totalScenarios,
      totalRecommendations,
      totalDrawings
    });
  } catch (err) {
    console.error('Error fetching study stats:', err);
    res.status(500).json({ message: err.message });
  }
});

// GET single study by ID
router.get('/:id', async (req, res) => {
  try {
    const study = await Study.findById(req.params.id);
    if (!study) {
      return res.status(404).json({ message: 'Study not found' });
    }
    const [enriched] = await attachMyRoleToStudies([study], req.user.userId);
    res.json(enriched);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT update study
router.put('/:id', async (req, res) => {
  try {
    const { _id, __v, createdAt, updatedAt, ...updateFields } = req.body || {};
    const updatedStudy = await Study.findByIdAndUpdate(
      req.params.id,
      { $set: updateFields, lastAccessed: new Date() },
      { returnDocument: 'after', runValidators: true }
    );
    
    if (!updatedStudy) {
      return res.status(404).json({ message: 'Study not found' });
    }
    
    res.json(updatedStudy);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// GET parking checklist for a study
router.get('/:id/parking-checklist', async (req, res) => {
  try {
    const study = await Study.findById(req.params.id).select('parkingChecklist');
    if (!study) return res.status(404).json({ message: 'Study not found' });
    let items = study.parkingChecklist || [];

    // Fallback: If parkingChecklist is empty, check if any scenarios had checklistData
    if (items.length === 0) {
      const Scenario = require('../models/Scenario');
      const scs = await Scenario.find({ 
        studyId: req.params.id, 
        'checklistData.quickNotes': { $exists: true, $ne: '' } 
      }).select('checklistData order').lean();
      if (scs && scs.length > 0) {
        items = scs.map((sc, i) => ({
          _id: sc._id,
          quickNotes: (sc.checklistData && sc.checklistData.quickNotes) || '',
          customData: sc.checklistData || {},
          order: sc.order || i
        }));
      }
    }

    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST new parking checklist item
router.post('/:id/parking-checklist', async (req, res) => {
  try {
    const study = await Study.findById(req.params.id);
    if (!study) return res.status(404).json({ message: 'Study not found' });
    if (!study.parkingChecklist) study.parkingChecklist = [];
    const newItem = {
      quickNotes: req.body.quickNotes || '',
      customData: req.body.customData || req.body.checklistData || {},
      order: req.body.order !== undefined ? req.body.order : study.parkingChecklist.length
    };
    study.parkingChecklist.push(newItem);
    await study.save();
    const createdItem = study.parkingChecklist[study.parkingChecklist.length - 1];
    res.status(201).json(createdItem);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT update whole parking checklist array (or bulk save)
router.put('/:id/parking-checklist', async (req, res) => {
  try {
    const study = await Study.findById(req.params.id);
    if (!study) return res.status(404).json({ message: 'Study not found' });
    if (Array.isArray(req.body.items)) {
      study.parkingChecklist = req.body.items;
    } else if (Array.isArray(req.body)) {
      study.parkingChecklist = req.body;
    }
    await study.save();
    res.json(study.parkingChecklist);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT update single parking checklist item
router.put('/:id/parking-checklist/:itemId', async (req, res) => {
  try {
    const study = await Study.findById(req.params.id);
    if (!study) return res.status(404).json({ message: 'Study not found' });
    const item = study.parkingChecklist.id(req.params.itemId);
    if (!item) return res.status(404).json({ message: 'Item not found' });
    if (req.body.quickNotes !== undefined) item.quickNotes = req.body.quickNotes;
    if (req.body.customData) item.customData = req.body.customData;
    if (req.body.checklistData) item.customData = req.body.checklistData;
    if (req.body.order !== undefined) item.order = req.body.order;
    await study.save();
    res.json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE single parking checklist item
router.delete('/:id/parking-checklist/:itemId', async (req, res) => {
  try {
    const study = await Study.findById(req.params.id);
    if (!study) return res.status(404).json({ message: 'Study not found' });
    study.parkingChecklist.pull({ _id: req.params.itemId });
    await study.save();
    res.json({ message: 'Item deleted', id: req.params.itemId });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

const { sortNodes } = require('../utils/nodeSortHelper');

// GET full export data for a study
router.get('/:id/full-export-data', async (req, res) => {
  try {
    req.setTimeout(0);
    res.setTimeout(0);
    const studyId = req.params.id;
    const zlib = require('zlib');
    const Study = require('../models/Study');
    const TeamMember = require('../models/TeamMember');
    const Session = require('../models/Session');
    const StudyRevision = require('../models/StudyRevision');
    const StudyDocument = require('../models/StudyDocument');
    const Node = require('../models/Node');
    const Scenario = require('../models/Scenario');
    const Deviation = require('../models/Deviation');
    const Cause = require('../models/Cause');
    const RiskCriteria = require('../models/RiskCriteria');

    const study = await Study.findById(studyId).lean();
    if (!study) return res.status(404).json({ message: 'Study not found' });

    const teamMembers = await TeamMember.find({ studyId }).lean();
    const sessions = await Session.find({ studyId }).sort({ date: 1 }).lean();
    const revisions = await StudyRevision.find({ studyId }).sort({ revision: 1 }).lean();
    const documents = await StudyDocument.find({ studyId }).lean();
    const rawNodes = await Node.find({ studyId })
      .select('nodeNumber description intention boundary drawings order createdAt')
      .sort({ order: 1, createdAt: 1 })
      .lean();
    const nodes = sortNodes(rawNodes);

    const scenarioFilter = { studyId };
    if (req.query.nodeId) {
      scenarioFilter.nodeId = req.query.nodeId;
    }

    const scenarios = await Scenario.find(scenarioFilter)
      .select('-safeguardData -recommendationData -riskData -checklistData -actionTrackingData -lopaData')
      .populate('nodeId', 'nodeNumber description order')
      .populate('deviationId', 'deviationAuto guidewords parameter processFlowMaterial locationFrom locationTo')
      .populate('causeId', 'description')
      .sort({ order: 1 })
      .lean();

    let riskCriteria = await RiskCriteria.findOne({ studyId }).lean();
    if (!riskCriteria) {
      const riskCriteriaRoutes = require('./riskCriteriaRoutes');
      if (riskCriteriaRoutes.generateDefaultRiskCriteria) {
        riskCriteria = riskCriteriaRoutes.generateDefaultRiskCriteria(studyId);
      }
    }

    const payload = {
      study,
      teamMembers,
      sessions,
      revisions,
      documents,
      nodes,
      scenarios,
      riskCriteria
    };

    const acceptEncoding = req.headers['accept-encoding'] || '';
    if (acceptEncoding.includes('gzip')) {
      const rawJson = Buffer.from(JSON.stringify(payload));
      zlib.gzip(rawJson, (gzipErr, gzipped) => {
        if (gzipErr) {
          return res.json(payload);
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', gzipped.length);
        res.send(gzipped);
      });
    } else {
      res.json(payload);
    }
  } catch (err) {
    console.error('Error fetching full export data:', err);
    res.status(500).json({ message: err.message });
  }
});

// Bulk update sessions for a study
router.post('/:id/sessions', async (req, res) => {
  try {
    const Session = require('../models/Session');
    await Session.deleteMany({ studyId: req.params.id });
    const sessions = req.body.sessions.map(s => ({ ...s, studyId: req.params.id }));
    const inserted = await Session.insertMany(sessions);
    res.json(inserted);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Bulk update revisions for a study
router.post('/:id/revisions', async (req, res) => {
  try {
    const StudyRevision = require('../models/StudyRevision');
    await StudyRevision.deleteMany({ studyId: req.params.id });
    const revisions = req.body.revisions.map(r => ({ ...r, studyId: req.params.id }));
    const inserted = await StudyRevision.insertMany(revisions);
    res.json(inserted);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// POST upload Client Logo for Study Report header & cover
router.post('/:id/client-logo', checkStudyAccess, uploadClientLogo.single('logo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No logo file uploaded' });
    }

    const study = await Study.findById(req.params.id);
    if (!study) {
      return res.status(404).json({ message: 'Study not found' });
    }

    // Delete old client logo if present
    if (study.clientLogoPath) {
      const oldPath = path.join(__dirname, '..', study.clientLogoPath.replace(/^\//, ''));
      if (fs.existsSync(oldPath)) {
        try { fs.unlinkSync(oldPath); } catch (e) {}
      }
    }

    study.clientLogoPath = `/uploads/client-logos/${req.file.filename}`;
    await study.save();

    res.json({ clientLogoPath: study.clientLogoPath, study });
  } catch (err) {
    console.error('Error uploading client logo:', err);
    res.status(500).json({ message: err.message });
  }
});

// PUT update study report configuration & narrative fields
router.put('/:id/report-config', checkStudyAccess, async (req, res) => {
  try {
    const {
      reportConfig,
      clientName,
      siteLocation,
      facility,
      plantUnit,
      scope,
      objective,
      executiveSummary
    } = req.body || {};

    const updateDoc = { lastAccessed: new Date() };
    if (reportConfig && typeof reportConfig === 'object') {
      updateDoc.reportConfig = reportConfig;
    }
    if (clientName !== undefined) updateDoc.clientName = clientName;
    if (siteLocation !== undefined) updateDoc.siteLocation = siteLocation;
    if (facility !== undefined) updateDoc.facility = facility;
    if (plantUnit !== undefined) updateDoc.plantUnit = plantUnit;
    if (scope !== undefined) updateDoc.scope = scope;
    if (objective !== undefined) updateDoc.objective = objective;
    if (executiveSummary !== undefined) updateDoc.executiveSummary = executiveSummary;

    const updated = await Study.findByIdAndUpdate(
      req.params.id,
      { $set: updateDoc },
      { returnDocument: 'after', runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ message: 'Study not found' });
    }
    res.json(updated);
  } catch (err) {
    console.error('Error saving report config:', err);
    res.status(400).json({ message: err.message });
  }
});

// GET aggregated HAZOP Report data for a study
router.get('/:id/report-data', checkStudyAccess, async (req, res) => {
  try {
    const reportData = await buildHazopReportData(req.params.id);
    if (!reportData) {
      return res.status(404).json({ message: 'Study not found' });
    }
    res.json(reportData);
  } catch (err) {
    console.error('Error building HAZOP report data:', err);
    res.status(500).json({ message: err.message });
  }
});

// GET compiled full-page Attachment 10 (Node Marked P&IDs) PDF
router.get('/:id/attachment-10-pdf', checkStudyAccess, async (req, res) => {
  try {
    const result = await buildAttachment10PdfBuffer(req.params.id);
    if (!result) {
      return res.status(404).json({ message: 'Study not found' });
    }
    if (result.empty) {
      return res.status(404).json({ message: 'No Node Marked P&IDs uploaded yet.' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Attachment_10_Node_Marked_PIDs.pdf"');
    res.send(result.buffer);
  } catch (err) {
    console.error('Error building Attachment 10 PDF:', err);
    res.status(500).json({ message: err.message });
  }
});

// GET complete study backup JSON (all modules, custom maps, BowTies, Risk Criteria, Columns)
router.get('/:id/backup-export', requireNotActionOwner, async (req, res) => {
  try {
    req.setTimeout(0);
    res.setTimeout(0);
    const zlib = require('zlib');
    const payload = await exportStudyBackupData(req.params.id);
    if (!payload) {
      return res.status(404).json({ message: 'Study not found' });
    }

    const acceptEncoding = req.headers['accept-encoding'] || '';
    if (acceptEncoding.includes('gzip')) {
      const rawJson = Buffer.from(JSON.stringify(payload));
      zlib.gzip(rawJson, (gzipErr, gzipped) => {
        if (gzipErr) return res.json(payload);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', gzipped.length);
        res.send(gzipped);
      });
    } else {
      res.json(payload);
    }
  } catch (err) {
    console.error('Error exporting study backup:', err);
    res.status(500).json({ message: err.message });
  }
});

// DELETE a study and all associated records (Admin only)
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const study = await Study.findById(req.params.id).select('companyCode studyName');
    if (!study) {
      return res.status(404).json({ message: 'Study not found' });
    }
    const roleLower = String(req.user.role || '').trim().toLowerCase();
    if (roleLower !== 'superadmin' && study.companyCode && req.user.companyCode && study.companyCode !== req.user.companyCode) {
      return res.status(403).json({ message: 'Access denied: Cannot delete another organization study.' });
    }

    await deleteStudyCascade(req.params.id);
    res.json({
      success: true,
      message: `Study "${study.studyName}" deleted successfully.`,
      studyId: req.params.id
    });
  } catch (err) {
    console.error('Error deleting study:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
