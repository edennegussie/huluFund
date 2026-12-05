const { authRequired } = require('./auth');

const STAFF_ROLES = new Set(['super_admin', 'manager', 'admin']);
const SUPER_ADMIN_ROLES = new Set(['super_admin', 'admin']);
/** Legacy donor/organizer treated as public members during/after migration. */
const PUBLIC_ACCOUNT_ROLES = new Set(['member', 'donor', 'organizer']);

function isStaffRole(role) {
  return STAFF_ROLES.has(role);
}

function isSuperAdminRole(role) {
  return SUPER_ADMIN_ROLES.has(role);
}

function isPublicAccountRole(role) {
  return PUBLIC_ACCOUNT_ROLES.has(role);
}

function requireStaff(req, res, next) {
  return authRequired(req, res, () => {
    if (!isStaffRole(req.user?.role)) {
      return res.status(403).json({ error: 'Staff access required' });
    }
    return next();
  });
}

function requireSuperAdmin(req, res, next) {
  return authRequired(req, res, () => {
    if (!isSuperAdminRole(req.user?.role)) {
      return res.status(403).json({ error: 'Super admin access required' });
    }
    return next();
  });
}

module.exports = {
  STAFF_ROLES,
  SUPER_ADMIN_ROLES,
  PUBLIC_ACCOUNT_ROLES,
  isStaffRole,
  isSuperAdminRole,
  isPublicAccountRole,
  requireStaff,
  requireSuperAdmin,
};
