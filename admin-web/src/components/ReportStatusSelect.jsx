import { REPORT_STATUSES } from '../lib/statuses';
import StatusChangeCard from './StatusChangeCard';

/**
 * Report status — STATUS badge + Change status + save (matches fundraiser control).
 */
export default function ReportStatusSelect({
  value,
  busy,
  onChange,
  allowTakeDownResolve = false,
  canChange = true,
}) {
  const options = [...REPORT_STATUSES];
  if (allowTakeDownResolve) {
    options.splice(3, 0, {
      value: 'resolved:takedown',
      label: 'Resolved (take down)',
    });
  }

  function save(draft) {
    if (draft === 'resolved:takedown') {
      onChange({
        status: 'resolved',
        hideTarget: true,
        resolutionNotes: 'Taken down after staff review',
      });
      return;
    }
    if (draft === value) return;
    const body = { status: draft };
    if (draft === 'dismissed') {
      body.resolutionNotes = 'No action needed';
    }
    onChange(body);
  }

  return (
    <StatusChangeCard
      label="Reported content details"
      title="Update status"
      placeholder="Choose a new status"
      status={value}
      options={options}
      busy={busy}
      canChange={canChange}
      compareTo={value}
      onSave={save}
    />
  );
}
