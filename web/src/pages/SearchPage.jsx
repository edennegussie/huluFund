import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl } from '../api/client';
import FundraiserCard from '../components/FundraiserCard';
import FetchSpinner from '../components/FetchSpinner';

const TABS = ['fundraisers', 'profiles', 'communities'];

function organizerName(fundraiser) {
  const first = fundraiser.organizer?.firstName || '';
  const last = fundraiser.organizer?.lastName || '';
  return `${first} ${last}`.trim() || 'huluFund';
}

function matchesQuery(text, q) {
  if (!q) return true;
  return String(text || '')
    .toLowerCase()
    .includes(q.toLowerCase());
}

export default function SearchPage() {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const inputRef = useRef(null);
  const [fundraiserResults, setFundraiserResults] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(searchParams.get('q') || '');

  const q = searchParams.get('q') || '';
  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'all';

  useEffect(() => {
    setDraft(q);
  }, [q]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    api('/api/fundraisers/categories')
      .then((d) => setCategories(d.categories || []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: '48', status: 'active' });
    if (q) params.set('q', q);
    api(`/api/fundraisers?${params}`)
      .then((d) => setFundraiserResults(d.fundraisers || []))
      .catch(() => setFundraiserResults([]))
      .finally(() => setLoading(false));
  }, [q]);

  const fundraisers = useMemo(
    () => fundraiserResults.slice(0, tab === 'fundraisers' ? 24 : 4),
    [fundraiserResults, tab],
  );

  const profiles = useMemo(() => {
    const counts = new Map();
    const byId = new Map();
    for (const c of fundraiserResults) {
      const id = c.organizer?.id || c.organizerId;
      if (!id) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
      if (byId.has(id)) continue;
      const name = organizerName(c);
      byId.set(id, {
        id,
        name,
        initial: (c.organizer?.firstName?.[0] || name[0] || 'H').toUpperCase(),
        avatarUrl: mediaUrl(c.organizer?.avatarUrl),
      });
    }
    return [...byId.values()]
      .map((p) => ({ ...p, fundraiserCount: counts.get(p.id) || 1 }))
      .filter((p) => !q || matchesQuery(p.name, q))
      .slice(0, tab === 'profiles' ? 24 : 4);
  }, [fundraiserResults, q, tab]);

  const communities = useMemo(() => {
    return categories
      .filter((c) => {
        const name = c.names?.[i18n.language] || c.names?.en || c.slug;
        return matchesQuery(name, q) || matchesQuery(c.description, q);
      })
      .slice(0, tab === 'communities' ? 24 : 4)
      .map((c) => {
        const name = c.names?.[i18n.language] || c.names?.en || c.slug;
        const count = fundraiserResults.filter((fr) => fr.category?.slug === c.slug).length;
        return { id: c.id, slug: c.slug, name, description: c.description, count };
      });
  }, [categories, fundraiserResults, q, i18n.language, tab]);

  function commitSearch(value) {
    const next = new URLSearchParams(searchParams);
    const trimmed = value.trim();
    if (trimmed) next.set('q', trimmed);
    else next.delete('q');
    setSearchParams(next, { replace: true });
  }

  function setTab(nextTab) {
    const next = new URLSearchParams(searchParams);
    // "fundraisers" acts as the overview tab (all sections), matching the reference
    if (nextTab === 'fundraisers') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  }

  function onSubmit(e) {
    e.preventDefault();
    commitSearch(draft);
  }

  const showOverview = tab === 'all' || tab === 'fundraisers';
  const show = (key) => showOverview || tab === key;
  const tabSelected = (key) => (key === 'fundraisers' ? showOverview : tab === key);

  return (
    <section className="section search-page">
      <div className="container search-page-inner">
        <form className="search-hero-form" onSubmit={onSubmit} role="search">
          <span className="search-hero-icon" aria-hidden>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
              <path
                d="M20 20l-3.5-3.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <input
            ref={inputRef}
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
          />
        </form>

        <div className="search-tabs" role="tablist" aria-label={t('search.filters')}>
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tabSelected(key)}
              className={`search-tab ${tabSelected(key) ? 'active' : ''}`}
              onClick={() => setTab(key)}
            >
              {t(`search.tabs.${key}`)}
            </button>
          ))}
        </div>

        {loading ? (
          <FetchSpinner label={t('search.loading')} />
        ) : (
          <div className="search-sections">
            {show('fundraisers') && (
              <section className="search-section">
                <h2>{t('search.tabs.fundraisers')}</h2>
                {fundraisers.length === 0 ? (
                  <p className="meta">{t('search.emptyFundraisers')}</p>
                ) : (
                  <div className="search-fundraiser-grid">
                    {fundraisers.map((c) => (
                      <FundraiserCard key={c.id} fundraiser={c} variant="search" />
                    ))}
                  </div>
                )}
                {showOverview && fundraisers.length > 0 && (
                  <div className="search-section-cta">
                    <Link
                      to={q ? `/donate?q=${encodeURIComponent(q)}` : '/donate'}
                      className="search-see-all"
                    >
                      {t('search.seeAllFundraisers')}
                    </Link>
                  </div>
                )}
              </section>
            )}

            {show('profiles') && (
              <section className="search-section">
                <h2>{t('search.tabs.profiles')}</h2>
                {profiles.length === 0 ? (
                  <p className="meta">{t('search.emptyProfiles')}</p>
                ) : (
                  <div className="search-profile-grid">
                    {profiles.map((p) => (
                      <article key={p.id} className="search-profile-card">
                        <div className="search-profile-avatar" aria-hidden>
                          {p.avatarUrl ? (
                            <img src={mediaUrl(p.avatarUrl)} alt="" />
                          ) : (
                            <span>{p.initial}</span>
                          )}
                        </div>
                        <h3>{p.name}</h3>
                        <p className="meta">
                          {t('search.fundraiserCount', { count: p.fundraiserCount })}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {show('communities') && (
              <section className="search-section">
                <h2>{t('search.tabs.communities')}</h2>
                {communities.length === 0 ? (
                  <p className="meta">{t('search.emptyCommunities')}</p>
                ) : (
                  <div className="search-community-grid">
                    {communities.map((c) => (
                      <Link
                        key={c.id}
                        to={`/donate?category=${c.slug}`}
                        className="search-community-card"
                      >
                        <h3>{c.name}</h3>
                        {c.description && <p className="meta">{c.description}</p>}
                        <p className="search-community-count">
                          {t('search.fundraiserCount', { count: c.count })}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
