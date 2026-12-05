import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';
import StatusBadge from './StatusBadge';

/**
 * Verification is a trust flag only: a fundraiser is verified or not verified.
 * Neither action changes the fundraiser status.
 */
export default function FundraiserVerificationActions({
  fundraiser,
  busy,
  onPatch,
  onReview,
  onRequestChanges,
  size = 'sm',
  showCard = false,
}) {
  const { user } = useAuth();
  const [requestOpen, setRequestOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [sending, setSending] = useState(false);

  if (!fundraiser) return null;

  const btn = `btn ${size}`;
  const isVerified = Boolean(fundraiser.isVerified);
  const canVerify = canDo(user, 'fundraiserVerification', 'verify');
  const canRequest = canDo(user, 'fundraiserVerification', 'requestChanges');

  if (!showCard) {
    return onReview && canDo(user, 'fundraiserVerification', 'review') ? (
      <div className="action-row">
        <button type="button" className={`${btn} ghost`} onClick={onReview}>
          Review
        </button>
      </div>
    ) : null;
  }

  async function sendRequest(e) {
    e.preventDefault();
    if (message.trim().length < 10) return;
    setSending(true);
    setRequestError('');
    try {
      await onRequestChanges(message.trim());
      setSent(true);
      setMessage('');
      setRequestOpen(false);
    } catch (err) {
      setRequestError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="status-change-card">
      <div className="status-change-card-head">
        <span className="status-change-card-label">Verification</span>
        <StatusBadge status={isVerified ? 'verified' : 'not_verified'} />
      </div>

      <div className="action-row">
        {canVerify ? (
          <button
            type="button"
            className={`${btn} ${isVerified ? 'ghost' : 'primary'}`}
            disabled={busy}
            onClick={() => onPatch({ isVerified: !isVerified })}
          >
            {isVerified ? 'Remove verification' : 'Verify'}
          </button>
        ) : null}
        {canRequest && onRequestChanges ? (
          <button
            type="button"
            className={`${btn} ghost`}
            disabled={busy || sending}
            onClick={() => {
              setRequestOpen((open) => !open);
              setSent(false);
            }}
          >
            Request changes
          </button>
        ) : null}
      </div>

      {requestOpen ? (
        <form className="reply-form" onSubmit={sendRequest}>
          <label>
            Message to the organizer
            <textarea
              rows={4}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe what the organizer should change or add…"
              required
            />
          </label>
          <p className="muted">
            Sent to the organizer’s Messages inbox. The fundraiser status does not change.
          </p>
          {requestError ? <p className="form-error">{requestError}</p> : null}
          <div className="action-row">
            <button
              type="submit"
              className={`${btn} primary`}
              disabled={sending || message.trim().length < 10}
            >
              {sending ? 'Sending…' : 'Send request'}
            </button>
            <button type="button" className={`${btn} ghost`} onClick={() => setRequestOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      {sent ? <p className="muted">Change request sent to the organizer.</p> : null}
    </div>
  );
}
