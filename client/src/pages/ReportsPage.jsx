import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import {
  formatDurationMinutes,
  formatMoney,
  formatVehicleType,
} from '../utils/formatters';

function defaultRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

export default function ReportsPage() {
  const initial = defaultRange();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [lotId, setLotId] = useState('');

  const [managedLots, setManagedLots] = useState([]);
  const [occupancy, setOccupancy] = useState(null);
  const [revenue, setRevenue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (from) params.set('from', new Date(`${from}T00:00:00`).toISOString());
      if (to) params.set('to', new Date(`${to}T23:59:59`).toISOString());
      if (lotId) params.set('lotId', lotId);

      const [lotsRes, occRes, revRes] = await Promise.all([
        apiRequest('/api/lots/managed'),
        apiRequest(`/api/reports/occupancy?${params.toString()}`),
        apiRequest(`/api/reports/revenue?${params.toString()}`),
      ]);

      setManagedLots(lotsRes.data.lots || []);
      setOccupancy(occRes.data);
      setRevenue(revRes.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [from, to, lotId]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const occSummary = occupancy?.summary;
  const revSummary = revenue?.summary;
  const maxDayRev = Math.max(
    1,
    ...(revenue?.byDay || []).map((d) => Number(d.revenue || 0))
  );

  return (
    <div className="container">
      <div className="page-header">
        <h1 className="page-title">Occupancy &amp; Revenue Reports</h1>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="select"
            style={{ width: 200 }}
            value={lotId}
            onChange={(e) => setLotId(e.target.value)}
          >
            <option value="">All managed lots</option>
            {managedLots.map((l) => (
              <option key={l._id} value={l._id}>
                {l.name}
              </option>
            ))}
          </select>

          <input
            className="input"
            style={{ width: 145 }}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <input
            className="input"
            style={{ width: 145 }}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={loadReports}>
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="panel empty-state">Running aggregation pipelines...</div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Total Revenue</div>
              <div className="kpi-value mono">
                {formatMoney(revSummary?.totalRevenue || 0)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Completed Exits</div>
              <div className="kpi-value tnum">{revSummary?.completedBookings || 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Live Occupancy</div>
              <div className="kpi-value tnum">
                {occSummary?.occupancyRatePercent ?? 0}%
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Avg Stay Duration</div>
              <div className="kpi-value tnum">
                {formatDurationMinutes(revSummary?.avgDurationMinutes || 0)}
              </div>
            </div>
          </div>

          <div className="reports-split">
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Daily Revenue</h2>
                <span className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  {revenue?.byDay?.length || 0} active days
                </span>
              </div>
              {revenue?.byDay?.length ? (
                <div className="bar-chart">
                  {revenue.byDay.map((day) => {
                    const heightPct = Math.max(
                      6,
                      Math.round((day.revenue / maxDayRev) * 130)
                    );
                    return (
                      <div key={day.date} className="bar-col" title={`${day.date}: ${formatMoney(day.revenue)} (${day.bookings} exits)`}>
                        <span className="bar-val">${day.revenue.toFixed(0)}</span>
                        <div className="bar-rect" style={{ height: `${heightPct}px` }} />
                        <span className="bar-label">{day.date.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-state">No completed bookings in this date range.</div>
              )}
            </section>

            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Revenue by Vehicle Type</h2>
              </div>
              {revenue?.byVehicleType?.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Exits</th>
                        <th style={{ textAlign: 'right' }}>Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {revenue.byVehicleType.map((row) => (
                        <tr key={row.vehicleType}>
                          <td>{formatVehicleType(row.vehicleType)}</td>
                          <td className="tnum">{row.bookings}</td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                            {formatMoney(row.revenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state">No vehicle breakdown yet.</div>
              )}
            </section>
          </div>

          <section className="panel" style={{ marginBottom: 16 }}>
            <div className="panel-header">
              <h2 className="panel-title">Live Occupancy by Lot</h2>
            </div>
            {occupancy?.lots?.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Lot</th>
                      <th>Total Bays</th>
                      <th>Available</th>
                      <th>Reserved</th>
                      <th>Occupied</th>
                      <th>Maintenance</th>
                      <th style={{ width: 200 }}>Utilization</th>
                    </tr>
                  </thead>
                  <tbody>
                    {occupancy.lots.map((item) => (
                      <tr key={item.lotId}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                            {item.code} · {item.city}
                          </div>
                        </td>
                        <td className="tnum">{item.totalSlots}</td>
                        <td className="tnum" style={{ color: 'var(--green)', fontWeight: 600 }}>
                          {item.availableNow}
                        </td>
                        <td className="tnum" style={{ color: 'var(--amber)' }}>
                          {item.reservedNow}
                        </td>
                        <td className="tnum" style={{ color: 'var(--red)' }}>
                          {item.occupiedNow}
                        </td>
                        <td className="tnum">{item.maintenanceSlots}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="progress-track" style={{ marginTop: 0 }}>
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${item.occupancyRatePercent}%`,
                                  background:
                                    item.occupancyRatePercent >= 85
                                      ? 'var(--red-border)'
                                      : 'var(--accent)',
                                }}
                              />
                            </div>
                            <span className="mono" style={{ minWidth: 42, textAlign: 'right' }}>
                              {item.occupancyRatePercent}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No lots found.</div>
            )}
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Revenue by Lot</h2>
            </div>
            {revenue?.byLot?.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Lot</th>
                      <th>Completed Bookings</th>
                      <th>Billed Hours</th>
                      <th style={{ textAlign: 'right' }}>Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revenue.byLot.map((row) => (
                      <tr key={row.lotId}>
                        <td>
                          <span style={{ fontWeight: 600 }}>{row.name}</span>{' '}
                          <span className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                            ({row.code})
                          </span>
                        </td>
                        <td className="tnum">{row.bookings}</td>
                        <td className="mono">{row.billedHours}h</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                          {formatMoney(row.revenue, row.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No lot revenue recorded in this period.</div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
