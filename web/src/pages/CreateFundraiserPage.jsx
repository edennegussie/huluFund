import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl, uploadDocument, uploadImage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import CityTypeahead from '../components/CityTypeahead';
import { CURRENCIES, DEFAULT_CURRENCY, GOAL_PRESETS, money } from '../utils/money';
import { extractYouTubeId, youtubeThumbUrl } from '../utils/youtube';
import DocVisibilityToggle from '../components/DocVisibilityToggle';
import ReceivingAccountsPicker from '../components/ReceivingAccountsPicker';
import { platformLabelKey, maskAccount } from '../utils/receivingPlatforms';

const TOTAL_STEPS = 7;
const MAX_VERIFICATION_FILES = 10;
const MAX_VERIFICATION_BYTES = 4 * 1024 * 1024;

const BENEFICIARY_OPTIONS = [
  { value: 'self', labelKey: 'create.self', descKey: 'create.selfDesc' },
  { value: 'someone_else', labelKey: 'create.someoneElse', descKey: 'create.someoneElseDesc' },
  { value: 'charity', labelKey: 'create.charity', descKey: 'create.charityDesc' },
];

function MediaIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="8.5" cy="10" r="1.6" fill="currentColor" />
      <path
        d="M3.5 16.5l5.2-5.2a1.5 1.5 0 012.1 0L21 17"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BeneficiaryIcon({ type }) {
  if (type === 'self') {
    return (
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M8.5 14.5c1.2-1.8 2.2-2.6 3.5-3.2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M12 11.5c.8-2.2 2.4-3.6 4.6-4.2.4 2-.1 3.8-1.5 5.1"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M7 20c1.8-2.8 3.6-4.2 5.8-4.8 1.5-.4 2.9-.2 4.2.6"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="15.8" cy="8.2" r="1.15" fill="currentColor" />
        <path d="M5.5 19.5c1-.8 2-1.1 3-.9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === 'someone_else') {
    return (
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="7.5" r="2.2" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M8 18.5c.4-2.6 2-4 4-4s3.6 1.4 4 4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="6.2" cy="9" r="1.7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M3.5 18c.3-2 1.5-3.1 3-3.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="17.8" cy="9" r="1.7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M17.5 14.9c1.5 0 2.7 1.1 3 3.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 21c-3.2-2.4-7.5-5.4-7.5-10A4.5 4.5 0 0112 6.8 4.5 4.5 0 0119.5 11c0 4.6-4.3 7.6-7.5 10z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M12 7v10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9.2 11.2h5.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function CreateFundraiserPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef(null);
  const evidenceInputRef = useRef(null);
  const [step, setStep] = useState(1);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [youtubeDraft, setYoutubeDraft] = useState('');
  const [showYoutube, setShowYoutube] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [savedReceiving, setSavedReceiving] = useState([]);
  const [receivingSelection, setReceivingSelection] = useState([]);
  const [form, setForm] = useState({
    title: '',
    categoryId: '',
    categoryOther: '',
    beneficiaryType: 'self',
    beneficiaryName: '',
    story: '',
    goalAmount: '',
    currency: DEFAULT_CURRENCY,
    locationCity: 'Addis Ababa',
    locationCommunity: '',
    youtubeUrl: '',
  });

  useEffect(() => {
    api('/api/fundraisers/categories').then((d) => {
      const list = d.categories || [];
      setCategories(list);
      const slug = (searchParams.get('category') || '').trim().toLowerCase();
      if (!slug) return;
      const match = list.find((c) => String(c.slug).toLowerCase() === slug);
      if (match) {
        setForm((f) => (f.categoryId ? f : { ...f, categoryId: String(match.id) }));
      }
    });
  }, [searchParams]);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    api('/api/me/receiving-accounts', { auth: true })
      .then((d) => {
        if (cancelled) return;
        setSavedReceiving(d.accounts || []);
      })
      .catch(() => {
        if (!cancelled) setSavedReceiving([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  function requireAuth() {
    if (user) return true;
    navigate('/signup?next=/start');
    return false;
  }

  useEffect(() => {
    return () => {
      photos.forEach((p) => {
        if (p.preview?.startsWith('blob:')) URL.revokeObjectURL(p.preview);
      });
      evidenceFiles.forEach((p) => {
        if (p.preview?.startsWith('blob:')) URL.revokeObjectURL(p.preview);
      });
    };
  }, [photos, evidenceFiles]);

  function set(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  function openPhotoPicker() {
    if (!requireAuth()) return;
    fileInputRef.current?.click();
  }

  function openEvidencePicker() {
    if (!requireAuth()) return;
    evidenceInputRef.current?.click();
  }

  async function onPhotosSelected(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!requireAuth()) return;

    setError('');
    setUploading(true);

    try {
      for (const file of files) {
        if (!file.type.startsWith('image/')) {
          setError(t('create.coverInvalid'));
          continue;
        }
        if (file.size > 8 * 1024 * 1024) {
          setError(t('create.coverTooLarge'));
          continue;
        }

        const localPreview = URL.createObjectURL(file);
        const uploaded = await uploadImage(file);
        setPhotos((prev) => [
          ...prev,
          { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, url: uploaded.url, preview: localPreview },
        ]);
      }
    } catch (err) {
      setError(err.message || t('create.coverUploadFailed'));
    } finally {
      setUploading(false);
    }
  }

  function removePhoto(id) {
    setPhotos((prev) => {
      const next = prev.filter((p) => p.id !== id);
      const removed = prev.find((p) => p.id === id);
      if (removed?.preview?.startsWith('blob:')) URL.revokeObjectURL(removed.preview);
      return next;
    });
  }

  async function onEvidenceSelected(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (evidenceInputRef.current) evidenceInputRef.current.value = '';
    if (!requireAuth()) return;

    setError('');
    const remaining = MAX_VERIFICATION_FILES - evidenceFiles.length;
    if (remaining <= 0) {
      setError(t('create.evidenceMaxFiles', { count: MAX_VERIFICATION_FILES }));
      return;
    }

    setUploadingEvidence(true);
    try {
      for (const file of files.slice(0, remaining)) {
        const isImage = file.type.startsWith('image/');
        const isPdf = file.type === 'application/pdf';
        if (!isImage && !isPdf) {
          setError(t('create.evidenceInvalid'));
          continue;
        }
        if (file.size > MAX_VERIFICATION_BYTES) {
          setError(t('create.evidenceTooLarge'));
          continue;
        }

        const localPreview = isImage ? URL.createObjectURL(file) : '';
        const uploaded = await uploadDocument(file);
        setEvidenceFiles((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url: uploaded.url,
            fileName: uploaded.originalName || file.name,
            mimeType: uploaded.mimeType || file.type,
            fileSize: uploaded.size || file.size,
            isPublic: false,
            preview: localPreview,
          },
        ]);
      }
    } catch (err) {
      setError(err.message || t('create.evidenceUploadFailed'));
    } finally {
      setUploadingEvidence(false);
    }
  }

  function setEvidenceVisibility(id, isPublic) {
    setEvidenceFiles((prev) => prev.map((f) => (f.id === id ? { ...f, isPublic } : f)));
  }

  function removeEvidence(id) {
    setEvidenceFiles((prev) => {
      const next = prev.filter((p) => p.id !== id);
      const removed = prev.find((p) => p.id === id);
      if (removed?.preview?.startsWith('blob:')) URL.revokeObjectURL(removed.preview);
      return next;
    });
  }

  function addYoutube() {
    const id = extractYouTubeId(youtubeDraft);
    if (!id) {
      setError(t('create.youtubeInvalid'));
      return;
    }
    setError('');
    setForm((f) => ({ ...f, youtubeUrl: `https://www.youtube.com/watch?v=${id}` }));
    setYoutubeDraft('');
    setShowYoutube(false);
  }

  function clearYoutube() {
    setForm((f) => ({ ...f, youtubeUrl: '' }));
  }

  const fieldLabels = {
    title: t('create.fundraiserTitle'),
    categoryId: t('create.category'),
    beneficiaryType: t('create.beneficiary'),
    beneficiaryName: t('create.beneficiaryName'),
    story: t('create.story'),
    goalAmount: t('create.goal'),
    locationCity: t('create.city'),
    locationCommunity: t('create.community'),
    coverImageUrl: t('create.coverPhoto'),
  };

  function formatApiErrors(err) {
    const list = err.data?.errors;
    if (Array.isArray(list) && list.length) {
      return list
        .map((item) => {
          const field = item.field || item.path;
          const label = fieldLabels[field] || field;
          const message = item.message || item.msg || t('create.invalidValue');
          return label ? `${label}: ${message}` : message;
        })
        .join(' · ');
    }
    return err.data?.error || err.message || t('create.publishFailed');
  }

  const selectedCategory = categories.find((c) => String(c.id) === String(form.categoryId));
  const isOtherCategory = selectedCategory?.slug === 'other';

  function validateReceiving({ forPublish }) {
    if (!forPublish && receivingSelection.length === 0) return '';
    if (receivingSelection.length === 0) {
      setStep(6);
      return t('receiving.errRequired');
    }
    for (const item of receivingSelection) {
      const num = String(item.accountNumber || '').replace(/\s/g, '');
      if (!item.userReceivingAccountId && num.length < 4) {
        setStep(6);
        return t('receiving.errAccountNumber');
      }
    }
    return '';
  }

  function validateBeforeSubmit(publish) {
    if (isOtherCategory && form.categoryOther.trim().length < 2) {
      setStep(1);
      return t('create.errCategoryOther');
    }
    if (form.beneficiaryType !== 'self' && !form.beneficiaryName.trim()) {
      setStep(1);
      return form.beneficiaryType === 'charity'
        ? t('create.errCharityName')
        : t('create.errBeneficiaryName');
    }
    const goal = Number(form.goalAmount);
    if (!Number.isFinite(goal) || goal <= 0) {
      setStep(2);
      return t('create.errGoal');
    }
    if (!form.title || form.title.trim().length < 5) {
      setStep(3);
      return t('create.errTitle');
    }
    if (!form.story || form.story.trim().length < 50) {
      setStep(3);
      return t('create.errStory', { count: form.story?.trim().length || 0 });
    }
    const receivingError = validateReceiving({ forPublish: publish });
    if (receivingError) return receivingError;
    return '';
  }

  async function submit(publish) {
    if (submittingRef.current) return;
    setError('');
    if (!requireAuth()) return;
    if (uploading || uploadingEvidence) {
      setError(t('create.coverWait'));
      return;
    }

    const localError = validateBeforeSubmit(publish);
    if (localError) {
      setError(localError);
      return;
    }

    const media = [
      ...(form.youtubeUrl ? [{ type: 'youtube', url: form.youtubeUrl }] : []),
      ...photos.map((p) => ({ type: 'image', url: p.url })),
    ];
    const verificationDocs = evidenceFiles.map((f) => ({
      url: f.url,
      fileName: f.fileName,
      mimeType: f.mimeType,
      fileSize: f.fileSize,
      isPublic: f.isPublic,
    }));
    const receivingAccounts = receivingSelection.map((item) => ({
      platform: item.platform,
      accountNumber: item.accountNumber || undefined,
      saveToAccount: Boolean(item.saveToAccount),
      userReceivingAccountId: item.userReceivingAccountId || undefined,
    }));

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const data = await api('/api/fundraisers', {
        method: 'POST',
        auth: true,
        body: {
          title: form.title.trim(),
          story: form.story.trim(),
          categoryId: form.categoryId ? Number(form.categoryId) : undefined,
          categoryOther: isOtherCategory ? form.categoryOther.trim() || undefined : undefined,
          beneficiaryType: form.beneficiaryType,
          beneficiaryName:
            form.beneficiaryType === 'self' ? undefined : form.beneficiaryName.trim(),
          goalAmount: Number(form.goalAmount),
          currency: form.currency || DEFAULT_CURRENCY,
          locationCity: form.locationCity || undefined,
          locationCommunity: form.locationCommunity.trim() || undefined,
          coverImageUrl: photos[0]?.url || undefined,
          youtubeUrl: form.youtubeUrl || undefined,
          media,
          verificationDocs,
          receivingAccounts: receivingAccounts.length ? receivingAccounts : undefined,
          publish,
        },
      });
      navigate(`/fundraisers/${data.fundraiser.slug}`);
    } catch (err) {
      const firstField = err.data?.errors?.[0]?.field || err.data?.errors?.[0]?.path;
      if (
        ['categoryId', 'categoryOther', 'beneficiaryType', 'beneficiaryName'].includes(firstField)
      ) {
        setStep(1);
      } else if (firstField === 'goalAmount') {
        setStep(2);
      } else if (firstField === 'title' || firstField === 'story') {
        setStep(3);
      } else if (firstField === 'receivingAccounts') {
        setStep(6);
      } else if (firstField) {
        setStep(4);
      }
      setError(formatApiErrors(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const youtubeThumb = form.youtubeUrl ? youtubeThumbUrl(form.youtubeUrl) : null;
  const hasMedia = photos.length > 0 || Boolean(form.youtubeUrl);

  const sidebarCopy = {
    1: { title: t('create.sidebarTitleBeneficiary'), body: t('create.sidebarBodyBeneficiary') },
    2: { title: t('create.sidebarTitleGoal'), body: t('create.sidebarBodyGoal') },
    3: { title: t('create.sidebarTitleStory'), body: t('create.sidebarBodyStory') },
    4: { title: t('create.sidebarTitleMedia'), body: t('create.sidebarBodyMedia') },
    5: { title: t('create.sidebarTitleEvidence'), body: t('create.sidebarBodyEvidence') },
    6: { title: t('create.sidebarTitleReceiving'), body: t('create.sidebarBodyReceiving') },
    7: { title: t('create.sidebarTitleReview'), body: t('create.sidebarBodyReview') },
  }[step];

  const receivingReviewLabel =
    receivingSelection.length === 0
      ? t('create.reviewEmpty')
      : receivingSelection
          .map((item) => {
            const masked =
              maskAccount(item.accountNumber) ||
              savedReceiving.find((a) => a.platform === item.platform)?.accountNumberMasked ||
              '';
            return `${t(platformLabelKey(item.platform))}${masked ? ` · ${masked}` : ''}`;
          })
          .join(', ');

  const categoryLabel = selectedCategory
    ? isOtherCategory && form.categoryOther.trim()
      ? `${selectedCategory.names?.[i18n.language] || selectedCategory.names?.en} — ${form.categoryOther.trim()}`
      : selectedCategory.names?.[i18n.language] || selectedCategory.names?.en
    : t('create.reviewEmpty');
  const locationLabel = [form.locationCommunity, form.locationCity].filter(Boolean).join(', ') || t('create.reviewEmpty');
  const beneficiaryLabel =
    form.beneficiaryType === 'self'
      ? t('create.self')
      : [t(BENEFICIARY_OPTIONS.find((o) => o.value === form.beneficiaryType)?.labelKey || 'create.self'), form.beneficiaryName]
          .filter(Boolean)
          .join(' — ');
  const coverPreview = photos[0]?.preview || mediaUrl(photos[0]?.url) || youtubeThumb || '';

  function ReviewRow({ label, value, onEdit, multiline }) {
    return (
      <div className="create-review-row">
        <div className="create-review-row-main">
          <h3>{label}</h3>
          {multiline ? <p className="create-review-story">{value}</p> : <p>{value}</p>}
        </div>
        <button type="button" className="create-review-edit" onClick={onEdit}>
          {t('create.edit')}
        </button>
      </div>
    );
  }

  return (
    <div className="site-page create-page">
      <section className="section">
        <div className="container create-onboard">
          <aside className="create-onboard-sidebar">
            <header className="site-page-header create-onboard-intro">
              <p className="section-eyebrow">
                {t('create.stepOf', { current: step, total: TOTAL_STEPS })}
              </p>
              <h1 className="site-page-title">{sidebarCopy.title}</h1>
              <p className="section-lead">{sidebarCopy.body}</p>
            </header>
          </aside>

          <div className="create-onboard-main">
            <div className="site-page-panel create-onboard-card">
              <div
                className="create-onboard-progress"
                role="list"
                aria-label={t('create.stepOf', { current: step, total: TOTAL_STEPS })}
              >
            {[
              t('create.step1'),
              t('create.step2'),
              t('create.step3'),
              t('create.step4'),
              t('create.step5'),
              t('create.step6'),
              t('create.step7'),
            ].map((label, i) => {
              const n = i + 1;
              const state = step === n ? 'active' : step > n ? 'done' : '';
              return (
                <span key={label} role="listitem" className={state}>
                  <em aria-hidden>{n}</em>
                  {label}
                </span>
              );
            })}
          </div>

          {step === 1 && (
            <div className="create-onboard-form">
              <h2 className="create-onboard-section-title">{t('create.fundsGo')}</h2>
              <div className="create-field-row">
                <CityTypeahead
                  label={t('create.city')}
                  value={form.locationCity}
                  onChange={(locationCity) => setForm((f) => ({ ...f, locationCity }))}
                />
                <label className="create-field">
                  <span>{t('create.community')}</span>
                  <input
                    value={form.locationCommunity}
                    onChange={set('locationCommunity')}
                    maxLength={150}
                    placeholder={t('create.communityPlaceholder')}
                  />
                </label>
              </div>

              <h2 className="create-onboard-section-title">{t('create.beneficiary')}</h2>
              <div className="create-beneficiary-cards" role="radiogroup" aria-label={t('create.beneficiary')}>
                {BENEFICIARY_OPTIONS.map((opt) => {
                  const selected = form.beneficiaryType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`create-beneficiary-card ${selected ? 'active' : ''}`}
                      onClick={() => setForm((f) => ({ ...f, beneficiaryType: opt.value }))}
                    >
                      <span className="create-beneficiary-card-icon">
                        <BeneficiaryIcon type={opt.value} />
                      </span>
                      <span className="create-beneficiary-card-copy">
                        <strong>{t(opt.labelKey)}</strong>
                        <span>{t(opt.descKey)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {form.beneficiaryType !== 'self' && (
                <label className="create-field" style={{ marginTop: '0.85rem' }}>
                  <span>
                    {form.beneficiaryType === 'charity'
                      ? t('create.charityName')
                      : t('create.beneficiaryName')}
                  </span>
                  <input
                    value={form.beneficiaryName}
                    onChange={set('beneficiaryName')}
                    required
                    maxLength={150}
                  />
                </label>
              )}

              <h2 className="create-onboard-section-title">{t('create.categoryPrompt')}</h2>
              <div className="create-pills" role="group" aria-label={t('create.category')}>
                {categories.map((c) => {
                  const selected = String(form.categoryId) === String(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`create-pill ${selected ? 'active' : ''}`}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          categoryId: String(c.id),
                          categoryOther: c.slug === 'other' ? f.categoryOther : '',
                        }))
                      }
                    >
                      {c.names?.[i18n.language] || c.names?.en}
                    </button>
                  );
                })}
              </div>

              {isOtherCategory ? (
                <label className="create-field" style={{ marginTop: '0.85rem' }}>
                  <span>{t('create.categoryOther')}</span>
                  <input
                    value={form.categoryOther}
                    onChange={set('categoryOther')}
                    placeholder={t('create.categoryOtherPlaceholder')}
                    maxLength={150}
                    required
                    autoFocus
                  />
                </label>
              ) : null}

              {error && <p className="error">{error}</p>}

              <div className="create-onboard-actions">
                <button
                  type="button"
                  className="btn create-btn-continue"
                  onClick={() => {
                    if (isOtherCategory && form.categoryOther.trim().length < 2) {
                      setError(t('create.errCategoryOther'));
                      return;
                    }
                    setError('');
                    setStep(2);
                  }}
                >
                  {t('create.continue')}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="create-onboard-form">
              <h2 className="create-onboard-section-title">{t('create.currency')}</h2>
              <div className="create-pills" style={{ marginBottom: '1.75rem' }}>
                {CURRENCIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    className={`create-pill ${form.currency === c.code ? 'active' : ''}`}
                    onClick={() => setForm((f) => ({ ...f, currency: c.code }))}
                  >
                    {c.code}
                  </button>
                ))}
              </div>
              <h2 id="create-goal-heading" className="create-onboard-section-title">
                {t('create.goal')}
              </h2>
              <label className="create-field">
                <input
                  type="number"
                  min="1"
                  value={form.goalAmount}
                  onChange={set('goalAmount')}
                  placeholder={t('create.goalPlaceholder')}
                  aria-labelledby="create-goal-heading"
                />
              </label>
              <div className="create-pills" style={{ marginTop: '0.75rem' }}>
                {(GOAL_PRESETS[form.currency] || GOAL_PRESETS.ETB).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`create-pill ${Number(form.goalAmount) === preset ? 'active' : ''}`}
                    onClick={() => setForm((f) => ({ ...f, goalAmount: preset }))}
                  >
                    {money(preset, form.currency)}
                  </button>
                ))}
              </div>

              {error && <p className="error">{error}</p>}
              <div className="create-onboard-actions create-onboard-actions-split">
                <button type="button" className="btn create-btn-ghost" onClick={() => setStep(1)}>
                  {t('create.back')}
                </button>
                <button
                  type="button"
                  className="btn create-btn-continue"
                  onClick={() => {
                    setError('');
                    const goal = Number(form.goalAmount);
                    if (!Number.isFinite(goal) || goal <= 0) {
                      setError(t('create.errGoal'));
                      return;
                    }
                    setStep(3);
                  }}
                >
                  {t('create.continue')}
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="create-onboard-form">
              <h2 id="create-title-heading" className="create-onboard-section-title">
                {t('create.fundraiserTitle')}
              </h2>
              <label className="create-field" style={{ marginBottom: '1.75rem' }}>
                <input
                  value={form.title}
                  onChange={set('title')}
                  required
                  minLength={5}
                  aria-labelledby="create-title-heading"
                />
              </label>

              <h2 id="create-story-heading" className="create-onboard-section-title">
                {t('create.story')}
              </h2>
              <label className="create-field create-field-stack">
                <textarea
                  rows={12}
                  value={form.story}
                  onChange={set('story')}
                  minLength={50}
                  aria-labelledby="create-story-heading"
                />
              </label>
              <p className="create-onboard-hint">
                {t('create.storyHint')} ({form.story.trim().length}/50+)
              </p>
              {error && <p className="error">{error}</p>}
              <div className="create-onboard-actions create-onboard-actions-split">
                <button type="button" className="btn create-btn-ghost" onClick={() => setStep(2)}>
                  {t('create.back')}
                </button>
                <button
                  type="button"
                  className="btn create-btn-continue"
                  onClick={() => {
                    setError('');
                    if (!form.title || form.title.trim().length < 5) {
                      setError(t('create.errTitle'));
                      return;
                    }
                    if (!form.story || form.story.trim().length < 50) {
                      setError(t('create.errStory', { count: form.story?.trim().length || 0 }));
                      return;
                    }
                    setStep(4);
                  }}
                >
                  {t('create.continue')}
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="create-onboard-form">
              <h2 className="create-onboard-section-title">{t('create.mediaHeading')}</h2>
              <p className="create-onboard-hint" style={{ marginTop: 0, marginBottom: '1.25rem' }}>
                {t('create.mediaLead')}
              </p>

              {!hasMedia ? (
                <button
                  type="button"
                  className="create-media-dropzone"
                  onClick={openPhotoPicker}
                  disabled={uploading}
                >
                  <span className="create-media-dropzone-icon">
                    <MediaIcon />
                  </span>
                  <span className="create-media-dropzone-label">
                    {uploading ? t('create.coverUploading') : t('create.mediaUploadCta')}
                  </span>
                </button>
              ) : (
                <div className="create-media-preview">
                  {photos.length ? (
                    <div className="create-media-preview-grid">
                      {photos.map((photo, index) => (
                        <div key={photo.id} className={`create-media-preview-item ${index === 0 ? 'cover' : ''}`}>
                          <img src={photo.preview || mediaUrl(photo.url)} alt="" />
                          {index === 0 ? <span className="create-media-cover-tag">{t('create.coverPhoto')}</span> : null}
                          <button
                            type="button"
                            className="create-media-remove"
                            onClick={() => removePhoto(photo.id)}
                            aria-label={t('create.coverRemove')}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {form.youtubeUrl ? (
                    <div className="media-chip">
                      {youtubeThumb ? <img src={youtubeThumb} alt="" /> : null}
                      <div className="media-chip-body">
                        <strong>{t('create.youtubeAdded')}</strong>
                        <span className="meta">{form.youtubeUrl}</span>
                      </div>
                      <button type="button" className="btn create-btn-ghost" onClick={clearYoutube}>
                        {t('create.coverRemove')}
                      </button>
                    </div>
                  ) : null}

                  <div className="create-media-secondary">
                    <button
                      type="button"
                      className="btn create-btn-ghost"
                      onClick={openPhotoPicker}
                      disabled={uploading}
                    >
                      {uploading ? t('create.coverUploading') : t('create.photosAddMore')}
                    </button>
                    {!form.youtubeUrl ? (
                      <button
                        type="button"
                        className="btn create-btn-ghost"
                        onClick={() => setShowYoutube((v) => !v)}
                      >
                        {t('create.youtubeAdd')}
                      </button>
                    ) : null}
                  </div>
                </div>
              )}

              {!hasMedia && (
                <button
                  type="button"
                  className="create-media-youtube-toggle"
                  onClick={() => setShowYoutube((v) => !v)}
                >
                  {t('create.youtubeLabel')}
                </button>
              )}

              {showYoutube && !form.youtubeUrl && (
                <div className="youtube-add-row create-media-youtube-row">
                  <input
                    value={youtubeDraft}
                    onChange={(e) => setYoutubeDraft(e.target.value)}
                    placeholder={t('create.youtubePlaceholder')}
                  />
                  <button type="button" className="btn create-btn-ghost" onClick={addYoutube}>
                    {t('create.youtubeAdd')}
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                hidden
                onChange={onPhotosSelected}
              />

              {error && <p className="error">{error}</p>}

              <div className="create-onboard-actions create-onboard-actions-split">
                <button
                  type="button"
                  className="btn create-btn-ghost"
                  onClick={() => {
                    setError('');
                    setStep(3);
                  }}
                >
                  {t('create.back')}
                </button>
                <div className="create-onboard-actions-end">
                  <button
                    type="button"
                    className="btn create-btn-ghost"
                    onClick={() => {
                      setError('');
                      setStep(5);
                    }}
                    disabled={uploading}
                  >
                    {t('create.skipForNow')}
                  </button>
                  <button
                    type="button"
                    className="btn create-btn-continue"
                    onClick={() => {
                      setError('');
                      setStep(5);
                    }}
                    disabled={uploading}
                  >
                    {t('create.continue')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="create-onboard-form">
              <h2 className="create-onboard-section-title">{t('create.evidenceHeading')}</h2>
              <p className="create-onboard-hint" style={{ marginTop: 0, marginBottom: '0.85rem' }}>
                {t('create.evidenceLead')} {t('create.evidenceNoDelay')}
              </p>
              <div className="create-evidence-privacy doc-visibility-note" role="note">
                <strong>{t('create.docVisibilityTitle')}</strong>
                <ul>
                  <li>
                    <b>{t('create.docPrivateShort')}</b> — {t('create.docPrivateExplain')}
                  </li>
                  <li>
                    <b>{t('create.docPublicShort')}</b> — {t('create.docPublicExplain')}
                  </li>
                </ul>
                <p>{t('create.docVisibilityChange')}</p>
              </div>
              <ul className="create-evidence-examples">
                <li>{t('create.evidenceExample1')}</li>
                <li>{t('create.evidenceExample2')}</li>
                <li>{t('create.evidenceExample3')}</li>
                <li>{t('create.evidenceExample4')}</li>
              </ul>

              <button
                type="button"
                className="create-media-dropzone"
                onClick={openEvidencePicker}
                disabled={uploadingEvidence || evidenceFiles.length >= MAX_VERIFICATION_FILES}
              >
                <span className="create-media-dropzone-icon">
                  <MediaIcon />
                </span>
                <span className="create-media-dropzone-label">
                  {uploadingEvidence ? t('create.coverUploading') : t('create.evidenceUploadCta')}
                </span>
                <span className="create-media-dropzone-meta">{t('create.evidenceTypes')}</span>
              </button>

              {evidenceFiles.length > 0 && (
                <div className="create-evidence-list">
                  {evidenceFiles.map((file) => (
                    <div key={file.id} className="create-evidence-item">
                      {file.preview ? (
                        <img src={file.preview} alt="" />
                      ) : (
                        <span className="create-evidence-file-icon" aria-hidden>
                          PDF
                        </span>
                      )}
                      <div className="create-evidence-item-body">
                        <strong>{file.fileName}</strong>
                        <span className="meta">
                          {file.mimeType?.includes('pdf') ? 'PDF' : t('create.coverPhoto')} ·{' '}
                          {Math.max(1, Math.round((file.fileSize || 0) / 1024))} KB
                        </span>
                        <DocVisibilityToggle
                          isPublic={file.isPublic}
                          onChange={(next) => setEvidenceVisibility(file.id, next)}
                          name={file.fileName}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn create-btn-ghost"
                        onClick={() => removeEvidence(file.id)}
                      >
                        {t('create.coverRemove')}
                      </button>
                    </div>
                  ))}
                  <p className="create-onboard-hint">
                    {t('create.evidenceCount', {
                      count: evidenceFiles.length,
                      max: MAX_VERIFICATION_FILES,
                    })}
                  </p>
                </div>
              )}

              <input
                ref={evidenceInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
                multiple
                hidden
                onChange={onEvidenceSelected}
              />

              {error && <p className="error">{error}</p>}

              <div className="create-onboard-actions create-onboard-actions-split">
                <button
                  type="button"
                  className="btn create-btn-ghost"
                  onClick={() => {
                    setError('');
                    setStep(4);
                  }}
                >
                  {t('create.back')}
                </button>
                <div className="create-onboard-actions-end">
                  <button
                    type="button"
                    className="btn create-btn-ghost"
                    onClick={() => {
                      setError('');
                      setStep(6);
                    }}
                    disabled={uploadingEvidence}
                  >
                    {t('create.skipForNow')}
                  </button>
                  <button
                    type="button"
                    className="btn create-btn-continue"
                    onClick={() => {
                      setError('');
                      setStep(6);
                    }}
                    disabled={uploadingEvidence}
                  >
                    {t('create.continue')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="create-onboard-form">
              <h2 className="create-onboard-section-title">{t('receiving.stepTitle')}</h2>
              <p className="create-onboard-hint" style={{ marginTop: 0, marginBottom: '0.85rem' }}>
                {t('receiving.stepLead')}
              </p>
              <ReceivingAccountsPicker
                selection={receivingSelection}
                onChange={setReceivingSelection}
                savedAccounts={savedReceiving}
                showSaveCheckbox
                error={error}
              />
              <div className="create-onboard-actions create-onboard-actions-split">
                <button
                  type="button"
                  className="btn create-btn-ghost"
                  onClick={() => {
                    setError('');
                    setStep(5);
                  }}
                >
                  {t('create.back')}
                </button>
                <div className="create-onboard-actions-end">
                  <button
                    type="button"
                    className="btn create-btn-continue"
                    onClick={() => {
                      const err = validateReceiving({ forPublish: true });
                      if (err) {
                        setError(err);
                        return;
                      }
                      setError('');
                      setStep(7);
                    }}
                  >
                    {t('create.continue')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="create-onboard-form create-review-form">
              <div className="create-review-cover">
                {coverPreview ? (
                  <img src={coverPreview} alt="" />
                ) : (
                  <button type="button" className="create-review-cover-empty" onClick={() => setStep(4)}>
                    <MediaIcon />
                    <span>{t('create.reviewAddCover')}</span>
                  </button>
                )}
                <button type="button" className="create-review-edit create-review-cover-edit" onClick={() => setStep(4)}>
                  {t('create.edit')}
                </button>
              </div>

              <ReviewRow label={t('create.fundraiserTitle')} value={form.title || t('create.reviewEmpty')} onEdit={() => setStep(3)} />
              <ReviewRow
                label={t('create.goal')}
                value={money(Number(form.goalAmount) || 0, form.currency || DEFAULT_CURRENCY)}
                onEdit={() => setStep(2)}
              />
              <ReviewRow label={t('create.category')} value={categoryLabel} onEdit={() => setStep(1)} />
              <ReviewRow label={t('create.beneficiary')} value={beneficiaryLabel} onEdit={() => setStep(1)} />
              <ReviewRow label={t('create.reviewLocation')} value={locationLabel} onEdit={() => setStep(1)} />
              <ReviewRow
                label={t('create.story')}
                value={form.story || t('create.reviewEmpty')}
                onEdit={() => setStep(3)}
                multiline
              />
              <ReviewRow
                label={t('create.evidenceHeading')}
                value={
                  evidenceFiles.length
                    ? t('create.evidenceReviewCount', {
                        count: evidenceFiles.length,
                        public: evidenceFiles.filter((f) => f.isPublic).length,
                      })
                    : t('create.reviewEmpty')
                }
                onEdit={() => setStep(5)}
              />
              <ReviewRow
                label={t('receiving.reviewLabel')}
                value={receivingReviewLabel}
                onEdit={() => setStep(6)}
              />

              <p className="create-review-legal">{t('create.reviewLegal')}</p>

              {error && <p className="error">{error}</p>}

              <div className="create-onboard-actions create-onboard-actions-split">
                <button
                  type="button"
                  className="btn create-btn-ghost"
                  onClick={() => {
                    setError('');
                    setStep(6);
                  }}
                >
                  {t('create.back')}
                </button>
                <div className="create-onboard-actions-end">
                  <button
                    type="button"
                    className="btn create-btn-ghost"
                    onClick={() => submit(false)}
                    disabled={uploading || uploadingEvidence}
                  >
                    {t('create.saveDraft')}
                  </button>
                  <button
                    type="button"
                    className="btn create-btn-continue"
                    onClick={() => submit(true)}
                    disabled={uploading || uploadingEvidence}
                  >
                    {t('create.launch')}
                  </button>
                </div>
              </div>
            </div>
          )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
