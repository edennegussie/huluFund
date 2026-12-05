import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { canDo, isSuperAdminRole } from '../lib/capabilities';
import { fundraiserStatusOptions } from '../lib/statuses';
import ConfirmModal from './ConfirmModal';
import StatusBadge from './StatusBadge';
import StatusChangeCard from './StatusChangeCard';

/**
 * Catalog / detail actions for fundraisers.
 * - Table: View (+ Delete/Restore when showDelete)
 * - Detail (`showStatusControl`): StatusChangeCard + Delete/Restore
 */
export default function FundraiserLifecycleActions({
  fundraiser,
  busy,
  onPatch,
  onView,
  size = 'sm',
  showStatusControl = false,
  showDelete = true,
}) {
  const { user } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!fundraiser) return null;

  const btn = `btn ${size}`;
  const deleted = Boolean(fundraiser.deletedAt);
  const canChangeStatus =
    !deleted &&
    (canDo(user, 'fundraisers', 'pauseResume') ||
      canDo(user, 'fundraisers', 'closeReopen') ||
      canDo(user, 'fundraisers', 'takeDown'));

  const statusOptions = fundraiserStatusOptions({
    includeRemoved: isSuperAdminRole(user?.role) || fundraiser.status === 'removed',
    current: fundraiser.status,
  });

  const deleteModal = (
    <ConfirmModal
      open={confirmDelete}
      title="Delete fundraiser?"
      message={`“${fundraiser.title}” will be deleted and hidden from public discovery. You can restore it later.`}
      confirmLabel="Delete"
      danger
      busy={busy}
      onCancel={() => setConfirmDelete(false)}
      onConfirm={async () => {
        await onPatch({ deleted: true });
        setConfirmDelete(false);
      }}
    />
  );

  if (!showStatusControl) {
    return (
      <div className="action-row">
        {onView && canDo(user, 'fundraisers', 'view') ? (
          <button type="button" className={`${btn} ghost`} onClick={onView}>
            View
          </button>
        ) : null}

        {showDelete && canDo(user, 'fundraisers', 'deleteRestore') ? (
          deleted ? (
            <button
              type="button"
              className={`${btn} ghost`}
              disabled={busy}
              onClick={() => onPatch({ deleted: false })}
            >
              Restore
            </button>
          ) : (
            <button
              type="button"
              className={`${btn} danger`}
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </button>
          )
        ) : null}

        {showDelete ? deleteModal : null}
      </div>
    );
  }

  return (
    <div className="fundraiser-status-section">
      <StatusChangeCard
        label="Fundraiser"
        title="Change fundraiser status"
        placeholder="Choose a new fundraiser status"
        status={fundraiser.status}
        extraBadges={
          <>
            {deleted ? <StatusBadge status="deleted" /> : null}
            {fundraiser.closedByStaff ? (
              <StatusBadge status="muted" label="locked for organizer" />
            ) : null}
          </>
        }
        options={statusOptions}
        busy={busy}
        canChange={canChangeStatus}
        compareTo={fundraiser.status}
        onSave={(next) => onPatch({ status: next })}
      />

      {canDo(user, 'fundraisers', 'deleteRestore') ? (
        <div className="stacked-actions">
          {deleted ? (
            <button
              type="button"
              className={`${btn} ghost`}
              disabled={busy}
              onClick={() => onPatch({ deleted: false })}
            >
              Restore
            </button>
          ) : (
            <button
              type="button"
              className={`${btn} danger`}
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </button>
          )}
        </div>
      ) : null}

      {deleteModal}
    </div>
  );
}
