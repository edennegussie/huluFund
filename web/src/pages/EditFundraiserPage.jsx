import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl, uploadDocument, uploadImage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import CityTypeahead from '../components/CityTypeahead';
import OrganizerStatusControls from '../components/OrganizerStatusControls';
import FetchSpinner from '../components/FetchSpinner';
import { extractYouTubeId, youtubeThumbUrl } from '../utils/youtube';
import RefTag from '../components/RefTag';
import DocVisibilityToggle from '../components/DocVisibilityToggle';
import ReceivingAccountsPicker from '../components/ReceivingAccountsPicker';

const MAX_MEDIA_ITEMS = 20;
const MAX_VERIFICATION_FILES = 10;
const MAX_VERIFICATION_BYTES = 4 * 1024 * 1024;
const LOCKED_STATUSES = ['under_review', 'removed'];
const TABS = ['details', 'media', 'updates', 'documents', 'receiving', 'status', 'more'];

function mediaFromFundraiser(c) {
  return (c.media || []).map((m) => ({ type: m.type, url: m.url, caption: m.caption || null }));
}

function mediaKey(items) {
  return JSON.stringify(items.map((m) => [m.type, m.url, m.caption || null]));
}

function formFromFundraiser(c) {
  return {
    title: c.title || '',
    summary: c.summary || '',
    story: c.story || '',
    goalAmount: String(c.goalAmount ?? ''),
    categoryId: c.categoryId ? String(c.categoryId) : '',
    categoryOther: c.categoryOther || '',
    beneficiaryType: c.beneficiaryType || 'self',
    beneficiaryName: c.beneficiaryName || '',
    locationCity: c.locationCity || '',
    locationCommunity: c.locationCommunity || '',
  };
}

export default function EditFundraiserPage() {
  const { slug } = useParams();
  const { t, i18n } = useTranslation();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const photoInputRef = useRef(null);
  const docInputRef = useRef(null);

  const [fundraiser, setFundraiser] = useState(null);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(null);
  const [media, setMedia] = useState([]);
  const [youtubeDraft, setYoutubeDraft] = useState('');
  const [updates, setUpdates] = useState([]);
  const [docs, setDocs] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('details');
  const [savedReceiving, setSavedReceiving] = useState([]);
  const [receivingSelection, setReceivingSelection] = useState([]);
  const [receivingBaseline, setReceivingBaseline] = useState('[]');

  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [saveError, setSaveError] = useState('');
  const [confirmUnverify, setConfirmUnverify] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [docBusy, setDocBusy] = useState(false);
  const [docError, setDocError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  function receivingFromFundraiser(c, wallet = []) {
    return (c.receivingAccounts || []).map((a) => {
      const saved = wallet.find((w) => w.platform === a.platform);
      return {
        platform: a.platform,
        accountNumber: a.accountNumber || saved?.accountNumber || '',
        userReceivingAccountId: a.userReceivingAccountId || saved?.id || null,
        saveToAccount: false,
      };
    });
  }

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const data = await api(`/api/fundraisers/${slug}`);
      const c = data.fundraiser;
      if (!user || c.organizerId !== user.id) {
        setLoadError(t('manage.notOwner'));
        return;
      }
      setFundraiser(c);
      setForm(formFromFundraiser(c));
      setMedia(mediaFromFundraiser(c));
      setUpdates(data.updates || []);
      const [docData, walletData] = await Promise.all([
        api(`/api/fundraisers/${c.id}/verification-docs`),
        api('/api/me/receiving-accounts', { auth: true }).catch(() => ({ accounts: [] })),
      ]);
      setDocs(docData.docs || []);
      const wallet = walletData.accounts || [];
      setSavedReceiving(wallet);
      const selection = receivingFromFundraiser(c, wallet);
      setReceivingSelection(selection);
      setReceivingBaseline(JSON.stringify(selection));
    } catch (err) {
      setLoadError(err.message);
    }
  }, [slug, user, t]);

  useEffect(() => {
    if (!loading && !user) navigate(`/signin?next=${encodeURIComponent(`/fundraisers/${slug}/manage`)}`);
  }, [loading, user, navigate, slug]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  useEffect(() => {
    api('/api/fundraisers/categories').then((d) => setCategories(d.categories || []));
  }, []);

  if (loading || !user) {
    return (
      <div className="site-page account-page manage-page">
        <section className="section">
          <div className="container account-shell">
            <FetchSpinner label={t('manage.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="site-page account-page manage-page">
        <section className="section">
          <div className="container account-shell error">{loadError}</div>
        </section>
      </div>
    );
  }
  if (!fundraiser || !form) {
    return (
      <div className="site-page account-page manage-page">
        <section className="section">
          <div className="container account-shell">
            <FetchSpinner label={t('manage.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  const backTo =
    location.state?.from === '/my-fundraisers' ? '/my-fundraisers' : `/fundraisers/${fundraiser.slug}`;
  const locked = LOCKED_STATUSES.includes(fundraiser.status) || Boolean(fundraiser.deletedAt);
  const selectedCategory = categories.find((c) => String(c.id) === String(form.categoryId));
  const isOtherCategory = selectedCategory?.slug === 'other';
  const savedForm = formFromFundraiser(fundraiser);
  const detailsDirty = Object.keys(savedForm).some(
    (key) => String(form[key]).trim() !== String(savedForm[key]).trim()
  );
  const mediaDirty = mediaKey(media) !== mediaKey(mediaFromFundraiser(fundraiser));
  const receivingDirty = JSON.stringify(receivingSelection) !== receivingBaseline;
  const dirtyByTab = {
    details: detailsDirty,
    media: mediaDirty,
    receiving: receivingDirty,
  };
  const tabDirty = Boolean(dirtyByTab[tab]);

  function set(field) {
    return (e) => {
      const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      setForm((f) => ({ ...f, [field]: value }));
    };
  }

  function validate() {
    if (form.title.trim().length < 5) return t('create.errTitle');
    if (form.story.trim().length < 50) {
      return t('create.errStory', { count: form.story.trim().length });
    }
    const goal = Number(form.goalAmount);
    if (!Number.isFinite(goal) || goal <= 0) return t('create.errGoal');
    if (goal < Number(fundraiser.amountRaised || 0)) return t('manage.errGoalBelowRaised');
    if (isOtherCategory && form.categoryOther.trim().length < 2) return t('create.errCategoryOther');
    if (form.beneficiaryType !== 'self' && !form.beneficiaryName.trim()) {
      return form.beneficiaryType === 'charity'
        ? t('create.errCharityName')
        : t('create.errBeneficiaryName');
    }
    return '';
  }

  function save(e) {
    e?.preventDefault?.();
    setSaveError('');
    setSaveMsg('');
    if (!tabDirty) {
      setSaveMsg(t('manage.noChanges'));
      return;
    }
    if (tab === 'details') {
      const problem = validate();
      if (problem) {
        setSaveError(problem);
        return;
      }
    }
    if (tab === 'receiving') {
      if (receivingSelection.length === 0 && fundraiser.status === 'active') {
        setSaveError(t('receiving.errRequired'));
        return;
      }
      for (const item of receivingSelection) {
        const num = String(item.accountNumber || '').replace(/\s/g, '');
        if (!item.userReceivingAccountId && num.length < 4) {
          setSaveError(t('receiving.errAccountNumber'));
          return;
        }
      }
    }
    if (fundraiser.isVerified && (tab === 'details' || tab === 'media')) {
      setConfirmUnverify(true);
      return;
    }
    submitChanges();
  }

  /** Puts the current tab back to the last saved values. */
  function cancelChanges() {
    setSaveError('');
    setSaveMsg('');
    if (tab === 'media') {
      setMedia(mediaFromFundraiser(fundraiser));
      setYoutubeDraft('');
    } else if (tab === 'receiving') {
      const selection = receivingFromFundraiser(fundraiser, savedReceiving);
      setReceivingSelection(selection);
      setReceivingBaseline(JSON.stringify(selection));
    } else {
      setForm(savedForm);
    }
  }

  function bodyForTab() {
    if (tab === 'media') return { media };
    if (tab === 'receiving') {
      return {
        receivingAccounts: receivingSelection.map((item) => ({
          platform: item.platform,
          accountNumber: item.accountNumber || undefined,
          saveToAccount: Boolean(item.saveToAccount),
          userReceivingAccountId: item.userReceivingAccountId || undefined,
        })),
      };
    }
    return {
      title: form.title.trim(),
      summary: form.summary.trim(),
      story: form.story.trim(),
      goalAmount: Number(form.goalAmount),
      categoryId: form.categoryId ? Number(form.categoryId) : undefined,
      categoryOther: isOtherCategory ? form.categoryOther.trim() : null,
      beneficiaryType: form.beneficiaryType,
      beneficiaryName: form.beneficiaryType === 'self' ? null : form.beneficiaryName.trim(),
      locationCity: form.locationCity.trim(),
      locationCommunity: form.locationCommunity.trim(),
    };
  }

  async function submitChanges() {
    setConfirmUnverify(false);
    setSaving(true);
    try {
      const data = await api(`/api/fundraisers/${fundraiser.id}`, {
        method: 'PATCH',
        body: bodyForTab(),
      });
      const saved = formFromFundraiser(data.fundraiser);
      setFundraiser(data.fundraiser);
      // Keep unsaved edits on other tabs; only the saved tab adopts the server values.
      if (tab === 'media') {
        setMedia(mediaFromFundraiser(data.fundraiser));
      } else if (tab === 'receiving') {
        const selection = receivingFromFundraiser(data.fundraiser, savedReceiving);
        setReceivingSelection(selection);
        setReceivingBaseline(JSON.stringify(selection));
        const wallet = await api('/api/me/receiving-accounts', { auth: true }).catch(() => ({
          accounts: [],
        }));
        setSavedReceiving(wallet.accounts || []);
      } else {
        setForm(saved);
      }
      setSaveMsg(
        fundraiser.isVerified && !data.fundraiser.isVerified ? t('manage.savedUnverified') : t('manage.saved')
      );
    } catch (err) {
      setSaveError(err.message || t('manage.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function onPhotosSelected(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setSaveError('');
    setUploadingPhoto(true);
    try {
      const remaining = MAX_MEDIA_ITEMS - media.length;
      const chosen = files.slice(0, remaining);
      const uploaded = [];
      for (const file of chosen) {
        const res = await uploadImage(file);
        uploaded.push({ type: 'image', url: res.url, caption: null });
      }
      setMedia((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setUploadingPhoto(false);
    }
  }

  function removeMedia(index) {
    setMedia((prev) => prev.filter((_, i) => i !== index));
  }

  function makeCover(index) {
    setMedia((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.unshift(item);
      return next;
    });
  }

  function addYoutube() {
    const id = extractYouTubeId(youtubeDraft);
    if (!id) return;
    if (media.length >= MAX_MEDIA_ITEMS) return;
    setMedia((prev) => [...prev, { type: 'youtube', url: id, caption: null }]);
    setYoutubeDraft('');
  }

  async function onDocsSelected(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setDocError('');
    setDocBusy(true);
    try {
      const remaining = MAX_VERIFICATION_FILES - docs.length;
      const chosen = files.slice(0, remaining);
      const prepared = [];
      for (const file of chosen) {
        if (file.size > MAX_VERIFICATION_BYTES) {
          setDocError(t('create.evidenceTooLarge'));
          continue;
        }
        const uploaded = await uploadDocument(file);
        prepared.push({
          url: uploaded.url,
          fileName: uploaded.originalName || uploaded.fileName || file.name,
          mimeType: uploaded.mimeType || file.type,
          fileSize: uploaded.size || file.size,
          isPublic: false,
        });
      }
      if (!prepared.length) return;
      const res = await api(`/api/fundraisers/${fundraiser.id}/verification-docs`, {
        method: 'POST',
        body: { docs: prepared },
      });
      setDocs(res.docs || []);
    } catch (err) {
      setDocError(err.message);
    } finally {
      setDocBusy(false);
    }
  }

  async function setDocVisibility(docId, isPublic) {
    setDocError('');
    setDocBusy(true);
    try {
      const res = await api(`/api/fundraisers/${fundraiser.id}/verification-docs/${docId}`, {
        method: 'PATCH',
        body: { isPublic },
      });
      setDocs((prev) => prev.map((d) => (d.id === docId ? res.doc : d)));
    } catch (err) {
      setDocError(err.message);
    } finally {
      setDocBusy(false);
    }
  }

  async function removeDoc(docId) {
    if (!window.confirm(t('manage.docRemoveConfirm'))) return;
    setDocError('');
    setDocBusy(true);
    try {
      await api(`/api/fundraisers/${fundraiser.id}/verification-docs/${docId}`, { method: 'DELETE' });
      setDocs((prev) => prev.filter((d) => d.id !== docId));
    } catch (err) {
      setDocError(err.message);
    } finally {
      setDocBusy(false);
    }
  }

  async function deleteFundraiser() {
    if (!window.confirm(t('myFundraisers.deleteConfirm'))) return;
    setDeleteBusy(true);
    try {
      await api(`/api/fundraisers/${fundraiser.id}`, { method: 'DELETE' });
      navigate('/my-fundraisers');
    } catch (err) {
      setSaveError(err.message || t('myFundraisers.deleteFailed'));
      setDeleteBusy(false);
    }
  }

  return (
    <div className="site-page account-page manage-page">
      <section className="section">
        <div className="container account-shell manage-shell">
          <header className="manage-top">
            <div className="manage-top-copy">
              <Link to={backTo} className="manage-back">
                ← {backTo === '/my-fundraisers' ? t('accountMenu.fundraisers') : t('manage.backToFundraiser')}
              </Link>
              <h1 className="site-page-title manage-title">{t('manage.title')}</h1>
              <p className="manage-fundraiser-name">{fundraiser.title}</p>
              <div className="manage-ref">
                <RefTag value={fundraiser.ref} label={t('ref.fundraiser')} />
                <span
                  className={`organizer-status-badge organizer-status-badge--${
                    fundraiser.deletedAt ? 'deleted' : fundraiser.status
                  }`}
                >
                  {fundraiser.deletedAt
                    ? t('myFundraisers.deleted')
                    : t(`myFundraisers.statusLabel.${fundraiser.status}`, {
                        defaultValue: fundraiser.status,
                      })}
                </span>
                {fundraiser.isVerified ? (
                  <span className="manage-verified-pill">{t('fundraiser.verifiedFundraiser')}</span>
                ) : null}
              </div>
            </div>
          </header>

          {locked ? (
            <p className="manage-lock-banner">
              {fundraiser.deletedAt
                ? t('manage.lockedDeleted')
                : t(`myFundraisers.statusLocked.${fundraiser.status}`)}
            </p>
          ) : null}

          <nav className="manage-tabs" role="tablist" aria-label={t('manage.title')}>
            {TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`manage-tab${tab === id ? ' is-active' : ''}`}
                onClick={() => setTab(id)}
              >
                {t(`manage.tabs.${id}`)}
                {dirtyByTab[id] ? <span className="manage-tab-dot" aria-label={t('manage.unsaved')} /> : null}
              </button>
            ))}
          </nav>

          <div className="manage-panel" role="tabpanel">
            {tab === 'details' ? (
              <form className="manage-form" onSubmit={save}>
                <fieldset disabled={locked || saving} className="manage-fieldset">
                  <label className="create-field">
                    <span>{t('create.fundraiserTitle')}</span>
                    <input value={form.title} onChange={set('title')} maxLength={150} required />
                  </label>
                  <label className="create-field">
                    <span>{t('manage.summary')}</span>
                    <input value={form.summary} onChange={set('summary')} maxLength={280} />
                  </label>
                  <div className="manage-form-row">
                    <label className="create-field">
                      <span>{t('create.goal')}</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={form.goalAmount}
                        onChange={set('goalAmount')}
                        required
                      />
                    </label>
                    <label className="create-field">
                      <span>{t('create.category')}</span>
                      <select value={form.categoryId} onChange={set('categoryId')}>
                        <option value="">—</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.names?.[i18n.language] || c.names?.en}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {isOtherCategory ? (
                    <label className="create-field">
                      <span>{t('create.categoryOther')}</span>
                      <input
                        value={form.categoryOther}
                        onChange={set('categoryOther')}
                        placeholder={t('create.categoryOtherPlaceholder')}
                        maxLength={150}
                        required
                      />
                    </label>
                  ) : null}

                  <div className="manage-form-row">
                    <label className="create-field">
                      <span>{t('create.beneficiary')}</span>
                      <select value={form.beneficiaryType} onChange={set('beneficiaryType')}>
                        <option value="self">{t('create.self')}</option>
                        <option value="someone_else">{t('create.someoneElse')}</option>
                        <option value="charity">{t('create.charity')}</option>
                      </select>
                    </label>
                    {form.beneficiaryType !== 'self' ? (
                      <label className="create-field">
                        <span>
                          {form.beneficiaryType === 'charity'
                            ? t('create.charityName')
                            : t('create.beneficiaryName')}
                        </span>
                        <input
                          value={form.beneficiaryName}
                          onChange={set('beneficiaryName')}
                          maxLength={150}
                          required
                        />
                      </label>
                    ) : null}
                  </div>

                  <div className="manage-form-row">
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
                      />
                    </label>
                  </div>

                  <label className="create-field create-field-stack">
                    <span>{t('create.story')}</span>
                    <textarea value={form.story} onChange={set('story')} rows={8} maxLength={20000} required />
                  </label>
                </fieldset>
              </form>
            ) : null}

            {tab === 'media' ? (
              <div className="manage-section">
                <p className="manage-section-lead">{t('create.mediaLead')}</p>
                <div className="manage-media-grid">
                  {media.map((m, index) => (
                    <div key={`${m.type}-${m.url}`} className="manage-media-item">
                      <img
                        src={m.type === 'youtube' ? youtubeThumbUrl(m.url) : mediaUrl(m.url)}
                        alt=""
                      />
                      {index === 0 && m.type === 'image' ? (
                        <span className="manage-media-badge">{t('manage.cover')}</span>
                      ) : null}
                      {!locked ? (
                        <button
                          type="button"
                          className="manage-media-remove"
                          onClick={() => removeMedia(index)}
                          aria-label={t('manage.removePhoto')}
                          title={t('manage.removePhoto')}
                        >
                          ×
                        </button>
                      ) : null}
                      {!locked && index > 0 && m.type === 'image' ? (
                        <div className="manage-media-actions">
                          <button type="button" className="btn btn-ghost" onClick={() => makeCover(index)}>
                            {t('manage.makeCover')}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
                {!media.length ? <p className="meta">{t('manage.noMedia')}</p> : null}
                {!locked ? (
                  <div className="manage-media-add">
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={uploadingPhoto || media.length >= MAX_MEDIA_ITEMS}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      {uploadingPhoto ? t('create.coverUploading') : t('create.photosAddMore')}
                    </button>
                    <div className="manage-youtube-row">
                      <input
                        value={youtubeDraft}
                        onChange={(e) => setYoutubeDraft(e.target.value)}
                        placeholder="https://youtube.com/watch?v=…"
                      />
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={addYoutube}
                        disabled={!youtubeDraft.trim()}
                      >
                        {t('manage.addVideo')}
                      </button>
                    </div>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={onPhotosSelected}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === 'updates' ? (
              <UpdatesManager
                fundraiserId={fundraiser.id}
                locked={locked}
                updates={updates}
                onChange={setUpdates}
              />
            ) : null}

            {tab === 'documents' ? (
              <div className="manage-section">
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
                  <p>{t('create.docVisibilityChange')} {t('create.evidenceNoDelay')}</p>
                </div>
                {docs.length ? (
                  <ul className="manage-doc-list">
                    {docs.map((d) => (
                      <li key={d.id}>
                        <a href={mediaUrl(d.url)} target="_blank" rel="noreferrer">
                          {d.fileName || t('manage.document')}
                        </a>
                        <div className="manage-doc-actions">
                          <DocVisibilityToggle
                            isPublic={d.isPublic}
                            disabled={locked || docBusy}
                            onChange={(next) => setDocVisibility(d.id, next)}
                            name={d.fileName || t('manage.document')}
                          />
                          {!locked ? (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              disabled={docBusy}
                              onClick={() => removeDoc(d.id)}
                            >
                              {t('manage.remove')}
                            </button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="meta">{t('manage.noDocs')}</p>
                )}
                {docError ? <p className="error">{docError}</p> : null}
                {!locked ? (
                  <div className="manage-doc-upload">
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={docBusy || docs.length >= MAX_VERIFICATION_FILES}
                      onClick={() => docInputRef.current?.click()}
                    >
                      {docBusy ? t('manage.uploading') : t('create.evidenceUploadCta')}
                    </button>
                    <span className="meta">{t('create.evidenceTypes')}</span>
                    <input
                      ref={docInputRef}
                      type="file"
                      accept="image/*,application/pdf"
                      multiple
                      className="sr-only"
                      onChange={onDocsSelected}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === 'receiving' ? (
              <form className="manage-form" onSubmit={save}>
                <fieldset disabled={locked || saving} className="manage-fieldset">
                  <p className="meta" style={{ marginTop: 0 }}>
                    {t('receiving.manageLead')}
                  </p>
                  <ReceivingAccountsPicker
                    selection={receivingSelection}
                    onChange={setReceivingSelection}
                    savedAccounts={savedReceiving}
                    showSaveCheckbox
                  />
                </fieldset>
                {saveError ? <p className="error">{saveError}</p> : null}
                {saveMsg ? <p className="settings-success manage-feedback">{saveMsg}</p> : null}
                {!locked ? (
                  <div className="site-page-cta">
                    <button
                      type="submit"
                      className="btn btn-outline"
                      disabled={saving || !receivingDirty}
                    >
                      {saving ? t('settings.saving') : t('settings.saveChanges')}
                    </button>
                    {receivingDirty ? (
                      <button type="button" className="btn btn-ghost" onClick={cancelChanges}>
                        {t('manage.cancel')}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </form>
            ) : null}

            {tab === 'status' ? (
              <div className="manage-section manage-status-panel">
                <p className="manage-section-lead">{t('manage.statusLead')}</p>
                {fundraiser.deletedAt ? (
                  <p className="meta">{t('manage.lockedDeleted')}</p>
                ) : (
                  <OrganizerStatusControls
                    fundraiser={fundraiser}
                    layout="stack"
                    onUpdated={(c) => setFundraiser({ ...fundraiser, ...c })}
                  />
                )}
              </div>
            ) : null}

            {tab === 'more' ? (
              <div className="manage-section manage-more">
                {!fundraiser.deletedAt && fundraiser.status !== 'under_review' ? (
                  <div className="manage-danger">
                    <h3>{t('manage.deleteTitle')}</h3>
                    <p className="meta">{t('manage.deleteLead')}</p>
                    <button
                      type="button"
                      className="btn btn-ghost settings-deactivate-btn"
                      disabled={deleteBusy}
                      onClick={deleteFundraiser}
                    >
                      {t('myFundraisers.delete')}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {saveError || saveMsg || (tabDirty && !locked) ? (
              <div className={`manage-panel-footer${tabDirty && !locked ? ' is-dirty' : ''}`}>
                <div className="manage-panel-footer-status">
                  {saveError ? (
                    <p className="error manage-feedback">{saveError}</p>
                  ) : saveMsg && !tabDirty ? (
                    <p className="settings-success manage-feedback">{saveMsg}</p>
                  ) : tabDirty ? (
                    <span className="meta">{t('manage.unsaved')}</span>
                  ) : null}
                </div>
                {tabDirty && !locked ? (
                  <div className="manage-panel-footer-actions">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={saving || uploadingPhoto}
                      onClick={cancelChanges}
                    >
                      {t('manage.cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving || uploadingPhoto}
                      onClick={save}
                    >
                      {saving ? t('settings.saving') : t('settings.saveChanges')}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {confirmUnverify ? (
        <div
          className="hf-report-backdrop"
          role="presentation"
          onClick={() => setConfirmUnverify(false)}
        >
          <div
            className="hf-report-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="manage-unverify-title"
            aria-describedby="manage-unverify-body"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="hf-report-header">
              <h2 id="manage-unverify-title" className="hf-report-title">
                {t('manage.unverifyTitle')}
              </h2>
              <button
                type="button"
                className="hf-report-close"
                onClick={() => setConfirmUnverify(false)}
                aria-label={t('share.close')}
              >
                ×
              </button>
            </header>
            <div className="hf-report-body">
              <p id="manage-unverify-body">{t('manage.unverifyConfirm')}</p>
              <div className="site-page-cta">
                <button type="button" className="btn btn-primary" onClick={submitChanges}>
                  {t('manage.unverifySave')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setConfirmUnverify(false)}
                >
                  {t('manage.unverifyCancel')}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function UpdatesManager({ fundraiserId, locked, updates, onChange }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function resetForm() {
    setTitle('');
    setBody('');
    setEditingId(null);
  }

  async function submit(e) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    setError('');
    try {
      if (editingId) {
        const data = await api(`/api/fundraisers/${fundraiserId}/updates/${editingId}`, {
          method: 'PATCH',
          body: { title: title.trim(), body: body.trim() },
        });
        onChange(updates.map((u) => (u.id === editingId ? data.update : u)));
      } else {
        const data = await api(`/api/fundraisers/${fundraiserId}/updates`, {
          method: 'POST',
          body: { title: title.trim(), body: body.trim() },
        });
        onChange([data.update, ...updates]);
      }
      resetForm();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!window.confirm(t('manage.updateDeleteConfirm'))) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/fundraisers/${fundraiserId}/updates/${id}`, { method: 'DELETE' });
      onChange(updates.filter((u) => u.id !== id));
      if (editingId === id) resetForm();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="manage-section">
      <p className="manage-section-lead">{t('manage.updatesLead')}</p>

      {!locked ? (
        <form className="manage-form manage-update-form" onSubmit={submit}>
          <label className="create-field">
            <span>{t('manage.updateTitle')}</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
          </label>
          <label className="create-field create-field-stack">
            <span>{t('manage.updateBody')}</span>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={10000} required />
          </label>
          {error ? <p className="error">{error}</p> : null}
          <div className="manage-inline-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || !title.trim() || !body.trim()}>
              {editingId ? t('manage.saveUpdate') : t('manage.postUpdate')}
            </button>
            {editingId ? (
              <button type="button" className="btn btn-ghost" onClick={resetForm}>
                {t('profile.cancel')}
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      <ul className="manage-update-list">
        {updates.length ? (
          updates.map((u) => (
            <li key={u.id}>
              <div className="manage-update-head">
                <strong>{u.title}</strong>
                <time className="meta">{new Date(u.created_at).toLocaleDateString()}</time>
              </div>
              <p>{u.body}</p>
              {!locked ? (
                <div className="manage-update-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(u.id);
                      setTitle(u.title);
                      setBody(u.body);
                    }}
                  >
                    {t('create.edit')}
                  </button>
                  <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => remove(u.id)}>
                    {t('myFundraisers.delete')}
                  </button>
                </div>
              ) : null}
            </li>
          ))
        ) : (
          <li className="meta manage-empty">{t('fundraiser.noUpdates')}</li>
        )}
      </ul>
    </div>
  );
}
