/** Canonical fundraiser status order (matches docs/ARCHITECTURE.md). */
export const FUNDRAISER_STATUS_ORDER = {
  draft: 1,
  active: 2,
  paused: 3,
  hidden: 4,
  completed: 5,
  closed: 6,
  under_review: 7,
  removed: 8,
};

/** Fundraiser statuses — state labels (badges, filters) */
export const FUNDRAISER_STATUSES = [
  { value: 'draft', label: 'Draft', order: 1 },
  { value: 'active', label: 'Active', order: 2 },
  { value: 'paused', label: 'Paused', order: 3 },
  { value: 'hidden', label: 'Hidden', order: 4 },
  { value: 'completed', label: 'Completed', order: 5 },
  { value: 'closed', label: 'Closed', order: 6 },
  { value: 'under_review', label: 'Under Review', order: 7 },
  { value: 'removed', label: 'Removed', order: 8 },
];

/** Action labels for the “Change fundraiser status” control */
const FUNDRAISER_STATUS_ACTIONS = {
  draft: 'Set as draft',
  active: 'Activate',
  paused: 'Pause',
  hidden: 'Hide',
  completed: 'Complete',
  closed: 'Close',
  under_review: 'Put under review',
  removed: 'Remove',
};

/** Content report statuses */
export const REPORT_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

export function statusOrderNumber(status) {
  return FUNDRAISER_STATUS_ORDER[status] ?? 99;
}

export function fundraiserStatusOptions({ includeRemoved = true, current } = {}) {
  const opts = FUNDRAISER_STATUSES.filter((s) => includeRemoved || s.value !== 'removed').map(
    (s) => ({
      value: s.value,
      order: s.order,
      label: `${s.order}. ${FUNDRAISER_STATUS_ACTIONS[s.value] || s.label}`,
    })
  );

  if (current && !opts.some((s) => s.value === current)) {
    const fallback = FUNDRAISER_STATUSES.find((s) => s.value === current);
    const order = statusOrderNumber(current);
    opts.push({
      value: current,
      order,
      label: `${order}. ${
        FUNDRAISER_STATUS_ACTIONS[current] ||
        fallback?.label ||
        String(current).replace(/_/g, ' ')
      }`,
    });
  }

  return opts.sort((a, b) => a.order - b.order);
}
