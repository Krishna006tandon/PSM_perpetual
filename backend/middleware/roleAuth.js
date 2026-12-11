const STUDY_EDITOR_ROLES = new Set([
  'admin',
  'superadmin',
  'owner',
  'scribe',
  'project manager'
]);

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'owner']);
const ACTION_OWNER_ROLES = new Set(['action owner', 'external consultant']);

const normalizeRole = (role) => String(role || '').trim().toLowerCase();

const isStudyEditor = (role) => STUDY_EDITOR_ROLES.has(normalizeRole(role));
const isAdminRole = (role) => ADMIN_ROLES.has(normalizeRole(role));
const isActionOwner = (role) => ACTION_OWNER_ROLES.has(normalizeRole(role));

const requireStudyEditor = (req, res, next) => {
  if (!req.user || !isStudyEditor(req.user.role)) {
    return res.status(403).json({
      message: 'Read-only access: Only Admin, Project Manager, or Scribe can modify study data.'
    });
  }
  next();
};

const requireAdmin = (req, res, next) => {
  if (!req.user || !isAdminRole(req.user.role)) {
    return res.status(403).json({
      message: 'Access denied: Only Admin can perform this action.'
    });
  }
  next();
};

module.exports = {
  normalizeRole,
  isStudyEditor,
  isAdminRole,
  isActionOwner,
  requireStudyEditor,
  requireAdmin
};
