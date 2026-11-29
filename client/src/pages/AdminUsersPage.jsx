import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatMoney } from '../utils/formatters';

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();

  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (roleFilter) params.set('role', roleFilter);
      if (search.trim()) params.set('q', search.trim());

      const [ovRes, usersRes] = await Promise.all([
        apiRequest('/api/admin/overview'),
        apiRequest(`/api/admin/users?${params.toString()}`),
      ]);
      setOverview(ovRes.data);
      setUsers(usersRes.data.users || []);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateUser = async (userId, patch) => {
    try {
      await apiRequest(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: patch,
      });
      addToast('User updated', 'success');
      await loadData();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="container">
      <div className="page-header">
        <h1 className="page-title">Admin · Users &amp; Platform</h1>
      </div>

      {overview && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Drivers</div>
            <div className="kpi-value tnum">{overview.usersByRole?.driver || 0}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Lot Managers</div>
            <div className="kpi-value tnum">{overview.usersByRole?.lot_manager || 0}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Lots / Bays</div>
            <div className="kpi-value tnum">
              {overview.totalLots} / {overview.totalSlots}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Platform Revenue</div>
            <div className="kpi-value mono">{formatMoney(overview.totalRevenue || 0)}</div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-header" style={{ flexWrap: 'wrap' }}>
          <h2 className="panel-title">User Accounts</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ width: 150 }}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All roles</option>
              <option value="driver">Driver</option>
              <option value="lot_manager">Lot Manager</option>
              <option value="admin">Admin</option>
            </select>
            <input
              className="input"
              style={{ width: 220 }}
              placeholder="Search name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading users...</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Default Plate</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u._id === currentUser?._id;
                  return (
                    <tr key={u._id}>
                      <td style={{ fontWeight: 500 }}>{u.name}</td>
                      <td className="mono" style={{ fontSize: 12.5 }}>
                        {u.email}
                      </td>
                      <td className="mono">{u.defaultVehicleNumber || '—'}</td>
                      <td>
                        <select
                          className="select"
                          style={{ width: 140, height: 30 }}
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) => updateUser(u._id, { role: e.target.value })}
                        >
                          <option value="driver">driver</option>
                          <option value="lot_manager">lot_manager</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            u.isActive ? 'status-available' : 'status-cancelled'
                          }`}
                        >
                          {u.isActive ? 'active' : 'suspended'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            u.isActive ? 'btn-danger' : 'btn-success'
                          }`}
                          disabled={isSelf}
                          onClick={() => updateUser(u._id, { isActive: !u.isActive })}
                        >
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
