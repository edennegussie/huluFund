import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { mediaUrl } from '../api/client';
import { money } from '../utils/money';

export default function FundraiserCard({ fundraiser, variant = 'default' }) {
  const { t } = useTranslation();
  const img =
    mediaUrl(fundraiser.coverImageUrl) ||
    'https://images.pexels.com/photos/39539369/pexels-photo-39539369.jpeg?auto=compress&cs=tinysrgb&w=800';
  const countryLabels = { ET: 'Ethiopia', US: 'United States' };
  const country =
    countryLabels[fundraiser.locationCountry] || fundraiser.locationCountry || '';
  const location = [fundraiser.locationCommunity, fundraiser.locationCity, country]
    .filter(Boolean)
    .join(', ');

  return (
    <Link to={`/fundraisers/${fundraiser.slug}`} className="fundraiser-tile">
      <div className="fundraiser-tile-media">
        <img src={img} alt="" />
        {location && variant !== 'search' && (
          <span className="fundraiser-location-badge">{location}</span>
        )}
      </div>
      <div className="fundraiser-tile-body">
        <h3>{fundraiser.title}</h3>
        {variant === 'search' && (
          <p className="fundraiser-byline meta">
            {t('search.by', {
              name:
                `${fundraiser.organizer?.firstName || ''} ${fundraiser.organizer?.lastName || ''}`.trim() ||
                'huluFund',
            })}
          </p>
        )}
        <div className="progress" aria-hidden>
          <span style={{ width: `${fundraiser.progressPercent || 0}%` }} />
        </div>
        {variant === 'donate' || variant === 'search' ? (
          <p className="meta">
            <strong>{money(fundraiser.amountRaised, fundraiser.currency)}</strong> {t('discover.raised')}
          </p>
        ) : (
          <p className="meta">
            <strong>{money(fundraiser.amountRaised, fundraiser.currency)}</strong>{' '}
            {t('discover.raised')} {t('discover.of')}{' '}
            {money(fundraiser.goalAmount, fundraiser.currency)} · {fundraiser.donorCount}{' '}
            {t('discover.donors')}
          </p>
        )}
      </div>
    </Link>
  );
}
