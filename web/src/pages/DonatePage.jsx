import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import FetchSpinner from '../components/FetchSpinner';
import { DEFAULT_CURRENCY, DONATE_PRESETS, money } from '../utils/money';
import { RECEIVING_PLATFORMS } from '../utils/receivingPlatforms';

const ALL_METHODS = [
  { id: 'card', labelKey: 'donate.methodCard', kind: 'card' },
  ...RECEIVING_PLATFORMS,
];

export default function DonatePage() {
  const { slug } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const [fundraiser, setFundraiser] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [amount, setAmount] = useState(DONATE_PRESETS.ETB[1]);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [donorDisplayName, setDonorDisplayName] = useState('');
  const [message, setMessage] = useState('');
  const [method, setMethod] = useState('card');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [expiry, setExpiry] = useState('12/28');
  const [cvc, setCvc] = useState('123');
  const [phone, setPhone] = useState('+2519');
  const [accountNumber, setAccountNumber] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  const availableMethods = useMemo(() => {
    const platforms = new Set(fundraiser?.receivingPlatforms || []);
    return ALL_METHODS.filter((m) => m.id === 'card' || platforms.has(m.id));
  }, [fundraiser]);

  const selected = availableMethods.find((m) => m.id === method) || availableMethods[0];
  const currency = fundraiser?.currency || DEFAULT_CURRENCY;
  const presets = DONATE_PRESETS[currency] || DONATE_PRESETS.ETB;

  useEffect(() => {
    let cancelled = false;
    setFundraiser(null);
    setLoadError('');
    api(`/api/fundraisers/${slug}`)
      .then((d) => {
        if (cancelled) return;
        setFundraiser(d.fundraiser);
        const code = d.fundraiser?.currency || DEFAULT_CURRENCY;
        setAmount(DONATE_PRESETS[code]?.[1] || DONATE_PRESETS.ETB[1]);
        const platforms = d.fundraiser?.receivingPlatforms || [];
        const first =
          platforms.includes('telebirr')
            ? 'telebirr'
            : platforms[0] || 'card';
        setMethod(first);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message);
      });
    if (user) setDonorDisplayName(`${user.firstName} ${user.lastName}`);
    return () => {
      cancelled = true;
    };
  }, [slug, user]);

  useEffect(() => {
    if (!availableMethods.length) return;
    if (!availableMethods.some((m) => m.id === method)) {
      setMethod(availableMethods[0].id);
    }
  }, [availableMethods, method]);

  function buildPaymentMethod() {
    if (!selected) return { type: 'card' };
    if (selected.kind === 'card') {
      return {
        type: 'card',
        number: cardNumber.replace(/\s/g, ''),
        expiry,
        cvc,
        brand: 'visa',
      };
    }
    if (selected.kind === 'bank') {
      return {
        type: method,
        accountNumber: accountNumber.replace(/\s/g, ''),
        phone: phone.replace(/\s/g, ''),
      };
    }
    return {
      type: method,
      phone: phone.replace(/\s/g, ''),
    };
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/api/donations', {
        method: 'POST',
        auth: Boolean(user),
        body: {
          fundraiserId: fundraiser.id,
          amount: Number(amount),
          tipAmount: 0,
          isAnonymous,
          donorDisplayName: isAnonymous ? undefined : donorDisplayName,
          donorEmail: user?.email,
          message,
          paymentMethod: buildPaymentMethod(),
        },
      });
      setSuccess(true);
    } catch (err) {
      setError(err.data?.detail || err.data?.failure_message || err.message || 'Donation failed');
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <section className="section">
        <div className="container error">{loadError}</div>
      </section>
    );
  }

  if (fundraiser && fundraiser.status !== 'active') {
    return (
      <section className="section">
        <div className="container">
          <Link to={`/fundraisers/${fundraiser.slug}`} className="donate-back">
            ← {t('donate.backToFundraiser')}
          </Link>
          <p className="meta">{t('donate.notAccepting')}</p>
        </div>
      </section>
    );
  }

  if (!fundraiser) {
    return (
      <div className="site-page">
        <section className="section">
          <div className="container">
            <FetchSpinner label={t('manage.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  const fundraiserPath = `/fundraisers/${fundraiser.slug}`;

  if (success) {
    return (
      <section className="section">
        <div className="container" style={{ maxWidth: 520 }}>
          <Link to={fundraiserPath} className="donate-back">
            ← {t('donate.backToFundraiser')}
          </Link>
          <div className="panel">
            <p className="success success-donate">{t('donate.success')}</p>
            <p className="meta">
              {t('donate.paidWith')}: {selected ? t(selected.labelKey) : ''}
            </p>
            <Link to={fundraiserPath} className="btn btn-primary">
              {t('donate.backToFundraiser')}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 560 }}>
        <Link to={fundraiserPath} className="donate-back">
          ← {t('donate.backToFundraiser')}
        </Link>
        <div className="panel">
          <h2>
            {t('donate.title')} {fundraiser.title}
          </h2>
          <form className="form-grid" onSubmit={onSubmit} style={{ marginTop: '1rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {presets.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`btn ${Number(amount) === p ? 'btn-secondary' : 'btn-ghost'}`}
                  onClick={() => setAmount(p)}
                >
                  {money(p, currency)}
                </button>
              ))}
            </div>
            <label>
              {t('donate.amount')} ({currency})
              <input
                type="number"
                min="1"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
              />
              {t('donate.anonymous')}
            </label>
            {!isAnonymous && (
              <label>
                {t('donate.name')}
                <input
                  value={donorDisplayName}
                  onChange={(e) => setDonorDisplayName(e.target.value)}
                  required
                />
              </label>
            )}
            <label>
              {t('donate.message')}
              <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
            </label>

            <fieldset className="pay-methods">
              <legend>{t('donate.payWith')}</legend>
              <p className="meta donate-destination-note">{t('donate.destinationNote')}</p>
              <div className="pay-method-grid">
                {availableMethods.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`pay-method-chip ${method === m.id ? 'active' : ''}`}
                    onClick={() => setMethod(m.id)}
                  >
                    {t(m.labelKey)}
                  </button>
                ))}
              </div>
            </fieldset>

            {selected?.kind === 'card' && (
              <>
                <label>
                  {t('donate.card')}
                  <input
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    required
                  />
                </label>
                <div className="form-row">
                  <label>
                    {t('donate.expiry')}
                    <input value={expiry} onChange={(e) => setExpiry(e.target.value)} required />
                  </label>
                  <label>
                    {t('donate.cvc')}
                    <input value={cvc} onChange={(e) => setCvc(e.target.value)} required />
                  </label>
                </div>
              </>
            )}

            {selected?.kind === 'mobile' && (
              <label>
                {t('donate.phone')}
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+2519…"
                  required
                />
              </label>
            )}

            {selected?.kind === 'bank' && (
              <>
                <label>
                  {t('donate.yourAccountNumber')}
                  <input
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="1000…"
                    required
                  />
                </label>
                <label>
                  {t('donate.phone')}
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+2519…"
                  />
                </label>
              </>
            )}

            {error && <p className="error">{error}</p>}
            <button className="btn btn-secondary" type="submit" disabled={busy || !selected}>
              {busy ? '…' : `${t('donate.submit')} · ${selected ? t(selected.labelKey) : ''}`}
            </button>
            <p className="meta">{t('donate.mockNote')}</p>
          </form>
        </div>
      </div>
    </section>
  );
}
