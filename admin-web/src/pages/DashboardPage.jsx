import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/admin/dashboard')
      .then((data) => setStats(data.stats))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Overview</h1>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="stat-grid">
        <StatCard
          label="Active fundraisers"
          value={stats?.fundraisers?.active}
          hint={`${stats?.fundraisers?.verification_queue ?? stats?.fundraisers?.under_review ?? 0} awaiting verification`}
          to="/fundraisers"
        />
        <StatCard
          label="Users"
          value={stats?.users?.total}
          hint={`${stats?.users?.new_7d ?? 0} joined this week`}
          to="/users"
        />
        <StatCard
          label="Fundraiser verification"
          value={stats?.fundraisers?.verification_queue ?? stats?.fundraisers?.under_review}
          hint="With docs, not yet verified"
          to="/verifications/fundraisers"
        />
        <StatCard
          label="Identity verification"
          value={stats?.kycPending}
          hint="Pending identity reviews"
          to="/verifications/identity"
        />
        <StatCard
          label="Reported fundraisers"
          value={stats?.reports?.fundraiser_pending}
          hint={`${stats?.reports?.fundraiser_under_review ?? 0} under review`}
          to="/moderation/fundraisers"
        />
        <StatCard
          label="Reported comments"
          value={stats?.reports?.comment_pending}
          hint={`${stats?.reports?.comment_under_review ?? 0} under review · ${stats?.reports?.new_7d ?? '—'} reports this week`}
          to="/moderation/comments"
        />
        <StatCard
          label="Messages"
          value={stats?.contactUnread}
          hint="Unread contact messages"
          to="/messages"
        />
      </div>
    </div>
  );
}

function StatCard({ label, value, hint, to }) {
  return (
    <Link to={to} className="stat-card">
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value ?? '—'}</strong>
      <span className="stat-hint">{hint}</span>
    </Link>
  );
}
