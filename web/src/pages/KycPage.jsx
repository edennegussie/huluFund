import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl, uploadDocument } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function KycPage() {
  const { t } = useTranslation();
  const { user, refreshMe } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [kyc, setKyc] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState(false);
  const [idFileName, setIdFileName] = useState('');
  const [form, setForm] = useState({
    legalFirstName: '',
    legalLastName: '',
    dateOfBirth: '',
    nationality: 'ET',
    addressLine1: '',
    city: 'Addis Ababa',
    countryCode: 'ET',
    idDocumentNumber: '',
    idDocumentFrontUrl: '',
  });

  const isVerified = Boolean(user?.isVerified);

  function goBack() {
    if (window.history.length > 1) navigate(-1);
    else navigate('/dashboard');
  }

  useEffect(() => {
    if (!user) navigate('/signin');
  }, [user, navigate]);

  useEffect(() => {
    api('/api/kyc/me', { auth: true }).then((d) => {
      setKyc(d.kyc);
      if (d.kyc?.legalFirstName) {
        setForm((f) => ({
          ...f,
          legalFirstName: d.kyc.legalFirstName || '',
          legalLastName: d.kyc.legalLastName || '',
          dateOfBirth: d.kyc.dateOfBirth ? String(d.kyc.dateOfBirth).slice(0, 10) : '',
          nationality: d.kyc.nationality || f.nationality,
          addressLine1: d.kyc.addressLine1 || '',
          city: d.kyc.city || f.city,
          idDocumentFrontUrl: d.kyc.idDocumentFrontUrl || '',
        }));
        if (d.kyc.idDocumentFrontUrl) {
          setIdFileName(t('kyc.governmentIdUploaded'));
        }
      }
    });
  }, [t]);

  function set(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function onPickId(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const uploaded = await uploadDocument(file);
      setForm((f) => ({ ...f, idDocumentFrontUrl: uploaded.url }));
      setIdFileName(uploaded.originalName || file.name);
    } catch (err) {
      setError(err.message || t('kyc.uploadFailed'));
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.idDocumentFrontUrl) {
      setError(t('kyc.governmentIdRequired'));
      return;
    }
    try {
      const data = await api('/api/kyc/submit', {
        method: 'POST',
        auth: true,
        body: {
          ...form,
          idDocumentType: 'national_id',
        },
      });
      setKyc(data.kyc);
      setMessage(data.message);
      await refreshMe();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 640 }}>
        <button type="button" className="btn btn-ghost kyc-back" onClick={goBack}>
          ← {t('kyc.back')}
        </button>
        <div className="panel">
          <h2>{t('kyc.title')}</h2>
          <p className="section-lead">{t('kyc.intro')}</p>
          <p>
            {t('kyc.status')}:{' '}
            <span className="badge">
              {isVerified
                ? t('kyc.verified')
                : t(`kyc.${kyc?.status || 'not_started'}`, {
                    defaultValue: kyc?.status || 'not_started',
                  })}
            </span>
          </p>

          {!isVerified && ['rejected', 'resubmit'].includes(kyc?.status) && kyc?.rejectionReason ? (
            <p className="error">
              {t('kyc.staffNote')}: {kyc.rejectionReason}
            </p>
          ) : null}
          {!isVerified && kyc?.status === 'pending' ? (
            <p className="meta">{t('kyc.pendingNotice')}</p>
          ) : null}

          {isVerified ? (
            <>
              <p className="success">{t('kyc.approvedMessage')}</p>
              <div className="kyc-actions">
                <Link to="/dashboard" className="btn btn-ghost">
                  {t('kyc.back')}
                </Link>
              </div>
            </>
          ) : (
            <form className="form-grid" onSubmit={onSubmit}>
              <div className="form-row">
                <label>
                  {t('kyc.legalFirst')}
                  <input value={form.legalFirstName} onChange={set('legalFirstName')} required />
                </label>
                <label>
                  {t('kyc.legalLast')}
                  <input value={form.legalLastName} onChange={set('legalLastName')} required />
                </label>
              </div>
              <div className="form-row">
                <label>
                  {t('kyc.dob')}
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={set('dateOfBirth')}
                    max={new Date().toISOString().slice(0, 10)}
                    required
                  />
                </label>
                <label>
                  {t('kyc.nationality')}
                  <input value={form.nationality} onChange={set('nationality')} maxLength={2} required />
                </label>
              </div>
              <label>
                {t('kyc.address')}
                <input value={form.addressLine1} onChange={set('addressLine1')} required />
              </label>
              <label>
                {t('kyc.city')}
                <input value={form.city} onChange={set('city')} required />
              </label>
              <label>
                {t('kyc.idNumber')}
                <input
                  value={form.idDocumentNumber}
                  onChange={set('idDocumentNumber')}
                  placeholder={t('kyc.idNumberOptional')}
                />
              </label>

              <div className="kyc-upload">
                <p className="kyc-upload-label">{t('kyc.governmentId')}</p>
                <p className="meta kyc-upload-help">{t('kyc.governmentIdHelp')}</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,application/pdf"
                  hidden
                  onChange={onPickId}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? t('kyc.uploading') : t('kyc.uploadGovernmentId')}
                </button>
                {form.idDocumentFrontUrl ? (
                  <p className="kyc-upload-file">
                    <a href={mediaUrl(form.idDocumentFrontUrl)} target="_blank" rel="noreferrer">
                      {idFileName || t('kyc.governmentIdUploaded')}
                    </a>
                  </p>
                ) : null}
              </div>

              {error && <p className="error">{error}</p>}
              {message && <p className="success">{message}</p>}
              <div className="kyc-actions">
                <button type="button" className="btn btn-ghost" onClick={goBack}>
                  {t('kyc.back')}
                </button>
                <button className="btn btn-primary" type="submit" disabled={uploading}>
                  {t('kyc.submit')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
