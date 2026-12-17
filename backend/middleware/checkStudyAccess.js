const mongoose = require('mongoose');
const User = require('../models/User');
const TeamMember = require('../models/TeamMember');
const Study = require('../models/Study');

module.exports = async function(req, res, next) {
  try {
    const user = req._authUser || await User.findById(req.user.userId).select('role email companyCode').lean();
    const userRole = (user && user.role) ? user.role.trim().toLowerCase() : '';
    const isOrgAdmin = Boolean(user && (userRole === 'admin' || userRole === 'superadmin' || userRole === 'owner'));

    // Determine the study ID from the request
    let studyId = null;

    if (req.params.studyId) {
      studyId = req.params.studyId;
    } else if (req.baseUrl && req.baseUrl.includes('/api/studies') && req.params.id) {
      studyId = req.params.id;
    }

    if (!studyId) {
      if (isOrgAdmin) req.studyRole = user.role;
      return next();
    }

    if (!mongoose.Types.ObjectId.isValid(studyId)) {
      if (isOrgAdmin) return next();
      return res.status(400).json({ message: 'Invalid Study ID format' });
    }

    // Check if user belongs to same companyCode as study
    let studyDoc = await Study.findById(studyId).select('companyCode').lean();

    // Some routes mount /:studyId middleware before /:id item routes (e.g. PUT /api/scenarios/:id).
    // If no Study matches studyId, resolve the parent studyId from the item document.
    if (!studyDoc && req.baseUrl) {
      let itemDoc = null;
      if (req.baseUrl.includes('/api/scenarios')) {
        const Scenario = require('../models/Scenario');
        itemDoc = await Scenario.findById(studyId).select('studyId').lean();
      } else if (req.baseUrl.includes('/api/deviations')) {
        const Deviation = require('../models/Deviation');
        itemDoc = await Deviation.findById(studyId).select('studyId').lean();
      } else if (req.baseUrl.includes('/api/causes')) {
        const Cause = require('../models/Cause');
        itemDoc = await Cause.findById(studyId).select('studyId').lean();
      } else if (req.baseUrl.includes('/api/nodes')) {
        const Node = require('../models/Node');
        itemDoc = await Node.findById(studyId).select('studyId').lean();
      } else if (req.baseUrl.includes('/api/teams')) {
        const TeamMember = require('../models/TeamMember');
        itemDoc = await TeamMember.findById(studyId).select('studyId').lean();
      } else if (req.baseUrl.includes('/api/bowtie')) {
        const BowTie = require('../models/BowTie');
        itemDoc = await BowTie.findById(studyId).select('studyId').lean();
      }
      if (itemDoc && itemDoc.studyId) {
        studyId = itemDoc.studyId;
        studyDoc = await Study.findById(studyId).select('companyCode').lean();
      }
    }

    req.studyId = String(studyId);

    if (isOrgAdmin) {
      req.studyRole = user.role;
      return next(); // Admins / SuperAdmins can access any study
    }

    const userEmail = user && user.email ? user.email.trim() : '';
    const membership = userEmail
      ? await TeamMember.findOne({
          studyId: studyId,
          email: { $regex: new RegExp(`^${userEmail.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}$`, 'i') }
        }).select('role').lean()
      : null;

    req.studyRole = (membership && membership.role) ? membership.role : (user ? user.role : '');

    if (studyDoc && user && studyDoc.companyCode && user.companyCode && 
        studyDoc.companyCode.trim().toLowerCase() === user.companyCode.trim().toLowerCase()) {
      return next();
    }

    if (!userEmail) {
      return res.status(403).json({ message: 'Access denied: User email not found.' });
    }
    
    if (!membership) {
      return res.status(403).json({ message: 'Access denied: You are not a team member of this study.' });
    }
    
    next();
  } catch (err) {
    console.error('Study Access Check Error:', err);
    res.status(500).json({ message: 'Internal server error during access check' });
  }
};
