import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { api } from '../api/client';

const CHANNELS = [
  { id: 'tiktok', labelKey: 'tiktok', color: '#000000' },
  { id: 'facebook', labelKey: 'facebook', color: '#1877f2' },
  { id: 'whatsapp', labelKey: 'whatsapp', color: '#25d366' },
  { id: 'messenger', labelKey: 'messenger', color: '#a855f7' },
  { id: 'email', labelKey: 'email', color: '#9ca3af' },
  { id: 'linkedin', labelKey: 'linkedin', color: '#0a66c2' },
  { id: 'x', labelKey: 'x', color: '#111' },
];

function ChannelIcon({ id }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true };
  switch (id) {
    case 'tiktok':
      return (
        <svg {...common}>
          <path
            d="M15.2 4c.4 2.1 1.6 3.4 3.8 3.6v3.1a8.6 8.6 0 0 1-3.8-1.1v5.6a5.3 5.3 0 1 1-4.6-5.3v3.2a2.2 2.2 0 1 0 1.5 2.1V4h3.1z"
            fill="#fff"
          />
        </svg>
      );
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

async function createQrShareImage(url) {
  const qrDataUrl = await QRCode.toDataURL(url, {
    width: 640,
    margin: 3,
    errorCorrectionLevel: 'H',
    color: { dark: '#102416', light: '#ffffff' },
  });
  const qrImage = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = qrDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 850;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(qrImage, 60, 35, 640, 640);

  context.fillStyle = '#102416';
  context.font = '700 30px Arial, sans-serif';
  const prompt = 'Scan to open this ';
  const brand = 'huluFund';
  const promptWidth = context.measureText(prompt).width;
  const brandWidth = context.measureText(brand).width;
  const promptStart = (canvas.width - promptWidth - brandWidth) / 2;
  context.textAlign = 'left';
  context.fillText(prompt, promptStart, 730);
  context.fillStyle = '#82a900';
  context.fillText(brand, promptStart + promptWidth, 730);

  context.font = '24px Arial, sans-serif';
  context.fillStyle = '#2563eb';
  context.textAlign = 'center';

  function drawLinkLine(text, y) {
    context.fillText(text, canvas.width / 2, y);
    const width = context.measureText(text).width;
    context.strokeStyle = '#2563eb';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo((canvas.width - width) / 2, y + 6);
    context.lineTo((canvas.width + width) / 2, y + 6);
    context.stroke();
  }

  const maxWidth = 660;
  if (context.measureText(url).width <= maxWidth) {
    drawLinkLine(url, 785);
  } else {
    let splitAt = Math.ceil(url.length / 2);
    const nearbySlash = url.indexOf('/', splitAt);
    if (nearbySlash > 0 && nearbySlash < url.length - 1) splitAt = nearbySlash + 1;
    drawLinkLine(url.slice(0, splitAt), 775);
    drawLinkLine(url.slice(splitAt), 810);
  }

  return canvas.toDataURL('image/png');
}

export default function ShareModal({ open, onClose, fundraiser }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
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
      setQrDataUrl('');
      setQrError(false);
    }
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    if (!open || !shareUrl) return undefined;

    setQrDataUrl('');
    setQrError(false);
    createQrShareImage(shareUrl)
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [open, shareUrl]);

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
    await track(channelId);
    if (channelId === 'tiktok') {
      if (navigator.share) {
        try {
          await navigator.share({ title, url: shareUrl });
          return;
        } catch (error) {
          if (error?.name === 'AbortError') return;
        }
      }
      await copyLink();
      return;
    }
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

  async function downloadQrCode() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    const safeTitle = title.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    link.href = qrDataUrl;
    link.download = `${safeTitle || 'hulufund'}-qr-code.png`;
    link.click();
    await track('qr');
  }

  return createPortal(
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

          <div className="share-qr-inline">
            <div className="share-qr-inline-head">
              <div>
                <p className="share-link-label">{t('share.channels.qr')}</p>
                <p className="share-qr-inline-help">{t('share.qrHelp')}</p>
              </div>
              <button
                type="button"
                className="share-qr-download"
                onClick={downloadQrCode}
                disabled={!qrDataUrl}
                aria-label={t('share.downloadQr')}
                title={t('share.downloadQr')}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 20h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="share-qr-card" aria-live="polite">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={t('share.qrAlt', { title })} />
              ) : qrError ? (
                <p className="error">{t('share.qrError')}</p>
              ) : (
                <div className="share-qr-loading">{t('share.qrLoading')}</div>
              )}
            </div>
          </div>
        </div>

        <div className="share-modal-body">
          <h3>{t('share.shareOn')}</h3>
          <div className="share-channel-grid">
            {CHANNELS.map((ch) => {
              const label = t(`share.channels.${ch.labelKey}`);
              return (
                <button
                  key={ch.id}
                  type="button"
                  className="share-channel"
                  onClick={() => onChannel(ch.id)}
                  aria-label={label}
                  title={label}
                >
                  <span
                    className="share-channel-icon"
                    style={{ background: ch.color }}
                    aria-hidden
                  >
                    <ChannelIcon id={ch.id} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
