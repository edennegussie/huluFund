import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import RefTag from '../components/RefTag';

function displayName(user) {
  if (!user) return '';
  return [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
}

function emptyForm(user) {
  return {
    name: displayName(user),
    phone: user?.phone || '',
    message: '',
  };
}

export default function ContactPage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const [form, setForm] = useState({ name: '', phone: '', message: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [sentRef, setSentRef] = useState('');
  const [linked, setLinked] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (loading) return;
    setForm((prev) => ({
      name: prev.name.trim() ? prev.name : displayName(user),
      phone: prev.phone.trim() ? prev.phone : user?.phone || '',
      message: prev.message,
    }));
  }, [user, loading]);

  function set(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess(false);
    setLinked(false);

    const name = form.name.trim();
    const phone = form.phone.trim();
    const message = form.message.trim();

    if (name.length < 2) {
      setError(t('contact.errName'));
      return;
    }
    if (phone.length < 7) {
      setError(t('contact.errPhone'));
      return;
    }
    if (message.length < 10) {
      setError(t('contact.errMessage'));
      return;
    }

    setSending(true);
    try {
      const res = await api('/api/contact', {
        method: 'POST',
        auth: Boolean(user),
        body: { name, phone, message },
      });
      setSuccess(true);
      setSentRef(res.ref || '');
      setLinked(Boolean(res.linkedToAccount));
      setForm(emptyForm(user));
    } catch (err) {
      setError(err.data?.error || err.message || t('contact.sendFailed'));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="site-page">
      <section className="section legal-page">
        <div className="container">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('contact.title')}</h1>
            <p className="section-lead">{t('contact.lead')}</p>
            {!loading ? (
              <p className="contact-account-note">
                {user ? t('contact.signedInHint') : t('contact.guestHint')}
                {!user ? (
                  <>
                    {' '}
                    <Link to="/signin?next=/contact">{t('nav.signIn')}</Link>
                  </>
                ) : null}
              </p>
            ) : null}
          </header>

          <form className="contact-form" onSubmit={onSubmit}>
            <label className="create-field">
              <span>{t('contact.name')}</span>
              <input
                value={form.name}
                onChange={set('name')}
                autoComplete="name"
                required
                maxLength={120}
              />
            </label>

            <label className="create-field">
              <span>{t('contact.phone')}</span>
              <input
                type="tel"
                value={form.phone}
                onChange={set('phone')}
                autoComplete="tel"
                required
                maxLength={40}
                placeholder={t('contact.phonePlaceholder')}
              />
            </label>

            <label className="create-field create-field-stack">
              <span>{t('contact.message')}</span>
              <textarea
                value={form.message}
                onChange={set('message')}
                required
                rows={8}
                minLength={10}
                maxLength={5000}
                placeholder={t('contact.messagePlaceholder')}
              />
            </label>

            {error && <p className="error">{error}</p>}
            {success && (
              <p className="contact-success">
                {linked ? t('contact.successLinked') : t('contact.success')}{' '}
                <RefTag value={sentRef} label={t('ref.message')} />
                {linked ? (
                  <>
                    {' '}
                    <Link to="/messages">{t('contact.viewMessages')}</Link>
                  </>
                ) : null}
              </p>
            )}

            <div className="legal-page-actions">
              <button type="submit" className="btn btn-primary" disabled={sending}>
                {sending ? t('contact.sending') : t('contact.send')}
              </button>
              <Link to="/terms" className="btn btn-ghost">
                {t('footer.terms')}
              </Link>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
