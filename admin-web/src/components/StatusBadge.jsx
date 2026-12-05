const TONE = {
  open: 'warn',
  reviewing: 'info',
  resolved: 'ok',
  dismissed: 'muted',
  pending: 'warn',
  approved: 'ok',
  rejected: 'danger',
  resubmit: 'info',
  not_started: 'muted',
  active: 'ok',
  paused: 'warn',
  closed: 'warn',
  completed: 'info',
  draft: 'muted',
  under_review: 'warn',
  removed: 'danger',
  deleted: 'danger',
  hidden: 'muted',
  new: 'warn',
  read: 'info',
  replied: 'ok',
  archived: 'muted',
  processing: 'info',
  paid: 'ok',
  failed: 'danger',
  cancelled: 'muted',
  member: 'info',
  fundraiser: 'info',
  manager: 'info',
  super_admin: 'ok',
  admin: 'ok',
  verified: 'ok',
  not_verified: 'muted',
};

const LABELS = {
  pending: 'Pending',
  under_review: 'Under Review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
  open: 'Pending',
  reviewing: 'Under Review',
  verified: 'Verified',
  not_verified: 'Not verified',
  draft: 'Draft',
  hidden: 'Hidden',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  closed: 'Closed',
  removed: 'Removed',
  deleted: 'Deleted',
};

export default function StatusBadge({ status, label }) {
  if (!status && !label) return null;
  const tone = TONE[status] || 'muted';
  const text = label || LABELS[status] || String(status).replace(/_/g, ' ');
  return <span className={`badge badge-${tone}`}>{text}</span>;
}
