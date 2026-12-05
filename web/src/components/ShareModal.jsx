import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { api } from '../api/client';

const CHANNELS = [
  { id: 'facebook', labelKey: 'facebook', color: '#1877f2' },
  { id: 'whatsapp', labelKey: 'whatsapp', color: '#25d366' },
  { id: 'messenger', labelKey: 'messenger', color: '#a855f7' },
  { id: 'story', labelKey: 'story', color: 'linear-gradient(135deg,#f58529,#dd2a7b,#8134af)', badge: true },
  { id: 'email', labelKey: 'email', color: '#9ca3af' },
  { id: 'linkedin', labelKey: 'linkedin', color: '#0a66c2' },
  { id: 'x', labelKey: 'x', color: '#111' },
  { id: 'qr', labelKey: 'qr', color: '#9ca3af' },
  { id: 'widget', labelKey: 'widget', color: '#9ca3af' },
  { id: 'events', labelKey: 'events', color: '#9ca3af' },
];

function ChannelIcon({ id }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true };
  switch (id) {
    case 'facebook':
      return (
        <svg {...common}>
          <path
            d="M14 9h3V6h-3c-1.7 0-3 1.3-3 3v2H8v3h3v7h3v-7h3l1-3h-4V9c0-.6.4-1 1-1z"
            fill="#fff"
          />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg {...common}>
          <path
            d="M12 3a8.5 8.5 0 0 0-7.3 12.9L3.5 20.5l4.7-1.2A8.5 8.5 0 1 0 12 3zm4.7 12.1c-.2.5-1.1 1-1.6 1.1-.4.1-.9.1-1.5-.1-.3-.1-.8-.3-1.3-.5-2.3-1-3.8-3.3-3.9-3.5-.1-.2-1-1.3-1-2.5s.6-1.8.9-2c.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .5.4.2.5.6 1.6.6 1.7.1.1.1.3 0 .4l-.3.4c-.1.1-.2.3-.1.5.1.2.5.8 1.1 1.3.7.7 1.4 1 1.6 1.1.2.1.4.1.5 0l.7-.8c.1-.2.3-.1.5-.1l1.5.7c.2.1.3.1.4.2.1.2.1.9-.1 1.4z"
            fill="#fff"
          />
        </svg>
      );
    case 'messenger':
      return (
        <svg {...common}>
          <path
            d="M12 3C7.6 3 4 6.3 4 10.5c0 2.4 1.2 4.5 3.1 5.9V19l2.9-1.6c.6.1 1.3.2 2 .2 4.4 0 8-3.3 8-7.5S16.4 3 12 3zm.9 10.1L10.6 10l-4 2.7 4.5-4.8L13.4 11l4-2.7-4.5 4.8z"
            fill="#fff"
          />
        </svg>
      );
    case 'story':
      return (
        <svg {...common}>
          <rect x="5" y="3" width="14" height="18" rx="4" stroke="#fff" strokeWidth="2" />
          <circle cx="12" cy="12" r="3" stroke="#fff" strokeWidth="2" />
        </svg>
      );
    case 'email':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" stroke="#fff" strokeWidth="2" />
          <path d="M4 7l8 6 8-6" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg {...common}>
          <path
            d="M6.5 9.5H9v8H6.5v-8zM7.7 5.2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11 9.5h2.4v1.1h.1c.3-.6 1.2-1.3 2.5-1.3 2.6 0 3.1 1.7 3.1 4v4.2H16.6v-3.7c0-.9 0-2-1.2-2s-1.4.9-1.4 1.9v3.8H11v-8z"
            fill="#fff"
          />
        </svg>
      );
    case 'x':
      return (
        <svg {...common}>
          <path
            d="M6 6l5.2 6.8L6.4 18H8l4.2-4.5L16.3 18H18l-5.4-7.1L17.6 6H16l-3.9 4.2L8.2 6H6z"
            fill="#fff"
          />
        </svg>
      );
    case 'qr':
      return (
        <svg {...common}>
          <path
            d="M5 5h5v5H5V5zm9 0h5v5h-5V5zM5 14h5v5H5v-5zm9 2h2v2h-2v-2zm3-2h2v2h-2v-2zm-3 3h2v2h-2v-2zm3 0h2v3h-2v-3z"
            fill="#fff"
          />
        </svg>
      );
    case 'widget':
      return (
        <svg {...common}>
          <path
            d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12"
            stroke="#fff"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'events':
      return (
        <svg {...common}>
          <path
            d="M12 4v3M8 7a6 6 0 1 0 8 0M12 14v3m-3 0h6"
            stroke="#fff"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    default:
      return null;
  }
}

function buildShareUrl(channel, url, title) {
  const encoded = encodeURIComponent(url);
  const text = encodeURIComponent(title);
  switch (channel) {
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encoded}`;
    case 'whatsapp':
      return `https://wa.me/?text=${text}%20${encoded}`;
    case 'messenger':
      return `https://www.facebook.com/dialog/send?link=${encoded}&app_id=0&redirect_uri=${encoded}`;
    case 'email':
      return `mailto:?subject=${text}&body=${encoded}`;
    case 'linkedin':
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encoded}`;
    case 'x':
      return `https://twitter.com/intent/tweet?url=${encoded}&text=${text}`;
    default:
      return null;
  }
}

export default function ShareModal({ open, onClose, fundraiser }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrError, setQrError] = useState(false);
  const shareUrl =
    fundraiser?.shortUrl || (typeof window !== 'undefined' ? window.location.href : '');
  const title = fundraiser?.title || 'huluFund';

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      setQrOpen(false);
      setQrDataUrl('');
      setQrError(false);
    }
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    if (!open || !qrOpen || !shareUrl) return undefined;

    setQrDataUrl('');
    setQrError(false);
    QRCode.toDataURL(shareUrl, {
      width: 640,
      margin: 3,
      errorCorrectionLevel: 'H',
      color: { dark: '#102416', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [open, qrOpen, shareUrl]);

  if (!open) return null;

  async function track(channel) {
    if (!fundraiser?.id) return;
    try {
      await api(`/api/fundraisers/${fundraiser.id}/share`, {
        method: 'POST',
        body: { channel },
      });
    } catch {
      /* ignore tracking errors */
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard?.writeText(shareUrl);
      setCopied(true);
      await track('link');
    } catch {
      setCopied(false);
    }
  }

  async function onChannel(channelId) {
    if (channelId === 'qr') {
      setQrOpen(true);
      await track('qr');
      return;
    }

    await track(channelId);
    const target = buildShareUrl(channelId, shareUrl, title);
    if (target) {
      if (channelId === 'email') {
        window.location.href = target;
      } else {
        window.open(target, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    await copyLink();
  }

  function downloadQrCode() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    const safeTitle = title.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    link.href = qrDataUrl;
    link.download = `${safeTitle || 'hulufund'}-qr-code.png`;
    link.click();
  }

  async function shareQrCode() {
    if (!qrDataUrl) return;
    try {
      const response = await fetch(qrDataUrl);
      const blob = await response.blob();
      const file = new File([blob], 'hulufund-qr-code.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title,
          text: t('share.qrShareText'),
          files: [file],
        });
        return;
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
    downloadQrCode();
  }

  return (
    <div className="share-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="share-modal-top">
          <div className="share-modal-top-row">
            <h2 id="share-modal-title">{t('share.quickShare')}</h2>
            <button type="button" className="share-modal-close" onClick={onClose} aria-label={t('share.close')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="share-link-card">
            <p className="share-link-label">{t('share.uniqueLink')}</p>
            <div className="share-link-row">
              <p className="share-link-url" title={shareUrl}>
                {shareUrl}
              </p>
              <button type="button" className="share-copy-btn" onClick={copyLink}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <rect x="8" y="8" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="2" />
                  <path
                    d="M6 16H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                </svg>
                {copied ? t('share.copied') : t('share.copyLink')}
              </button>
            </div>
          </div>
        </div>

        <div className="share-modal-body">
          {qrOpen ? (
            <div className="share-qr-view">
              <button
                type="button"
                className="share-qr-back"
                onClick={() => setQrOpen(false)}
              >
                <span aria-hidden>←</span> {t('share.backToShare')}
              </button>
              <h3>{t('share.qrTitle')}</h3>
              <p className="share-modal-lead">{t('share.qrHelp')}</p>

              <div className="share-qr-card" aria-live="polite">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={t('share.qrAlt', { title })} />
                ) : qrError ? (
                  <p className="error">{t('share.qrError')}</p>
                ) : (
                  <div className="share-qr-loading">{t('share.qrLoading')}</div>
                )}
              </div>

              <p className="share-qr-url" title={shareUrl}>{shareUrl}</p>
              <div className="share-qr-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={shareQrCode}
                  disabled={!qrDataUrl}
                >
                  {t('share.shareQr')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={downloadQrCode}
                  disabled={!qrDataUrl}
                >
                  {t('share.downloadQr')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <h3>{t('share.reachMore')}</h3>
              <p className="share-modal-lead">{t('share.reachMoreSub')}</p>

              <div className="share-channel-grid">
                {CHANNELS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className="share-channel"
                    onClick={() => onChannel(ch.id)}
                  >
                    <span
                      className="share-channel-icon"
                      style={{ background: ch.color }}
                      aria-hidden
                    >
                      <ChannelIcon id={ch.id} />
                    </span>
                    <span className="share-channel-label">{t(`share.channels.${ch.labelKey}`)}</span>
                    {ch.badge ? <span className="share-channel-badge">{t('share.new')}</span> : null}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
