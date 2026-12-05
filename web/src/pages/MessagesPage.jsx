import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import FetchSpinner from '../components/FetchSpinner';
import RefTag from '../components/RefTag';

function formatWhen(value) {
  if (!value) return '';
  return new Date(value).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortWhen(value) {
  if (!value) return '';
  const d = new Date(value);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function isFromHuluFund(thread) {
  if (!thread) return false;
  if (thread.origin === 'admin_notice') return true;
  if (thread.relatedReportId) return true;
  const name = String(thread.name || '').trim().toLowerCase();
  return name === 'hulufund' || name.startsWith('hulufund ');
}

function previewText(text, max = 90) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function peerDisplayName(peer, fallback) {
  if (!peer) return fallback;
  return [peer.firstName, peer.lastName].filter(Boolean).join(' ').trim() || fallback;
}

function MessageBubble({ side, label, when, refCode, children }) {
  return (
    <div className={`msg-row msg-row--${side}`}>
      <div className={`msg-bubble msg-bubble--${side}`}>
        <header className="msg-bubble-head">
          <strong>{label}</strong>
          <time dateTime={when}>{formatWhen(when)}</time>
        </header>
        {refCode ? <RefTag value={refCode} /> : null}
        <p className="msg-bubble-body">{children}</p>
      </div>
    </div>
  );
}

function buildSupportConversations(messages, t) {
  const byKey = new Map();

  for (const thread of messages) {
    const fromHuluFund = isFromHuluFund(thread);
    const replies = [...(thread.replies || [])].sort(
      (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );

    let key;
    let title;
    let subtitle;

    if (fromHuluFund) {
      key = 'support:hulufund';
      title = t('messages.fromAdmin');
      subtitle = t('messages.peerOfficial');
    } else {
      key = `support:thread:${thread.id}`;
      if (replies.length) {
        const last = replies[replies.length - 1];
        const staffName = `${last.author?.firstName || ''} ${last.author?.lastName || ''}`.trim();
        title = staffName || t('messages.peerSupport');
        subtitle = t('messages.peerSupport');
      } else {
        title = t('messages.peerSupport');
        subtitle = t('messages.waitingReply');
      }
    }

    if (!byKey.has(key)) {
      byKey.set(key, {
        id: key,
        kind: 'support',
        title,
        subtitle,
        unread: false,
        latestAt: thread.createdAt,
        preview: '',
        bubbles: [],
        contactThreadIds: [],
      });
    }

    const convo = byKey.get(key);
    if (fromHuluFund) {
      convo.title = t('messages.fromAdmin');
      convo.subtitle = t('messages.peerOfficial');
    } else if (replies.length) {
      const last = replies[replies.length - 1];
      const staffName = `${last.author?.firstName || ''} ${last.author?.lastName || ''}`.trim();
      if (staffName) convo.title = staffName;
      convo.subtitle = t('messages.peerSupport');
    }

    convo.contactThreadIds.push(thread.id);
    convo.bubbles.push({
      key: `t-${thread.id}`,
      refCode: thread.ref,
      side: fromHuluFund ? 'theirs' : 'mine',
      label: fromHuluFund ? t('messages.fromAdmin') : t('messages.youWrote'),
      when: thread.createdAt,
      body: thread.message,
      unread: Boolean(thread.unread),
    });

    for (const reply of replies) {
      const name = `${reply.author?.firstName || ''} ${reply.author?.lastName || ''}`.trim();
      convo.bubbles.push({
        key: `r-${reply.id}`,
        side: 'theirs',
        label: t('messages.staffReply', { name: name || t('messages.fromAdmin') }),
        when: reply.createdAt,
        body: reply.body,
        unread: false,
      });
    }

    if (thread.unread) convo.unread = true;
  }

  return [...byKey.values()].map((convo) => {
    const bubbles = [...convo.bubbles].sort(
      (a, b) => new Date(a.when) - new Date(b.when)
    );
    const last = bubbles[bubbles.length - 1];
    return {
      ...convo,
      bubbles,
      latestAt: last?.when || convo.latestAt,
      preview: previewText(last?.body || ''),
    };
  });
}

export default function MessagesPage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [supportMessages, setSupportMessages] = useState([]);
  const [dmConversations, setDmConversations] = useState([]);
  const [error, setError] = useState('');
  const [fetching, setFetching] = useState(true);
  const [activeId, setActiveId] = useState(null);
  const [dmDetail, setDmDetail] = useState(null);
  const [dmLoading, setDmLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const peerTo = searchParams.get('to') || '';
  const fundraiserSlug = searchParams.get('fundraiser') || '';

  useEffect(() => {
    if (!loading && !user) navigate('/signin');
  }, [user, loading, navigate]);

  function refreshInbox() {
    return Promise.all([
      api('/api/contact/mine', { auth: true }),
      api('/api/messages/conversations', { auth: true }),
    ]).then(([contactData, dmData]) => {
      setSupportMessages(contactData.messages || []);
      setDmConversations(dmData.conversations || []);
    });
  }

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    setFetching(true);
    refreshInbox()
      .catch((err) => {
        if (!cancelled) setError(err.message || t('messages.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, t]);

  useEffect(() => {
    if (!user || !peerTo || peerTo === user.id) return undefined;
    let cancelled = false;

    api('/api/messages/conversations', {
      method: 'POST',
      auth: true,
      body: {
        peerUserId: peerTo,
        fundraiserSlug: fundraiserSlug || undefined,
      },
    })
      .then((data) => {
        if (cancelled || !data.conversation?.id) return;
        setActiveId(`dm:${data.conversation.id}`);
        setSearchParams({}, { replace: true });
        return refreshInbox();
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || t('messages.loadFailed'));
      });

    return () => {
      cancelled = true;
    };
  }, [user, peerTo, fundraiserSlug, setSearchParams, t]);

  const conversations = useMemo(() => {
    const support = buildSupportConversations(supportMessages, t);
    const dms = dmConversations.map((c) => ({
      id: `dm:${c.id}`,
      kind: 'dm',
      conversationId: c.id,
      title: peerDisplayName(c.peer, t('messages.peerUser')),
      subtitle: c.fundraiser?.title
        ? t('messages.aboutFundraiser', { title: c.fundraiser.title })
        : t('messages.peerUser'),
      peer: c.peer,
      fundraiser: c.fundraiser,
      unread: Boolean(c.unread),
      latestAt: c.latestAt,
      preview: previewText(c.preview || ''),
      bubbles: null,
    }));
    return [...support, ...dms].sort(
      (a, b) => new Date(b.latestAt || 0) - new Date(a.latestAt || 0)
    );
  }, [supportMessages, dmConversations, t]);

  useEffect(() => {
    if (!activeId) return;
    if (!conversations.some((c) => c.id === activeId)) {
      setActiveId(null);
    }
  }, [conversations, activeId]);

  const active = conversations.find((c) => c.id === activeId) || null;

  useEffect(() => {
    if (!active || active.kind !== 'support') return;
    if (!active.unread) return;
    api('/api/contact/mark-read', { method: 'POST', auth: true })
      .then(() => refreshInbox())
      .catch(() => {});
  }, [active?.id, active?.kind, active?.unread]);

  useEffect(() => {
    if (!active || active.kind !== 'dm' || !active.conversationId) {
      setDmDetail(null);
      return undefined;
    }
    let cancelled = false;
    setDmLoading(true);
    setSendError('');
    Promise.all([
      api(`/api/messages/conversations/${active.conversationId}`, { auth: true }),
      api(`/api/messages/conversations/${active.conversationId}/read`, {
        method: 'POST',
        auth: true,
      }),
    ])
      .then(([data]) => {
        if (cancelled) return;
        setDmDetail(data);
        return refreshInbox();
      })
      .catch((err) => {
        if (!cancelled) setSendError(err.message || t('messages.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setDmLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active?.id, active?.kind, active?.conversationId, t]);

  async function sendDirectMessage(e) {
    e.preventDefault();
    if (!active?.conversationId || !draft.trim() || sending) return;
    setSending(true);
    setSendError('');
    try {
      const res = await api(`/api/messages/conversations/${active.conversationId}/messages`, {
        method: 'POST',
        auth: true,
        body: { body: draft.trim() },
      });
      setDraft('');
      setDmDetail((prev) =>
        prev
          ? { ...prev, messages: [...(prev.messages || []), res.message] }
          : prev
      );
      await refreshInbox();
    } catch (err) {
      setSendError(err.message || t('messages.sendFailed'));
    } finally {
      setSending(false);
    }
  }

  if (loading || !user) {
    return (
      <div className="site-page account-page">
        <section className="section">
          <div className="container account-shell">
            <FetchSpinner label={t('messages.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  const dmBubbles =
    active?.kind === 'dm' && dmDetail?.messages
      ? dmDetail.messages.map((m) => ({
          key: m.id,
          side: m.mine ? 'mine' : 'theirs',
          label: m.mine
            ? t('messages.youWrote')
            : peerDisplayName(m.sender, active.title),
          when: m.createdAt,
          body: m.body,
          unread: false,
        }))
      : [];

  const threadBubbles = active?.kind === 'support' ? active.bubbles || [] : dmBubbles;

  return (
    <div className="site-page account-page">
      <section className="section">
        <div className="container account-shell">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('accountMenu.messages')}</h1>
            <p className="section-lead">{t('messages.lead')}</p>
          </header>

          {error ? <p className="error">{error}</p> : null}
          {fetching ? <FetchSpinner label={t('messages.loading')} /> : null}

          {!fetching && !conversations.length && !active ? (
            <p className="section-lead">
              {t('messages.empty')}{' '}
              <Link to="/contact">{t('messages.contactLink')}</Link>
            </p>
          ) : null}

          {conversations.length && !active ? (
            <div className="msg-inbox" role="list">
              {conversations.map((convo) => (
                <button
                  key={convo.id}
                  type="button"
                  role="listitem"
                  className={`msg-inbox-item${convo.unread ? ' is-unread' : ''}`}
                  onClick={() => setActiveId(convo.id)}
                >
                  <span className="msg-inbox-avatar" aria-hidden>
                    {(convo.title || '?').slice(0, 1).toUpperCase()}
                  </span>
                  <span className="msg-inbox-main">
                    <span className="msg-inbox-top">
                      <strong>{convo.title}</strong>
                      <time dateTime={convo.latestAt}>{formatShortWhen(convo.latestAt)}</time>
                    </span>
                    <span className="msg-inbox-sub">{convo.subtitle}</span>
                    <span className="msg-inbox-preview">{convo.preview || t('messages.startChat')}</span>
                  </span>
                  {convo.unread ? <span className="msg-inbox-dot" aria-hidden /> : null}
                </button>
              ))}
            </div>
          ) : null}

          {active ? (
            <div className="msg-thread-view">
              <div className="msg-thread-toolbar">
                <button
                  type="button"
                  className="msg-back-btn"
                  onClick={() => {
                    setActiveId(null);
                    setDmDetail(null);
                    setDraft('');
                    setSendError('');
                  }}
                >
                  ← {t('messages.backToInbox')}
                </button>
                <div className="msg-thread-heading">
                  <strong>
                    {active.kind === 'dm' && active.peer?.id ? (
                      <Link to={`/profile/${active.peer.id}`}>{active.title}</Link>
                    ) : (
                      active.title
                    )}
                  </strong>
                  <span>{active.subtitle}</span>
                </div>
              </div>

              {dmLoading && active.kind === 'dm' ? (
                <FetchSpinner label={t('messages.loading')} className="fetch-spinner--inline" />
              ) : (
                <div className="msg-chat" role="log" aria-live="polite">
                  {!threadBubbles.length ? (
                    <p className="msg-chat-empty">{t('messages.startChat')}</p>
                  ) : null}
                  {threadBubbles.map((item) => (
                    <MessageBubble
                      key={item.key}
                      side={item.side}
                      label={item.label}
                      when={item.when}
                      refCode={item.refCode}
                    >
                      {item.body}
                    </MessageBubble>
                  ))}
                </div>
              )}

              {active.kind === 'dm' ? (
                <form className="msg-compose" onSubmit={sendDirectMessage}>
                  {sendError ? <p className="error">{sendError}</p> : null}
                  <textarea
                    rows={3}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={t('messages.composePlaceholder')}
                    maxLength={5000}
                    required
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary"
                    disabled={sending || !draft.trim()}
                  >
                    {sending ? t('messages.sending') : t('messages.send')}
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
