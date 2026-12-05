import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import BrandName from '../components/BrandName';
import BrandMark from '../components/BrandMark';
import DiscoverSequence from '../components/DiscoverSequence';
import SuccessStoriesSequence from '../components/SuccessStoriesSequence';
import CategoryIcon from '../components/CategoryIcons';
import FetchSpinner from '../components/FetchSpinner';

export default function HomePage() {
  const { t, i18n } = useTranslation();
  const [categories, setCategories] = useState([]);
  const [featuredFundraisers, setFeaturedFundraisers] = useState([]);
  const [fundraisersLoading, setFundraisersLoading] = useState(true);

  useEffect(() => {
    api('/api/fundraisers/categories')
      .then((d) => setCategories(d.categories || []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    setFundraisersLoading(true);
    api('/api/fundraisers?limit=12&status=active')
      .then((d) => setFeaturedFundraisers(d.fundraisers || []))
      .catch(() => setFeaturedFundraisers([]))
      .finally(() => setFundraisersLoading(false));
  }, []);

  const heroImages = [
    {
      src: 'https://images.pexels.com/photos/41153424/pexels-photo-41153424.jpeg?auto=compress&cs=tinysrgb&w=320&h=320',
      alt: t('hero.img1Alt'),
    },
    {
      src: 'https://images.pexels.com/photos/36829317/pexels-photo-36829317.jpeg?auto=compress&cs=tinysrgb&w=320&h=320',
      alt: t('hero.img2Alt'),
    },
    {
      src: 'https://images.pexels.com/photos/8248293/pexels-photo-8248293.jpeg?auto=compress&cs=tinysrgb&w=320&h=320',
      alt: t('hero.img3Alt'),
    },
    {
      src: 'https://images.pexels.com/photos/35305047/pexels-photo-35305047.jpeg?auto=compress&cs=tinysrgb&w=320&h=320',
      alt: t('hero.img4Alt'),
    },
    {
      src: 'https://images.pexels.com/photos/39539369/pexels-photo-39539369.jpeg?auto=compress&cs=tinysrgb&w=320&h=320',
      alt: t('hero.img5Alt'),
    },
  ];

  return (
    <div className="landing-page">
      <section className="hero">
        <div className="container hero-stack">
          <div className="hero-content">
            <p className="hero-rank animate-in">{t('hero.rankBadge')}</p>
            <p className="hero-brand-line animate-in">
              <BrandMark className="hero-brand-mark" size={72} />
              <BrandName />
            </p>
            <h1 className="hero-headline animate-in">{t('hero.headline')}</h1>
            <p className="hero-sub animate-in">{t('hero.sub')}</p>
            <div className="hero-actions animate-in-delay">
              <Link to="/start" className="btn btn-primary hero-cta">
                {t('nav.start')}
              </Link>
            </div>
          </div>

          <div className="hero-gallery" aria-label={t('hero.imageAlt')}>
            {heroImages.map((img, index) => (
              <figure
                key={img.src}
                className={`hero-shot hero-shot-${index + 1}`}
                style={{ '--shot-delay': `${0.12 + index * 0.08}s` }}
              >
                <img
                  src={img.src}
                  alt={img.alt}
                  width="152"
                  height="152"
                  loading={index === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  fetchPriority={index === 0 ? 'high' : 'low'}
                />
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-perspectives">
        <div className="container">
          <div className="perspectives-grid">
            <article className="perspective-panel landing-surface">
              <p className="landing-eyebrow landing-eyebrow--flush">{t('perspectives.raiserLabel')}</p>
              <h2 className="landing-section-title perspective-heading">{t('perspectives.raiserTitle')}</h2>
              <ol className="simple-steps">
                {[1, 2, 3].map((n) => (
                  <li key={`raiser-${n}`} className="simple-step">
                    <span className="simple-step-num" aria-hidden>
                      {n}
                    </span>
                    <div className="simple-step-body">
                      <h3>{t(`how.f${n}t`)}</h3>
                      <p>{t(`how.f${n}d`)}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link to="/start" className="btn btn-primary">
                {t('perspectives.raiserCta')}
              </Link>
            </article>
            <div className="perspectives-divider" aria-hidden />
            <article className="perspective-panel landing-surface">
              <p className="landing-eyebrow landing-eyebrow--flush">{t('perspectives.donorLabel')}</p>
              <h2 className="landing-section-title perspective-heading">{t('perspectives.donorTitle')}</h2>
              <ol className="simple-steps">
                {[1, 2, 3].map((n) => (
                  <li key={`donor-${n}`} className="simple-step">
                    <span className="simple-step-num" aria-hidden>
                      {n}
                    </span>
                    <div className="simple-step-body">
                      <h3>{t(`how.d${n}t`)}</h3>
                      <p>{t(`how.d${n}d`)}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link to="/donate" className="btn btn-secondary">
                {t('perspectives.donorCta')}
              </Link>
            </article>
          </div>
        </div>
      </section>

      <section className="landing-section landing-causes">
        <div className="container">
          <header className="landing-section-header">
            <div className="landing-section-copy">
              <h2 className="landing-section-title">{t('causes.title')}</h2>
              <p className="landing-section-lead">{t('causes.pick')}</p>
            </div>
          </header>
          <div className="causes-grid" role="list">
            {categories.map((c, index) => (
              <Link
                key={c.id}
                to={`/start?category=${encodeURIComponent(c.slug)}`}
                className="cause-link landing-card"
                role="listitem"
                style={{ '--cause-delay': `${0.03 + index * 0.025}s` }}
              >
                <span className="cause-icon" aria-hidden>
                  <CategoryIcon slug={c.slug} />
                </span>
                <span className="cause-name">{c.names?.[i18n.language] || c.names?.en}</span>
                <span className="cause-arrow" aria-hidden>
                  →
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-discover">
        <div className="container">
          {fundraisersLoading ? (
            <>
              <header className="landing-section-header">
                <div className="landing-section-copy">
                  <h2 className="landing-section-title">{t('how.title')}</h2>
                </div>
              </header>
              <FetchSpinner label={t('search.loading')} className="fetch-spinner--inline" />
            </>
          ) : featuredFundraisers.length === 0 ? (
            <>
              <header className="landing-section-header">
                <div className="landing-section-copy">
                  <h2 className="landing-section-title">{t('how.title')}</h2>
                  <p className="landing-section-lead">{t('how.empty')}</p>
                </div>
              </header>
            </>
          ) : (
            <DiscoverSequence
              fundraisers={featuredFundraisers}
              title={t('how.title')}
              lead={t('how.lead')}
            />
          )}
          <div className="landing-section-foot">
            <Link to="/donate" className="text-link">
              {t('how.seeAll')} →
            </Link>
          </div>
        </div>
      </section>

      <section className="landing-section landing-success">
        <div className="container">
          <SuccessStoriesSequence
            title={t('successStories.title')}
            lead={t('successStories.lead')}
            stories={[1, 2, 3, 4, 5, 6].map((n) => ({
              id: n,
              img: t(`successStories.s${n}img`),
              quote: t(`successStories.s${n}quote`),
              name: t(`successStories.s${n}name`),
              result: t(`successStories.s${n}result`),
            }))}
          />
        </div>
      </section>

      <section className="landing-section landing-trust">
        <div className="container">
          <div className="trust-panel">
            <h2 className="landing-section-title landing-section-title--on-dark">{t('trust.title')}</h2>
            <p className="landing-section-lead landing-section-lead--on-dark">{t('trust.body')}</p>
            <ul className="trust-points">
              <li>{t('trust.p1')}</li>
              <li>{t('trust.p2')}</li>
              <li>{t('trust.p3')}</li>
            </ul>
            <Link to="/start" className="btn btn-primary">
              {t('nav.start')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
