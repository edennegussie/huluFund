/** Canonical display / dropdown order (matches ARCHITECTURE.md). */
export const STATUS_ORDER = {
  draft: 1,
  active: 2,
  paused: 3,
  hidden: 4,
  completed: 5,
  closed: 6,
  under_review: 7,
  removed: 8,
};

/** Mirrors backend PUBLIC_STATUSES: visible to everyone and open to comments/shares. */
export const PUBLIC_STATUSES = ['active', 'paused', 'completed', 'closed'];

export function statusOrderNumber(status) {
  return STATUS_ORDER[status] ?? 99;
}

/** Mirrors backend ORGANIZER_STATUS_TRANSITIONS — keep in sync. */
export const ORGANIZER_STATUS_TRANSITIONS = {
  draft: ['active', 'hidden'],
  hidden: ['draft', 'active'],
  active: ['paused', 'hidden', 'completed', 'closed'],
  paused: ['active', 'hidden', 'completed', 'closed'],
  closed: ['active', 'paused', 'completed'],
  completed: ['active', 'paused', 'closed'],
};

export function organizerNextStatuses(currentStatus) {
  const next = ORGANIZER_STATUS_TRANSITIONS[currentStatus] || [];
  return [...next].sort((a, b) => statusOrderNumber(a) - statusOrderNumber(b));
}

export function canOrganizerChangeStatus(currentStatus) {
  return organizerNextStatuses(currentStatus).length > 0;
}

/** i18n key suffix under myFundraisers.statusAction.* */
export function statusActionKey(fromStatus, toStatus) {
  const map = {
    'draft:active': 'publish',
    'draft:hidden': 'hideToEdit',
    'hidden:active': 'publish',
    'hidden:draft': 'backToDraft',
    'active:paused': 'pauseDonations',
    'active:completed': 'markComplete',
    'active:closed': 'close',
    'active:hidden': 'hideToEdit',
    'paused:active': 'resumeDonations',
    'paused:closed': 'close',
    'paused:completed': 'markComplete',
    'paused:hidden': 'hideToEdit',
    'closed:active': 'reopen',
    'closed:completed': 'markComplete',
    'closed:paused': 'pauseDonations',
    'completed:closed': 'close',
    'completed:active': 'reopen',
    'completed:paused': 'pauseDonations',
  };
  return map[`${fromStatus}:${toStatus}`] || toStatus;
}
