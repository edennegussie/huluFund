import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandName from '../components/BrandName';

const SECTIONS = [
  'intro',
  'definitions',
  'services',
  'accounts',
  'payments',
  'responsibilities',
  'transfers',
  'prohibited',
  'fees',
  'ip',
  'privacy',
  'disclaimers',
  'suspension',
  'changes',
  'contact',
];

function Paragraphs({ text }) {
  return String(text)
    .split('\n\n')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((para, idx) => (
      <p key={idx}>{para}</p>
    ));
}

export default function TermsPage() {
  const { t } = useTranslation();

  return (
    <div className="site-page">
      <section className="section legal-page">
        <div className="container">
          <header className="legal-header">
            <p className="legal-doc-label">{t('terms.docLabel')}</p>
            <h1 className="site-page-title">{t('terms.title')}</h1>
            <p className="legal-effective">{t('terms.effective')}</p>
            <p className="legal-intro">{t('terms.lead')}</p>
            <p className="legal-intro">{t('terms.acceptance')}</p>
          </header>

          <nav className="legal-toc" aria-label={t('terms.tocLabel')}>
            <p className="legal-toc-title">{t('terms.tocLabel')}</p>
            <ol>
              {SECTIONS.map((key, i) => (
                <li key={key}>
                  <a href={`#terms-${key}`}>
                    {i + 1}. {t(`terms.${key}Title`)}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="legal-prose">
            {SECTIONS.map((key, i) => (
              <article key={key} id={`terms-${key}`} className="legal-section">
                <h2>
                  <span className="legal-section-num">{i + 1}.</span> {t(`terms.${key}Title`)}
                </h2>
                <Paragraphs text={t(`terms.${key}Body`)} />
              </article>
            ))}
          </div>

          <div className="legal-page-actions">
            <Link to="/contact" className="btn btn-primary">
              {t('footer.contact')}
            </Link>
            <Link to="/" className="btn btn-ghost">
              <BrandName />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
