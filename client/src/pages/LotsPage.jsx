import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useSocket } from '../context/SocketContext';
import {
  formatAmenity,
  formatMoney,
  toLocalDateTimeInput,
} from '../utils/formatters';

function defaultWindow() {
  const start = new Date(Date.now() + 5 * 60 * 1000);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return {
    startTime: toLocalDateTimeInput(start),
    endTime: toLocalDateTimeInput(end),
  };
}

export default function LotsPage() {
  const { socket } = useSocket();
  const initialWindow = defaultWindow();

  const [filters, setFilters] = useState({
    q: '',
    city: '',
    vehicleType: '',
    startTime: initialWindow.startTime,
    endTime: initialWindow.endTime,
  });
  const appliedFiltersRef = useRef(filters);
  const [lots, setLots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchLots = useCallback(async (activeFilters) => {
    appliedFiltersRef.current = activeFilters;
    try {
      setError('');
      const params = new URLSearchParams();
      if (activeFilters.q.trim()) params.set('q', activeFilters.q.trim());
      if (activeFilters.city) params.set('city', activeFilters.city);
      if (activeFilters.vehicleType) params.set('vehicleType', activeFilters.vehicleType);
      if (activeFilters.startTime) {
        params.set('startTime', new Date(activeFilters.startTime).toISOString());
      }
      if (activeFilters.endTime) {
        params.set('endTime', new Date(activeFilters.endTime).toISOString());
      }

      const res = await apiRequest(`/api/lots?${params.toString()}`, { auth: false });
      setLots(res.data.lots || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLots(appliedFiltersRef.current);
  }, [fetchLots]);

  useEffect(() => {
    if (!socket) return undefined;
    socket.emit('lots:subscribe');
    const onAvailabilityChange = () => {
      fetchLots(appliedFiltersRef.current);
    };
    socket.on('lot:availability_changed', onAvailabilityChange);
    return () => {
      socket.emit('lots:unsubscribe');
      socket.off('lot:availability_changed', onAvailabilityChange);
    };
  }, [socket, fetchLots]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLoading(true);
    fetchLots(filters);
  };

  const handleReset = () => {
    const win = defaultWindow();
    const next = {
      q: '',
      city: '',
      vehicleType: '',
      startTime: win.startTime,
      endTime: win.endTime,
    };
    setFilters(next);
    setLoading(true);
    fetchLots(next);
  };

  return (
    <div className="container">
      <div className="page-header">
        <h1 className="page-title">Parking Lots</h1>
        <span className="tnum" style={{ color: 'var(--ink-secondary)', fontSize: 13 }}>
          {lots.length} {lots.length === 1 ? 'location' : 'locations'}
        </span>
      </div>

      <form className="filter-bar" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field-label">Search</span>
          <input
            className="input"
            type="text"
            placeholder="Lot name, street, code..."
            value={filters.q}
            onChange={(e) => setFilters((p) => ({ ...p, q: e.target.value }))}
          />
        </label>

        <label className="field">
          <span className="field-label">City</span>
          <input
            className="input"
            type="text"
            placeholder="All cities"
            value={filters.city}
            onChange={(e) => setFilters((p) => ({ ...p, city: e.target.value }))}
          />
        </label>

        <label className="field">
          <span className="field-label">Vehicle</span>
          <select
            className="select"
            value={filters.vehicleType}
            onChange={(e) => setFilters((p) => ({ ...p, vehicleType: e.target.value }))}
          >
            <option value="">All bays</option>
            <option value="car">Car</option>
            <option value="ev">EV</option>
            <option value="bike">Bike</option>
            <option value="accessible">Accessible</option>
          </select>
        </label>

        <label className="field">
          <span className="field-label">Arrive</span>
          <input
            className="input"
            type="datetime-local"
            value={filters.startTime}
            onChange={(e) => setFilters((p) => ({ ...p, startTime: e.target.value }))}
          />
        </label>

        <label className="field">
          <span className="field-label">Leave</span>
          <input
            className="input"
            type="datetime-local"
            value={filters.endTime}
            onChange={(e) => setFilters((p) => ({ ...p, endTime: e.target.value }))}
          />
        </label>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="submit" className="btn btn-primary">
            Check
          </button>
          <button type="button" className="btn" onClick={handleReset}>
            Reset
          </button>
        </div>
      </form>

      {error && (
        <div className="error-banner" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="panel empty-state">Loading parking lots...</div>
      ) : lots.length === 0 ? (
        <div className="panel empty-state">No parking lots match your filters.</div>
      ) : (
        <div className="lots-grid">
          {lots.map((lot) => {
            const total = lot.totalSlots || 0;
            const open = lot.availableSlots || 0;
            const pct = total > 0 ? Math.round((open / total) * 100) : 0;
            const barClass =
              open === 0 ? 'full' : pct <= 25 ? 'low' : '';

            const detailQuery = new URLSearchParams({
              startTime: new Date(filters.startTime).toISOString(),
              endTime: new Date(filters.endTime).toISOString(),
            }).toString();

            return (
              <article key={lot._id} className="lot-card">
                <div>
                  <div className="lot-card-top">
                    <div>
                      <h2 className="lot-name">{lot.name}</h2>
                      <p className="lot-address">
                        {lot.address}, {lot.city}
                      </p>
                    </div>
                    <span className="rate-tag">
                      {formatMoney(lot.hourlyRate, lot.currency)}/hr
                    </span>
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <div className="availability-row">
                      <span
                        className="tnum"
                        style={{
                          fontWeight: 600,
                          color: open > 0 ? 'var(--green)' : 'var(--red)',
                        }}
                      >
                        {open} / {total} open
                      </span>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {lot.code} · {lot.is24Hours ? '24/7' : `${lot.openTime}–${lot.closeTime}`}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${barClass}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {lot.amenities?.length > 0 && (
                    <div className="tag-row">
                      {lot.amenities.map((a) => (
                        <span key={a} className="tag">
                          {formatAmenity(a)}
                        </span>
                      ))}
                    </div>
                  )}

                  <Link
                    to={`/lots/${lot._id}?${detailQuery}`}
                    className="btn btn-primary"
                    style={{ width: '100%' }}
                  >
                    View bays &amp; reserve
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
