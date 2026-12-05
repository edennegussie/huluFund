import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import FundraiserCard from '../components/FundraiserCard';
import CategoryIcon from '../components/CategoryIcons';
import FetchSpinner from '../components/FetchSpinner';

export default function DonateBrowsePage() {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [view, setView] = useState({ category: '', fundraisers: [] });
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const requestIdRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const activeCategory = searchParams.get('category') || '';

  useEffect(() => {
    api('/api/fundraisers/categories')
      .then((d) => setCategories(d.categories || []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    if (hasLoadedRef.current) setRefreshing(true);
    else setInitialLoading(true);

    const params = new URLSearchParams({ limit: '100', status: 'active' });
    if (activeCategory) params.set('category', activeCategory);

    api(`/api/fundraisers?${params}`)
      .then((d) => {
        if (requestId !== requestIdRef.current) return;
        hasLoadedRef.current = true;
        setView({
          category: activeCategory,
          fundraisers: d.fundraisers || [],
        });
      })
      .catch(() => {
        if (requestId !== requestIdRef.current) return;
        hasLoadedRef.current = true;
        setView({ category: activeCategory, fundraisers: [] });
      })
      .finally(() => {
        if (requestId !== requestIdRef.current) return;
        setInitialLoading(false);
        setRefreshing(false);
      });
  }, [activeCategory]);

  const sections = useMemo(() => {
    const { category: viewCategory, fundraisers: list } = view;

    if (viewCategory) {
      const cat = categories.find((c) => c.slug === viewCategory);
      return [
        {
          category: cat || {
            slug: viewCategory,
            names: { en: viewCategory },
          },
          fundraisers: list,
        },
      ];
    }

    const grouped = categories
      .map((cat) => ({
        category: cat,
        fundraisers: list.filter((c) => c.category?.slug === cat.slug),
        filterable: true,
      }))
      .filter((s) => s.fundraisers.length > 0);

    const shownIds = new Set(grouped.flatMap((s) => s.fundraisers.map((c) => c.id)));
    const leftover = list.filter((c) => !shownIds.has(c.id));
    if (leftover.length) {
      const otherIdx = grouped.findIndex((s) => s.category.slug === 'other');
      if (otherIdx >= 0) {
        grouped[otherIdx] = {
          ...grouped[otherIdx],
          fundraisers: [...grouped[otherIdx].fundraisers, ...leftover],
        };
      } else {
        grouped.push({
          category: {
            slug: 'uncategorized',
            names: {
              en: t('donateBrowse.uncategorized'),
              am: t('donateBrowse.uncategorized'),
              om: t('donateBrowse.uncategorized'),
            },
          },
          fundraisers: leftover,
          filterable: false,
        });
      }
    }

    return grouped;
  }, [view, categories, t]);

  function selectCategory(slug) {
    const next = new URLSearchParams(searchParams);
    if (!slug || slug === activeCategory) next.delete('category');
    else next.set('category', slug);
    setSearchParams(next, { replace: true });
  }

  function categoryLabel(cat) {
    return cat.names?.[i18n.language] || cat.names?.en || cat.slug;
  }

  return (
    <div className="site-page donate-browse">
      <section className="section">
        <div className="container">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('donateBrowse.title')}</h1>
            <p className="section-lead">{t('donateBrowse.lead')}</p>
          </header>

          <div className="donate-category-grid" role="listbox" aria-label={t('donateBrowse.categories')}>
            <button
              type="button"
              role="option"
              aria-selected={!activeCategory}
              className={`donate-category-badge ${!activeCategory ? 'active' : ''}`}
              onClick={() => selectCategory('')}
            >
              <span className="donate-category-icon-wrap">
                <CategoryIcon slug="other" />
              </span>
              <span className="donate-category-label">{t('discover.all')}</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="option"
                aria-selected={activeCategory === cat.slug}
                className={`donate-category-badge ${activeCategory === cat.slug ? 'active' : ''}`}
                onClick={() => selectCategory(cat.slug)}
              >
                <span className="donate-category-icon-wrap">
                  <CategoryIcon slug={cat.slug} />
                </span>
                <span className="donate-category-label">{categoryLabel(cat)}</span>
              </button>
            ))}
          </div>

          {initialLoading ? (
            <FetchSpinner label={t('donateBrowse.loading')} />
          ) : sections.length === 0 ? (
            <p className="meta">{t('discover.empty')}</p>
          ) : (
            <div
              className={`donate-category-sections${refreshing ? ' is-refreshing' : ''}`}
              aria-busy={refreshing}
            >
              {sections.map(({ category, fundraisers: items, filterable = true }) => (
                <section key={category.slug || category.id} className="donate-category-section">
                  <h2>
                    {t('donateBrowse.categoryHeading', { category: categoryLabel(category) })}
                  </h2>
                  <div className="fundraiser-grid">
                    {items.map((c) => (
                      <FundraiserCard key={c.id} fundraiser={c} variant="donate" />
                    ))}
                  </div>
                  {!view.category && filterable ? (
                    <div className="donate-see-more">
                      <button
                        type="button"
                        className="donate-see-more-link"
                        onClick={() => selectCategory(category.slug)}
                      >
                        {t('donateBrowse.seeMore')} ›
                      </button>
                    </div>
                  ) : null}
                  {view.category ? (
                    <div className="donate-see-more">
                      <button
                        type="button"
                        className="donate-see-more-link"
                        onClick={() => selectCategory('')}
                      >
                        {t('donateBrowse.seeAll')} ›
                      </button>
                    </div>
                  ) : null}
                </section>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
