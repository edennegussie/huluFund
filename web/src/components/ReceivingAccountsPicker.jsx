import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RECEIVING_PLATFORMS,
  platformLabelKey,
  receivingPlatform,
} from '../utils/receivingPlatforms';

function PlatformIcon({ platform, small = false }) {
  const details = receivingPlatform(platform) || {
    mark: String(platform || '?').slice(0, 2).toUpperCase(),
    color: '#475467',
  };
  return (
    <span
      className={`receiving-method-icon ${small ? 'is-small' : ''}`}
      style={{ '--method-color': details.color }}
      aria-hidden
    >
      {details.mark}
    </span>
  );
}

/** Searchable receiving-method picker used by fundraiser create and manage flows. */
export default function ReceivingAccountsPicker({
  selection,
  onChange,
  savedAccounts = [],
  showSaveCheckbox = true,
  error = '',
}) {
  const { t } = useTranslation();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selectedMap = new Map(selection.map((s) => [s.platform, s]));
  const saveToAccount = selection.some((s) => s.saveToAccount);
  const availablePlatforms = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return RECEIVING_PLATFORMS.filter((platform) => {
      if (selectedMap.has(platform.id)) return false;
      if (!term) return true;
      return t(platform.labelKey).toLocaleLowerCase().includes(term);
    });
  }, [query, selection, t]);
  const mobilePlatforms = availablePlatforms.filter((platform) => platform.kind === 'mobile');
  const bankPlatforms = availablePlatforms.filter((platform) => platform.kind === 'bank');

  function upsert(platform, patch) {
    const existing = selectedMap.get(platform);
    if (!existing && !patch.enabled) return;
    if (existing && patch.enabled === false) {
      onChange(selection.filter((s) => s.platform !== platform));
      return;
    }
    const nextItem = {
      platform,
      accountNumber: patch.accountNumber ?? existing?.accountNumber ?? '',
      saveToAccount: patch.saveToAccount ?? existing?.saveToAccount ?? saveToAccount,
      userReceivingAccountId:
        patch.userReceivingAccountId !== undefined
          ? patch.userReceivingAccountId
          : existing?.userReceivingAccountId ?? null,
    };
    if (existing) {
      onChange(selection.map((s) => (s.platform === platform ? nextItem : s)));
    } else {
      onChange([...selection, nextItem]);
    }
  }

  function setSaveToAccount(checked) {
    onChange(selection.map((s) => ({ ...s, saveToAccount: checked })));
  }

  function togglePlatform(platform) {
    if (selectedMap.has(platform)) {
      upsert(platform, { enabled: false });
      return;
    }
    const saved = savedAccounts.find((a) => a.platform === platform);
    upsert(platform, {
      enabled: true,
      accountNumber: saved?.accountNumber || '',
      userReceivingAccountId: saved?.id || null,
      saveToAccount,
    });
  }

  function selectSaved(account) {
    upsert(account.platform, {
      enabled: true,
      accountNumber: account.accountNumber || '',
      userReceivingAccountId: account.id,
      saveToAccount,
    });
  }

  function addPlatform(platform) {
    const saved = savedAccounts.find((account) => account.platform === platform);
    upsert(platform, {
      enabled: true,
      accountNumber: saved?.accountNumber || '',
      userReceivingAccountId: saved?.id || null,
      saveToAccount,
    });
  }

  function renderCatalogGroup(title, platforms) {
    if (!platforms.length) return null;
    return (
      <section className="receiving-catalog-group">
        <h4>{title}</h4>
        <div className="receiving-catalog-grid">
          {platforms.map((platform) => (
            <button
              key={platform.id}
              type="button"
              className="receiving-catalog-method"
              onClick={() => addPlatform(platform.id)}
            >
              <PlatformIcon platform={platform.id} />
              <span>{t(platform.labelKey)}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="receiving-picker">
      {savedAccounts.length > 0 ? (
        <div className="receiving-picker-saved">
          <p className="receiving-picker-label">{t('receiving.savedTitle')}</p>
          <ul className="receiving-picker-saved-list">
            {savedAccounts.map((account) => {
              const isOn = selectedMap.has(account.platform);
              return (
                <li key={account.id}>
                  <button
                    type="button"
                    className={`receiving-picker-saved-btn ${isOn ? 'active' : ''}`}
                    onClick={() =>
                      isOn
                        ? upsert(account.platform, { enabled: false })
                        : selectSaved(account)
                    }
                  >
                    <PlatformIcon platform={account.platform} small />
                    <span className="receiving-picker-platform">{t(platformLabelKey(account.platform))}</span>
                    <span className="meta">
                      {account.accountNumberMasked ||
                        (account.accountNumber
                          ? `****${String(account.accountNumber).slice(-4)}`
                          : '')}
                    </span>
                    <span className="receiving-picker-check" aria-hidden>
                      {isOn ? '✓' : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="receiving-picker-header">
        <div className="receiving-picker-header-copy">
          <p className="receiving-picker-label">{t('receiving.selectedTitle')}</p>
          <p className="meta receiving-picker-lead">{t('receiving.selectedLead')}</p>
        </div>
        {showSaveCheckbox ? (
          <label className="receiving-picker-save receiving-picker-save-header">
            <input
              type="checkbox"
              checked={saveToAccount}
              disabled={selection.length === 0}
              onChange={(e) => setSaveToAccount(e.target.checked)}
            />
            <span>{t('receiving.saveToAccount')}</span>
          </label>
        ) : null}
      </div>

      {selection.length ? (
        <ul className="receiving-selected-list">
          {selection.map((selected) => {
            const platform = receivingPlatform(selected.platform);
            const saved = savedAccounts.find((account) => account.platform === selected.platform);
            return (
              <li key={selected.platform} className="receiving-selected-card">
                <div className="receiving-selected-method">
                  <PlatformIcon platform={selected.platform} />
                  <div>
                    <strong>{t(platformLabelKey(selected.platform))}</strong>
                    <span>{platform?.kind === 'bank' ? t('receiving.bankAccount') : t('receiving.digitalWallet')}</span>
                  </div>
                </div>
                <div className="receiving-selected-entry">
                  <label>
                    <span>{t('receiving.accountNumber')}</span>
                    <input
                      className="receiving-picker-account-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={selected.accountNumber}
                      placeholder={
                        saved?.accountLast4
                          ? t('receiving.accountPlaceholderSaved', { last4: saved.accountLast4 })
                          : t('receiving.accountPlaceholder')
                      }
                      onChange={(e) =>
                        upsert(selected.platform, {
                          accountNumber: e.target.value,
                          userReceivingAccountId: null,
                        })
                      }
                      required
                    />
                  </label>
                  <button
                    type="button"
                    className="receiving-selected-remove"
                    onClick={() => togglePlatform(selected.platform)}
                    aria-label={t('receiving.removeMethod', {
                      platform: t(platformLabelKey(selected.platform)),
                    })}
                    title={t('receiving.remove')}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="receiving-empty">
          <span className="receiving-empty-icon" aria-hidden>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="6" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
              <path d="M7 6V5a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v1M3 11h18" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </span>
          <div>
            <strong>{t('receiving.noSelected')}</strong>
            <p>{t('receiving.noSelectedLead')}</p>
          </div>
        </div>
      )}

      <button
        type="button"
        className="receiving-add-method"
        onClick={() => setCatalogOpen((open) => !open)}
        aria-expanded={catalogOpen}
      >
        <span aria-hidden>+</span>
        {t('receiving.addMethod')}
      </button>

      {catalogOpen ? (
        <div className="receiving-catalog">
          <div className="receiving-catalog-head">
            <div>
              <h3>{t('receiving.catalogTitle')}</h3>
              <p>{t('receiving.catalogLead')}</p>
            </div>
            <button
              type="button"
              onClick={() => setCatalogOpen(false)}
              aria-label={t('share.close')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <label className="receiving-catalog-search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
              <path d="m16 16 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('receiving.searchMethods')}
              autoFocus
            />
          </label>
          {renderCatalogGroup(t('receiving.walletsTitle'), mobilePlatforms)}
          {renderCatalogGroup(t('receiving.banksTitle'), bankPlatforms)}
          {!availablePlatforms.length ? (
            <p className="receiving-catalog-empty">{t('receiving.noMethods')}</p>
          ) : null}
        </div>
      ) : null}

      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
