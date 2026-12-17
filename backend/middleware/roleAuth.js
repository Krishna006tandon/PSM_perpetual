const mongoose = require('mongoose');
const TeamMember = require('../models/TeamMember');

const STUDY_EDITOR_ROLES = new Set([
  'admin',
  'superadmin',
  'owner',
  'scribe',
  'project manager'
]);

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'owner']);
const ACTION_OWNER_ROLES = new Set(['action owner', 'external consultant']);
const MANAGER_ROLES = new Set(['manager']);

const normalizeRole = (role) => String(role || '').trim().toLowerCase();

const isStudyEditor = (role) => STUDY_EDITOR_ROLES.has(normalizeRole(role));
const isAdminRole = (role) => ADMIN_ROLES.has(normalizeRole(role));
const isActionOwner = (role) => ACTION_OWNER_ROLES.has(normalizeRole(role));
const isManagerRole = (role) => MANAGER_ROLES.has(normalizeRole(role));

async function resolveEffectiveRole(req) {
  if (!req.user) return '';
  if (isAdminRole(req.user.role)) return req.user.role;
  if (req.studyRole) return req.studyRole;

  let studyId = req.studyId || req.params?.studyId || req.params?.targetStudyId || null;

  // Fallback for routes mounted without checkStudyAccess (e.g., /api/columns, /api/documents, /api/risk-criteria, /api/bowtie/detail/:id)
  if (!studyId && req.params?.id && mongoose.Types.ObjectId.isValid(req.params.id)) {
    const base = req.baseUrl || '';
    const candidateId = req.params.id;
    if (base.includes('/api/studies')) {
      studyId = candidateId;
    } else if (base.includes('/api/documents')) {
      const StudyDocument = require('../models/StudyDocument');
      const doc = await StudyDocument.findById(candidateId).select('studyId').lean();
      if (doc?.studyId) studyId = doc.studyId;
    } else if (base.includes('/api/bowtie')) {
      const BowTie = require('../models/BowTie');
      const bt = await BowTie.findById(candidateId).select('studyId').lean();
      if (bt?.studyId) studyId = bt.studyId;
    } else if (base.includes('/api/scenarios')) {
      const Scenario = require('../models/Scenario');
      const sc = await Scenario.findById(candidateId).select('studyId').lean();
      if (sc?.studyId) studyId = sc.studyId;
    } else if (base.includes('/api/nodes')) {
      const Node = require('../models/Node');
      const n = await Node.findById(candidateId).select('studyId').lean();
      if (n?.studyId) studyId = n.studyId;
    } else if (base.includes('/api/deviations')) {
      const Deviation = require('../models/Deviation');
      const d = await Deviation.findById(candidateId).select('studyId').lean();
      if (d?.studyId) studyId = d.studyId;
    } else if (base.includes('/api/causes')) {
      const Cause = require('../models/Cause');
      const c = await Cause.findById(candidateId).select('studyId').lean();
      if (c?.studyId) studyId = c.studyId;
    } else if (base.includes('/api/teams')) {
      const tm = await TeamMember.findById(candidateId).select('studyId').lean();
      if (tm?.studyId) studyId = tm.studyId;
    }
  }

  // Also check explicit studyId inside URL path if router.use ran before param parsing
  if (!studyId && req.path) {
    const segments = req.path.split('/').filter(Boolean);
    const firstSeg = segments[0];
    if (firstSeg && mongoose.Types.ObjectId.isValid(firstSeg)) {
      const base = req.baseUrl || '';
      if (base.includes('/api/studies') || base.includes('/api/columns') || base.includes('/api/risk-criteria')) {
        studyId = firstSeg;
      } else if (base.includes('/api/documents')) {
        const StudyDocument = require('../models/StudyDocument');
        const doc = await StudyDocument.findById(firstSeg).select('studyId').lean();
        studyId = doc?.studyId || firstSeg;
      } else if (base.includes('/api/nodes')) {
        const Node = require('../models/Node');
        const node = await Node.findById(firstSeg).select('studyId').lean();
        studyId = node?.studyId || firstSeg;
      } else if (base.includes('/api/deviations')) {
        const Deviation = require('../models/Deviation');
        const dev = await Deviation.findById(firstSeg).select('studyId').lean();
        studyId = dev?.studyId || firstSeg;
      } else if (base.includes('/api/causes')) {
        const Cause = require('../models/Cause');
        const cause = await Cause.findById(firstSeg).select('studyId').lean();
        studyId = cause?.studyId || firstSeg;
      } else if (base.includes('/api/teams')) {
        const tm = await TeamMember.findById(firstSeg).select('studyId').lean();
        studyId = tm?.studyId || firstSeg;
      } else if (base.includes('/api/bowtie') && req.path.includes('/detail/')) {
        const detailId = segments[1];
        if (detailId && mongoose.Types.ObjectId.isValid(detailId)) {
          const BowTie = require('../models/BowTie');
          const bt = await BowTie.findById(detailId).select('studyId').lean();
          if (bt?.studyId) studyId = bt.studyId;
        }
      } else if (base.includes('/api/bowtie') && req.path.includes('/study/')) {
        const stId = segments[1];
        if (stId && mongoose.Types.ObjectId.isValid(stId)) studyId = stId;
      }
    } else if (firstSeg === 'reorder' && req.body && typeof req.body === 'object') {
      const base = req.baseUrl || '';
      const lookupFirstStudyId = async (Model, items) => {
        const firstId = Array.isArray(items) && items[0] ? (items[0].id || items[0]._id) : null;
        if (firstId && mongoose.Types.ObjectId.isValid(firstId)) {
          const doc = await Model.findById(firstId).select('studyId').lean();
          return doc?.studyId || null;
        }
        return null;
      };
      if (base.includes('/api/nodes')) {
        studyId = await lookupFirstStudyId(require('../models/Node'), req.body.nodes);
      } else if (base.includes('/api/deviations')) {
        studyId = await lookupFirstStudyId(require('../models/Deviation'), req.body.deviations);
      } else if (base.includes('/api/causes')) {
        studyId = await lookupFirstStudyId(require('../models/Cause'), req.body.causes);
      } else if (base.includes('/api/documents')) {
        studyId = await lookupFirstStudyId(require('../models/StudyDocument'), req.body.documents);
      }
    }
  }

  if (studyId && mongoose.Types.ObjectId.isValid(studyId) && req.user.email) {
    const escaped = String(req.user.email).trim().replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const membership = await TeamMember.findOne({
      studyId,
      email: { $regex: new RegExp(`^${escaped}$`, 'i') }
    }).select('role').lean();
    if (membership?.role) {
      req.studyRole = membership.role;
      return membership.role;
    }
  }

  return req.user.role || '';
}

const requireStudyEditor = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const effectiveRole = await resolveEffectiveRole(req);
    if (!isStudyEditor(effectiveRole)) {
      return res.status(403).json({
        message: 'Read-only access: Only Admin, Project Manager, or Scribe can modify study data.'
      });
    }
    next();
  } catch (err) {
    console.error('Role authorization error:', err);
    res.status(500).json({ message: 'Authorization check failed' });
  }
};

const requireAdmin = (req, res, next) => {
  if (!req.user || !isAdminRole(req.user.role)) {
    return res.status(403).json({
      message: 'Access denied: Only Admin can perform this action.'
    });
  }
  next();
};

const requireNotActionOwner = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    const effectiveRole = await resolveEffectiveRole(req);
    if (isActionOwner(effectiveRole)) {
      return res.status(403).json({
        message: 'Access denied: Action Owner cannot import or download studies.'
      });
    }
    next();
  } catch (err) {
    console.error('Role authorization error:', err);
    res.status(500).json({ message: 'Authorization check failed' });
  }
};

module.exports = {
  normalizeRole,
  isStudyEditor,
  isAdminRole,
  isActionOwner,
  isManagerRole,
  resolveEffectiveRole,
  requireStudyEditor,
  requireAdmin,
  requireNotActionOwner
};
