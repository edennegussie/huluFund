import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

function HowSteps({ prefix }) {
  const { t } = useTranslation();
  return (
    <div className="how-grid how-page-grid">
      {[1, 2, 3].map((n) => (
        <div key={n} className="how-item">
          <span className="how-num">{n}</span>
          <h3>{t(`how.${prefix}${n}t`)}</h3>
          <p>{t(`how.${prefix}${n}d`)}</p>
        </div>
      ))}
    </div>
  );
}

export default function HowItWorksPage() {
  const { t } = useTranslation();

  return (
    <div className="site-page how-page">
      <section className="section">
        <div className="container">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('how.pageTitle')}</h1>
            <p className="section-lead">{t('how.pageLead')}</p>
            <aside className="site-page-callout site-page-callout--warn" role="note">
              <h2>{t('how.shareTipTitle')}</h2>
              <p>{t('how.shareTipBody')}</p>
            </aside>
          </header>

          <div className="site-page-sections how-page-sections">
            <section className="how-audience how-audience--raise" aria-labelledby="how-raise-title">
              <div className="site-page-panel-header">
                <p className="site-page-panel-label">{t('how.fundraisersLabel')}</p>
                <h2 id="how-raise-title">{t('how.fundraisersTitle')}</h2>
                <p>{t('how.fundraisersLead')}</p>
              </div>
              <HowSteps prefix="f" />
              <div className="site-page-cta">
                <Link to="/start" className="btn btn-primary">
                  {t('how.fundraisersCta')}
                </Link>
              </div>
            </section>

            <div className="how-audience-break" role="separator" aria-hidden />

            <section className="how-audience how-audience--give" aria-labelledby="how-give-title">
              <div className="site-page-panel-header">
                <p className="site-page-panel-label how-audience-label--give">{t('how.donorsLabel')}</p>
                <h2 id="how-give-title">{t('how.donorsTitle')}</h2>
                <p>{t('how.donorsLead')}</p>
              </div>
              <HowSteps prefix="d" />
              <div className="site-page-cta">
                <Link to="/donate" className="btn btn-secondary">
                  {t('how.donorsCta')}
                </Link>
              </div>
            </section>
          </div>
        </div>
      </section>
    </div>
  );
}
