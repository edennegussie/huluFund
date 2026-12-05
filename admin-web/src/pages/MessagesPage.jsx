import { useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import { api, formatDate } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import RefTag from '../components/RefTag';

const STATUS_FILTERS = [
  { value: 'new', label: 'New' },
  { value: 'read', label: 'Read' },
  { value: 'replied', label: 'Replied' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
];

export default function MessagesPage() {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ messages: [], pagination: { total: 0 } });
  const [selected, setSelected] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({ status, page: String(page), limit: '20' });
      const res = await api(`/api/admin/contact?${qs}`);
      setData(res);
      setSelected((prev) => {
        if (!prev) return null;
        return res.messages.find((m) => m.id === prev.id) || null;
      });
    } catch (err) {
      setError(err.message);
    }
  }, [status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('open');
  useEffect(() => {
    if (!openId) return;
    loadDetail(openId)
      .catch((err) => setError(err.message))
      .finally(() => setSearchParams({}, { replace: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  async function loadDetail(id) {
    const res = await api(`/api/admin/contact/${id}`);
    setSelected(res.message);
    return res.message;
  }

  async function setMessageStatus(id, next) {
    setBusyId(id);
    try {
      const res = await api(`/api/admin/contact/${id}`, {
        method: 'PATCH',
        body: { status: next },
      });
      setSelected(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function openMessage(message) {
    setReplyText('');
    setError('');
    try {
      const detail = await loadDetail(message.id);
      if (detail.status === 'new') {
        await setMessageStatus(detail.id, 'read');
      }
    } catch (err) {
      setError(err.message);
      setSelected(message);
    }
  }

  async function sendReply(e) {
    e.preventDefault();
    if (!selected || !selected.canReply || !replyText.trim()) return;
    setSending(true);
    setError('');
    try {
      const res = await api(`/api/admin/contact/${selected.id}/reply`, {
        method: 'POST',
        body: { body: replyText.trim() },
      });
      setSelected(res.message);
      setReplyText('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Messages</h1>
          <p className="muted page-sub">
            Contact inbox — in-app reply only when the sender was signed in.
          </p>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="split-layout messages-layout">
        <div className="table-panel">
          <div className="toolbar">
            <FilterButtonGroup
              aria-label="Message status"
              options={STATUS_FILTERS}
              value={status}
              onChange={(next) => {
                setStatus(next);
                setPage(1);
                setSelected(null);
                setReplyText('');
              }}
            />
          </div>
          <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>From</th>
                <th>Preview</th>
                <th>Status</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {data.messages.map((m) => (
                <tr
                  key={m.id}
                  className={selected?.id === m.id ? 'is-selected' : ''}
                  onClick={() => openMessage(m)}
                >
                  <td>
                    <strong>{m.name}</strong>
                    <div className="muted">{m.phone}</div>
                    <RefTag value={m.ref} />
                    <StatusBadge
                      status={m.canReply ? 'approved' : 'muted'}
                      label={m.canReply ? 'signed in' : 'guest'}
                    />
                  </td>
                  <td>
                    <div className="clamp">{m.message}</div>
                    {m.replyCount > 0 ? (
                      <div className="muted reply-count">
                        {m.replyCount} {m.replyCount === 1 ? 'reply' : 'replies'}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <StatusBadge status={m.status} />
                  </td>
                  <td>{formatDate(m.createdAt)}</td>
                </tr>
              ))}
              {!data.messages.length ? (
                <tr>
                  <td colSpan={4} className="empty">
                    No messages in this filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          </div>
          <Pagination page={page} limit={20} total={data.pagination.total} onChange={setPage} />
        </div>

        <aside className="detail-panel">
          {selected ? (
            <>
              <div className="message-meta">
                <div className="action-row">
                  <StatusBadge status={selected.status} />
                  <StatusBadge
                    status={selected.canReply ? 'approved' : 'muted'}
                    label={selected.canReply ? 'signed in' : 'guest'}
                  />
                </div>
                <span className="muted">{formatDate(selected.createdAt)}</span>
              </div>
              <h2>{selected.name}</h2>
              <p className="muted">
                Phone:{' '}
                <a href={`tel:${selected.phone}`} className="phone-link">
                  {selected.phone}
                </a>
              </p>
              {selected.user ? (
                <p className="muted">
                  Account:{' '}
                  {[selected.user.firstName, selected.user.lastName].filter(Boolean).join(' ') ||
                    'Signed-in user'}
                  {selected.user.email ? ` · ${selected.user.email}` : ''}
                  <br />
                  User ID: <code>{selected.user.id}</code>
                </p>
              ) : (
                <p className="muted">Guest submission — no account linked for in-app reply.</p>
              )}

              <div className="thread">
                <div className="thread-item thread-user">
                  <div className="thread-label">User</div>
                  <div className="message-body">{selected.message}</div>
                </div>

                {(selected.replies || []).map((reply) => (
                  <div key={reply.id} className="thread-item thread-staff">
                    <div className="thread-label">
                      {reply.author.firstName} {reply.author.lastName}
                      <span className="muted"> · {formatDate(reply.createdAt)}</span>
                    </div>
                    <div className="message-body reply-body">{reply.body}</div>
                  </div>
                ))}
              </div>

              {selected.canReply ? (
                <form className="reply-form" onSubmit={sendReply}>
                  <label>
                    Reply to {selected.name}
                    <textarea
                      rows={4}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply — they will see it in Messages…"
                      required
                      maxLength={5000}
                    />
                  </label>
                  <div className="action-row">
                    <button
                      type="submit"
                      className="btn primary sm"
                      disabled={sending || !replyText.trim()}
                    >
                      {sending ? 'Sending…' : 'Send reply'}
                    </button>
                    {selected.status !== 'archived' ? (
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busyId === selected.id}
                        onClick={() => setMessageStatus(selected.id, 'archived')}
                      >
                        Archive
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busyId === selected.id}
                        onClick={() => setMessageStatus(selected.id, 'read')}
                      >
                        Unarchive
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <div className="guest-reply-note">
                  <p className="muted">
                    This message came from a guest (not signed in). In-app replies are disabled.
                    Call or text them at the phone number above if you need to follow up.
                  </p>
                  <div className="action-row">
                    {selected.status !== 'archived' ? (
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busyId === selected.id}
                        onClick={() => setMessageStatus(selected.id, 'archived')}
                      >
                        Archive
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busyId === selected.id}
                        onClick={() => setMessageStatus(selected.id, 'read')}
                      >
                        Unarchive
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="muted">Select a message to read and reply.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
