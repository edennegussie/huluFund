import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mediaUrl, uploadImage } from '../api/client';

const OUTPUT_SIZE = 512;
const PREVIEW_SIZE = 220;
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    img.src = url;
  });
}

/** Square crop centred on the image, `zoom` ≥ 1 narrows the crop; `offset` (-1..1) pans it. */
function cropRect(img, zoom, offsetX, offsetY) {
  const side = Math.min(img.naturalWidth, img.naturalHeight) / zoom;
  const maxX = (img.naturalWidth - side) / 2;
  const maxY = (img.naturalHeight - side) / 2;
  return {
    sx: maxX + offsetX * maxX,
    sy: maxY + offsetY * maxY,
    side,
  };
}

function renderCrop(img, zoom, offsetX, offsetY, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const { sx, sy, side } = cropRect(img, zoom, offsetX, offsetY);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return canvas;
}

export default function AvatarEditor({ open, currentUrl, initial, onClose, onSave }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const previewRef = useRef(null);
  const [source, setSource] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setSource((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
      setError('');
      setBusy(false);
    }
  }, [open]);

  useEffect(() => {
    if (!source || !previewRef.current) return;
    const canvas = renderCrop(source.img, zoom, offsetX, offsetY, PREVIEW_SIZE);
    const ctx = previewRef.current.getContext('2d');
    ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    ctx.drawImage(canvas, 0, 0);
  }, [source, zoom, offsetX, offsetY]);

  if (!open) return null;

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (!ACCEPTED.includes(file.type)) {
      setError(t('profile.photoInvalid'));
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError(t('profile.photoTooLarge'));
      return;
    }
    try {
      const loaded = await loadImage(file);
      if (loaded.img.naturalWidth < 128 || loaded.img.naturalHeight < 128) {
        URL.revokeObjectURL(loaded.url);
        setError(t('profile.photoTooSmall'));
        return;
      }
      setSource((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return loaded;
      });
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    } catch {
      setError(t('profile.photoInvalid'));
    }
  }

  async function save() {
    if (!source) return;
    setBusy(true);
    setError('');
    try {
      const canvas = renderCrop(source.img, zoom, offsetX, offsetY, OUTPUT_SIZE);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
      const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
      const uploaded = await uploadImage(file);
      await onSave(uploaded.url);
      onClose();
    } catch (err) {
      setError(err.message || t('profile.uploadError'));
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await onSave('');
      onClose();
    } catch (err) {
      setError(err.message || t('profile.saveError'));
      setBusy(false);
    }
  }

  const currentSrc = mediaUrl(currentUrl);

  return (
    <div className="hf-report-backdrop" role="presentation" onClick={busy ? undefined : onClose}>
      <div
        className="hf-report-dialog avatar-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-editor-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="hf-report-header">
          <h2 id="avatar-editor-title" className="hf-report-title">
            {t('profile.editPhoto')}
          </h2>
          <button
            type="button"
            className="hf-report-close"
            onClick={onClose}
            disabled={busy}
            aria-label={t('share.close')}
          >
            ×
          </button>
        </header>

        <div className="hf-report-body avatar-editor-body">
          <div className="avatar-editor-preview">
            {source ? (
              <canvas ref={previewRef} width={PREVIEW_SIZE} height={PREVIEW_SIZE} />
            ) : currentSrc ? (
              <img src={currentSrc} alt="" />
            ) : (
              <span>{initial}</span>
            )}
          </div>

          {source ? (
            <div className="avatar-editor-controls">
              <label>
                <span>{t('profile.photoZoom')}</span>
                <input
                  type="range"
                  min="1"
                  max="3"
                  step="0.01"
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>
              <label>
                <span>{t('profile.photoHorizontal')}</span>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.01"
                  value={offsetX}
                  onChange={(e) => setOffsetX(Number(e.target.value))}
                />
              </label>
              <label>
                <span>{t('profile.photoVertical')}</span>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.01"
                  value={offsetY}
                  onChange={(e) => setOffsetY(Number(e.target.value))}
                />
              </label>
            </div>
          ) : (
            <p className="meta">{t('profile.photoHint')}</p>
          )}

          {error ? <p className="error">{error}</p> : null}

          <div className="avatar-editor-actions">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {source || currentSrc ? t('profile.photoChoose') : t('profile.photoUpload')}
            </button>
            {currentSrc && !source ? (
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>
                {t('profile.photoRemove')}
              </button>
            ) : null}
            {source ? (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
                {busy ? t('profile.uploading') : t('profile.save')}
              </button>
            ) : null}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED.join(',')}
            className="sr-only"
            onChange={onPick}
          />
        </div>
      </div>
    </div>
  );
}
