import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

function pathForLookup(hit) {
  switch (hit.type) {
    case 'fundraiser':
      return `/fundraisers/${hit.id}`;
    case 'donation':
    case 'comment':
    case 'update':
      return `/fundraisers/${hit.fundraiserId}`;
    case 'user':
      if (hit.userRole && !['member'].includes(hit.userRole)) return '/staff';
      return hit.userActive === false
        ? `/deactivated-users/${hit.urlKey}`
        : `/users/${hit.urlKey}`;
    case 'kyc':
    case 'conversation':
      return `/users/${hit.userUrlKey}`;
    case 'report':
      return hit.targetType === 'comment'
        ? `/moderation/comments/${hit.id}`
        : `/moderation/fundraisers/${hit.id}`;
    case 'message':
      return `/messages?open=${hit.id}`;
    default:
      return null;
  }
}

export default function RefLookup() {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const ref = value.trim();
    if (!ref) return;
    setBusy(true);
    setError('');
    try {
      const hit = await api(`/api/admin/lookup?ref=${encodeURIComponent(ref)}`);
      const path = pathForLookup(hit);
      if (!path) throw new Error(`No page for ${hit.ref}`);
      setValue('');
      navigate(path);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ref-lookup" onSubmit={submit} role="search">
      <input
        type="search"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError('');
        }}
        placeholder="Find by reference, e.g. FR-100001"
        aria-label="Find by reference"
        disabled={busy}
      />
      {error ? <span className="ref-lookup-error">{error}</span> : null}
    </form>
  );
}
