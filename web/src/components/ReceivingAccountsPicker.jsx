import { useTranslation } from 'react-i18next';
import { RECEIVING_PLATFORMS, platformLabelKey } from '../utils/receivingPlatforms';

/** Amazon-style picker: select saved wallet accounts and/or enable platforms with new numbers. */
export default function ReceivingAccountsPicker({
  selection,
  onChange,
  savedAccounts = [],
  showSaveCheckbox = true,
  error = '',
}) {
  const { t } = useTranslation();
  const selectedMap = new Map(selection.map((s) => [s.platform, s]));
  const saveToAccount = selection.some((s) => s.saveToAccount);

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
                    <span className="receiving-picker-platform">
                      {t(platformLabelKey(account.platform))}
                    </span>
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
          <p className="receiving-picker-label">{t('receiving.enableTitle')}</p>
          <p className="meta receiving-picker-lead">{t('receiving.enableLead')}</p>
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

      <ul className="receiving-picker-platforms">
        {RECEIVING_PLATFORMS.map((p) => {
          const selected = selectedMap.get(p.id);
          const enabled = Boolean(selected);
          const saved = savedAccounts.find((a) => a.platform === p.id);
          return (
            <li key={p.id} className={`receiving-picker-row ${enabled ? 'is-on' : ''}`}>
              <button
                type="button"
                className={`receiving-picker-platform-btn ${enabled ? 'active' : ''}`}
                aria-pressed={enabled}
                onClick={() => togglePlatform(p.id)}
              >
                {t(p.labelKey)}
              </button>
              {enabled ? (
                <input
                  className="receiving-picker-account-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={t('receiving.accountNumber')}
                  value={selected.accountNumber}
                  placeholder={
                    saved?.accountLast4
                      ? t('receiving.accountPlaceholderSaved', {
                          last4: saved.accountLast4,
                        })
                      : t('receiving.accountPlaceholder')
                  }
                  onChange={(e) =>
                    upsert(p.id, {
                      accountNumber: e.target.value,
                      userReceivingAccountId: null,
                    })
                  }
                  required
                />
              ) : (
                <span className="receiving-picker-account-slot" aria-hidden />
              )}
            </li>
          );
        })}
      </ul>

      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
