import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function AboutPage() {
  const { t } = useTranslation();

  return (
    <div className="site-page">
      <section className="section">
        <div className="container">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('about.title')}</h1>
            <p className="section-lead">{t('about.lead')}</p>
          </header>

          <div className="site-page-prose">
            <p>{t('about.body')}</p>
            <p>{t('about.body2')}</p>
            <p>{t('about.body3')}</p>
          </div>
          <ul className="site-page-values">
            <li>{t('about.v1')}</li>
            <li>{t('about.v2')}</li>
            <li>{t('about.v3')}</li>
          </ul>
          <nav className="site-page-cta about-page-links" aria-label={t('about.title')}>
            <Link to="/start" className="text-link">
              {t('nav.start')}
            </Link>
            <Link to="/donate" className="text-link">
              {t('nav.donate')}
            </Link>
            <Link to="/how-it-works" className="text-link">
              {t('nav.howItWorks')}
            </Link>
          </nav>
        </div>
      </section>
    </div>
  );
}
