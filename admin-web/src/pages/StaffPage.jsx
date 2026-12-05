import { useCallback, useEffect, useState } from 'react';
import { api, formatDate } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

const EMPTY_FORM = {
  email: '',
  password: '',
  firstName: '',
  lastName: '',
  phone: '',
  role: 'manager',
};

export default function StaffPage() {
  const { user: me } = useAuth();
  const [staff, setStaff] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api('/api/admin/staff');
      setStaff(res.staff);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createStaff(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/admin/staff', { method: 'POST', body: form });
      setForm(EMPTY_FORM);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function patchStaff(id, body) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/staff/${id}`, { method: 'PATCH', body });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Staff</h1>
          <p className="muted page-sub">
            Super admin only — create managers, change roles, and deactivate staff accounts.
          </p>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="split-layout">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td>
                    {s.firstName} {s.lastName}
                  </td>
                  <td>{s.email}</td>
                  <td>
                    <StatusBadge status={s.role} />
                  </td>
                  <td>
                    <StatusBadge
                      status={s.isActive ? 'approved' : 'rejected'}
                      label={s.isActive ? 'active' : 'deactivated'}
                    />
                  </td>
                  <td>{formatDate(s.createdAt)}</td>
                  <td>
                    <div className="action-row">
                      {s.id !== me?.id ? (
                        <>
                          <button
                            type="button"
                            className="btn ghost sm"
                            disabled={busy}
                            onClick={() =>
                              patchStaff(s.id, {
                                role: s.role === 'manager' ? 'super_admin' : 'manager',
                              })
                            }
                          >
                            {s.role === 'manager' ? 'Promote' : 'Make manager'}
                          </button>
                          <button
                            type="button"
                            className={`btn sm ${s.isActive ? 'danger' : 'ghost'}`}
                            disabled={busy}
                            onClick={() => patchStaff(s.id, { isActive: !s.isActive })}
                          >
                            {s.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </>
                      ) : (
                        <span className="muted">You</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <aside className="detail-panel">
          <h2>Invite staff</h2>
          <form className="stack-form" onSubmit={createStaff}>
            <label>
              First name
              <input
                required
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
            </label>
            <label>
              Last name
              <input
                required
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label>
              Temporary password
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </label>
            <label>
              Phone
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </label>
            <label>
              Role
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="manager">Manager</option>
                <option value="super_admin">Super admin</option>
              </select>
            </label>
            <button type="submit" className="btn primary" disabled={busy}>
              Create staff account
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
