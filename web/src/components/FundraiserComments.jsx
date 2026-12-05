import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl } from '../api/client';

function Avatar({ avatarUrl, initial, name }) {
  const src = mediaUrl(avatarUrl);
  return (
    <div className="fundraiser-comment-avatar" aria-hidden>
      {src ? <img src={src} alt="" /> : <span>{(initial || name?.[0] || 'A').toUpperCase()}</span>}
    </div>
  );
}

function HeartIcon({ filled }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      {filled ? (
        <path
          d="M12 21s-6.7-4.35-9.33-7.4C.7 11.3 1.1 7.9 3.6 6.2c2-1.35 4.55-.9 6.05.7L12 9.1l2.35-2.2c1.5-1.6 4.05-2.05 6.05-.7 2.5 1.7 2.9 5.1.93 7.4C18.7 16.65 12 21 12 21z"
          fill="currentColor"
        />
      ) : (
        <path
          d="M12.1 20.55l-.1.1-.11-.1C7.14 16.24 4 13.39 4 10.2 4 7.9 5.8 6 8.05 6c1.34 0 2.63.63 3.45 1.62C12.32 6.63 13.61 6 14.95 6 17.2 6 19 7.9 19 10.2c0 3.19-3.14 6.04-6.9 10.35z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function EllipsisIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <circle cx="5" cy="12" r="1.75" fill="currentColor" />
      <circle cx="12" cy="12" r="1.75" fill="currentColor" />
      <circle cx="19" cy="12" r="1.75" fill="currentColor" />
    </svg>
  );
}

function CommentItem({
  comment,
  fundraiserId,
  allowComments,
  user,
  onReport,
  onUpdate,
  onAddReply,
  depth = 0,
}) {
  const { t } = useTranslation();
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyError, setReplyError] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onDocClick(e) {
      if (!menuRef.current?.contains(e.target)) setMenuOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  async function toggleLike() {
    if (!user) return;
    if (likeBusy) return;
    setLikeBusy(true);
    const prevLiked = Boolean(comment.likedByMe);
    const prevCount = Number(comment.likeCount) || 0;
    onUpdate(comment.id, {
      likedByMe: !prevLiked,
      likeCount: Math.max(0, prevCount + (prevLiked ? -1 : 1)),
    });
    try {
      const res = await api(`/api/fundraisers/${fundraiserId}/comments/${comment.id}/like`, {
        method: 'POST',
        auth: true,
      });
      onUpdate(comment.id, {
        likedByMe: Boolean(res.liked),
        likeCount: Number(res.likeCount) || 0,
      });
    } catch {
      onUpdate(comment.id, { likedByMe: prevLiked, likeCount: prevCount });
    } finally {
      setLikeBusy(false);
    }
  }

  async function submitReply(e) {
    e.preventDefault();
    setReplyError('');
    const body = replyBody.trim();
    if (!body) {
      setReplyError(t('fundraiser.commentRequired'));
      return;
    }
    setReplyBusy(true);
    try {
      const res = await api(`/api/fundraisers/${fundraiserId}/comments`, {
        method: 'POST',
        body: { body, parentId: comment.id },
        auth: Boolean(user),
      });
      onAddReply(comment.id, res.comment);
      setReplyBody('');
      setReplyOpen(false);
    } catch (err) {
      setReplyError(err.message);
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <li className={`fundraiser-comment-item${depth > 0 ? ' is-reply' : ''}`}>
      <div className="fundraiser-comment-row">
        <Avatar avatarUrl={comment.authorAvatar} initial={comment.authorInitial} name={comment.author} />
        <div className="fundraiser-comment-main">
          <div className="fundraiser-comment-head">
            <div className="fundraiser-comment-author">
              <strong>{comment.isAnonymous ? t('donationsModal.anonymous') : comment.author}</strong>
              {comment.createdAt ? (
                <span className="meta">{new Date(comment.createdAt).toLocaleDateString()}</span>
              ) : null}
            </div>
            {!comment.isMine ? (
              <div className="fundraiser-comment-menu" ref={menuRef}>
                <button
                  type="button"
                  className="fundraiser-comment-menu-trigger"
                  aria-label={t('fundraiser.commentMenu')}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                >
                  <EllipsisIcon />
                </button>
                {menuOpen ? (
                  <div className="fundraiser-comment-menu-panel" role="menu">
                    <button
                      type="button"
                      className="fundraiser-comment-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onReport(comment.id);
                      }}
                    >
                      {t('fundraiser.reportComment')}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          <p className="fundraiser-comment-body">{comment.body}</p>
          <div className="fundraiser-comment-actions">
            {user ? (
              <button
                type="button"
                className={`fundraiser-comment-like${comment.likedByMe ? ' is-liked' : ''}`}
                onClick={toggleLike}
                disabled={likeBusy}
                aria-pressed={Boolean(comment.likedByMe)}
                aria-label={t('fundraiser.likeComment')}
              >
                <HeartIcon filled={Boolean(comment.likedByMe)} />
                {(comment.likeCount || 0) > 0 ? <span>{comment.likeCount}</span> : null}
              </button>
            ) : (
              <Link
                to={`/signin?next=${encodeURIComponent(window.location.pathname)}`}
                className="fundraiser-comment-like"
                aria-label={t('fundraiser.likeComment')}
              >
                <HeartIcon filled={false} />
                {(comment.likeCount || 0) > 0 ? <span>{comment.likeCount}</span> : null}
              </Link>
            )}
            {allowComments && depth === 0 ? (
              <button
                type="button"
                className="fundraiser-comment-reply-btn"
                onClick={() => setReplyOpen((open) => !open)}
              >
                {t('fundraiser.reply')}
              </button>
            ) : null}
          </div>

          {replyOpen ? (
            <form className="fundraiser-comment-reply-form" onSubmit={submitReply}>
              <label className="sr-only" htmlFor={`reply-${comment.id}`}>
                {t('fundraiser.writeReply')}
              </label>
              <textarea
                id={`reply-${comment.id}`}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder={t('fundraiser.writeReply')}
                rows={2}
                maxLength={2000}
                required
              />
              {!user ? (
                <p className="fundraiser-comment-anon meta">{t('fundraiser.anonymousComment')}</p>
              ) : null}
              {replyError ? <p className="error">{replyError}</p> : null}
              <div className="fundraiser-comment-reply-actions">
                <button className="btn btn-primary" type="submit" disabled={replyBusy}>
                  {replyBusy ? t('fundraiser.postingComment') : t('fundraiser.postReply')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setReplyOpen(false);
                    setReplyBody('');
                    setReplyError('');
                  }}
                >
                  {t('fundraiser.cancelReply')}
                </button>
              </div>
            </form>
          ) : null}

          {comment.replies?.length ? (
            <ul className="list-plain fundraiser-comment-replies">
              {comment.replies.map((reply) => (
                <CommentItem
                  key={reply.id}
                  comment={reply}
                  fundraiserId={fundraiserId}
                  allowComments={allowComments}
                  user={user}
                  onReport={onReport}
                  onUpdate={onUpdate}
                  onAddReply={onAddReply}
                  depth={depth + 1}
                />
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export default function FundraiserComments({
  fundraiserId,
  allowComments,
  comments,
  user,
  onCommentsChange,
  onReport,
}) {
  const { t } = useTranslation();
  const [commentBody, setCommentBody] = useState('');
  const [commentError, setCommentError] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  const list = useMemo(() => comments || [], [comments]);

  function patchComment(id, patch) {
    onCommentsChange((prev) =>
      (prev || []).map((c) => {
        if (c.id === id) return { ...c, ...patch };
        if (!c.replies?.length) return c;
        return {
          ...c,
          replies: c.replies.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        };
      })
    );
  }

  function addReply(parentId, reply) {
    onCommentsChange((prev) =>
      (prev || []).map((c) => {
        if (c.id !== parentId) return c;
        return { ...c, replies: [...(c.replies || []), reply] };
      })
    );
  }

  async function submitComment(e) {
    e.preventDefault();
    setCommentError('');
    const body = commentBody.trim();
    if (!body) {
      setCommentError(t('fundraiser.commentRequired'));
      return;
    }
    setCommentBusy(true);
    try {
      const res = await api(`/api/fundraisers/${fundraiserId}/comments`, {
        method: 'POST',
        body: { body },
        auth: Boolean(user),
      });
      onCommentsChange((prev) => [res.comment, ...(prev || [])]);
      setCommentBody('');
    } catch (err) {
      setCommentError(err.message);
    } finally {
      setCommentBusy(false);
    }
  }

  const commentCount = useMemo(() => {
    return list.reduce((sum, c) => sum + 1 + (c.replies?.length || 0), 0);
  }, [list]);

  return (
    <div className="fundraiser-comments">
      <h2 className="fundraiser-section-title fundraiser-comments-title">
        {t('fundraiser.comments')}
        <span className="fundraiser-comments-count">{commentCount}</span>
      </h2>

      {allowComments ? (
        <div className="fundraiser-comment-box">
          <form className="fundraiser-comment-form" onSubmit={submitComment}>
            <div className="fundraiser-comment-compose">
              {user ? (
                <Avatar
                  avatarUrl={user.avatarUrl}
                  initial={user.firstName?.[0]}
                  name={user.firstName}
                />
              ) : (
                <div className="fundraiser-comment-avatar is-anon" aria-hidden>
                  <span>?</span>
                </div>
              )}
              <div className="fundraiser-comment-compose-fields">
                <label className="sr-only" htmlFor="fundraiser-comment-input">
                  {t('fundraiser.writeComment')}
                </label>
                <div className="fundraiser-comment-pill">
                  <input
                    id="fundraiser-comment-input"
                    type="text"
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder={t('fundraiser.writeComment')}
                    maxLength={2000}
                    required
                  />
                  <button
                    className="fundraiser-comment-post-btn"
                    type="submit"
                    disabled={commentBusy || !commentBody.trim()}
                  >
                    {commentBusy ? t('fundraiser.postingComment') : t('fundraiser.postComment')}
                  </button>
                </div>
                {!user ? (
                  <p className="fundraiser-comment-anon meta">{t('fundraiser.anonymousComment')}</p>
                ) : null}
                {commentError ? <p className="error">{commentError}</p> : null}
              </div>
            </div>
          </form>
        </div>
      ) : (
        <p className="meta">{t('fundraiser.commentsDisabled')}</p>
      )}

      <ul className="list-plain fundraiser-comment-list">
        {list.length ? (
          list.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              fundraiserId={fundraiserId}
              allowComments={allowComments}
              user={user}
              onReport={onReport}
              onUpdate={patchComment}
              onAddReply={addReply}
            />
          ))
        ) : (
          <li className="meta">{t('fundraiser.noComments')}</li>
        )}
      </ul>
    </div>
  );
}
