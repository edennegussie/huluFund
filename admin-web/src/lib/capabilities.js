/**
 * Admin capability matrix by role.
 *
 * manager + super_admin share day-to-day ops.
 * super_admin alone manages staff and policy take-downs outside the reports queue.
 */

export function isSuperAdminRole(role) {
  return role === 'super_admin' || role === 'admin';
}

export function isManagerRole(role) {
  return role === 'manager';
}

export function isStaffRole(role) {
  return isSuperAdminRole(role) || isManagerRole(role);
}

/** What staff can do on each console area */
export const CAPABILITIES = {
  // Catalog — lifecycle of published/draft fundraisers
  fundraisers: {
    view: true,
    pauseResume: true,
    closeReopen: true,
    deleteRestore: true,
    // Policy take-down (status = removed) outside report flow
    takeDown: 'super_admin',
  },

  // Proactive credibility / evidence review
  fundraiserVerification: {
    review: true,
    verify: true,
    requestChanges: true,
  },

  // Proactive identity (KYC)
  identityVerification: {
    approve: true,
    askResubmit: true,
    reject: true,
  },

  // Reactive user reports
  reportedFundraisers: {
    view: true,
    markReviewing: true,
    dismiss: true,
    takeDownResolve: true,
  },
  reportedComments: {
    view: true,
    markReviewing: true,
    dismiss: true,
    hideResolve: true,
    unhide: true,
  },

  // Account management (members only)
  users: {
    view: true,
    deactivate: true,
    openIdentity: true,
  },

  // Contact inbox
  messages: {
    reply: true,
    archive: true,
  },

  // Internal admin accounts
  staff: {
    manage: 'super_admin',
  },
};

export function can(user, capability) {
  if (!user || !isStaffRole(user.role)) return false;
  if (capability === true) return true;
  if (capability === 'super_admin') return isSuperAdminRole(user.role);
  if (capability === 'manager') return isManagerRole(user.role) || isSuperAdminRole(user.role);
  return false;
}

export function canDo(user, area, action) {
  const cap = CAPABILITIES[area]?.[action];
  if (cap === undefined) return false;
  return can(user, cap);
}
