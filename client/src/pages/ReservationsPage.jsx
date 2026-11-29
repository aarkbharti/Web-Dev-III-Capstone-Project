import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import {
  formatDateTime,
  formatDurationMinutes,
  formatMoney,
} from '../utils/formatters';

export default function ReservationsPage() {
  const { socket } = useSocket();
  const { addToast } = useToast();

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState('');

  const loadReservations = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams({ limit: '50' });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      const res = await apiRequest(`/api/reservations/my?${params.toString()}`);
      setReservations(res.data.reservations || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = () => loadReservations();
    socket.on('reservation:updated', onUpdate);
    return () => socket.off('reservation:updated', onUpdate);
  }, [socket, loadReservations]);

  const runAction = async (id, action) => {
    setBusyId(id);
    try {
      const res = await apiRequest(`/api/reservations/${id}/${action}`, {
        method: 'PATCH',
        body: action === 'cancel' ? { reason: 'Cancelled by driver' } : undefined,
      });

      if (action === 'check-out' && res.data.receipt) {
        setReceipt(res.data.receipt);
        addToast(
          `Checked out · Paid ${formatMoney(
            res.data.receipt.finalFee,
            res.data.receipt.currency
          )}`,
          'success'
        );
      } else if (action === 'check-in') {
        addToast('Checked in — bay is now occupied', 'success');
      } else {
        addToast('Reservation cancelled', 'info');
      }
      await loadReservations();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="container">
      <div className="page-header">
        <h1 className="page-title">My Bookings</h1>
        <Link to="/" className="btn btn-primary btn-sm">
          Find parking
        </Link>
      </div>

      {receipt && (
        <div className="success-banner" style={{ marginBottom: 16 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong>Exit Receipt · {receipt.bookingCode}</strong>
              <div className="tnum" style={{ marginTop: 3 }}>
                Duration: {formatDurationMinutes(receipt.durationMinutes)} · Billed:{' '}
                {receipt.billedHours}h × {formatMoney(receipt.hourlyRate, receipt.currency)}{' '}
                = <strong>{formatMoney(receipt.finalFee, receipt.currency)}</strong>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setReceipt(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="tabs-row" style={{ marginBottom: 14 }}>
        {['ALL', 'reserved', 'active', 'completed', 'cancelled'].map((status) => (
          <button
            key={status}
            type="button"
            className={`tab-btn ${statusFilter === status ? 'active' : ''}`}
            onClick={() => setStatusFilter(status)}
          >
            {status === 'ALL' ? 'All' : status[0].toUpperCase() + status.slice(1)}
          </button>
        ))}
      </div>

      {error && (
        <div className="error-banner" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="panel">
        {loading ? (
          <div className="empty-state">Loading bookings...</div>
        ) : reservations.length === 0 ? (
          <div className="empty-state">No bookings found.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Lot &amp; Bay</th>
                  <th>Plate</th>
                  <th>Window</th>
                  <th>Status</th>
                  <th>Fee</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((r) => {
                  const currency = r.lot?.currency || 'USD';
                  const isBusy = busyId === r._id;

                  return (
                    <tr key={r._id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {r.bookingCode}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{r.lot?.name || '—'}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          Bay <span className="mono">{r.slot?.slotNumber || '—'}</span> · Floor{' '}
                          {r.slot?.floor || '—'}
                        </div>
                      </td>
                      <td className="mono">{r.vehicleNumber}</td>
                      <td className="tnum" style={{ fontSize: 12.5 }}>
                        <div>{formatDateTime(r.startTime)}</div>
                        <div style={{ color: 'var(--ink-secondary)' }}>
                          to {formatDateTime(r.endTime)}
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="mono">
                        {r.status === 'completed' ? (
                          <div>
                            <strong>{formatMoney(r.finalFee, currency)}</strong>
                            <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                              {formatDurationMinutes(r.durationMinutes)}
                            </div>
                          </div>
                        ) : (
                          <span>Est. {formatMoney(r.estimatedFee, currency)}</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            gap: 6,
                            justifyContent: 'flex-end',
                          }}
                        >
                          {r.status === 'reserved' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                disabled={isBusy}
                                onClick={() => runAction(r._id, 'check-in')}
                              >
                                Check in
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={isBusy}
                                onClick={() => runAction(r._id, 'cancel')}
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {r.status === 'active' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={isBusy}
                              onClick={() => runAction(r._id, 'check-out')}
                            >
                              Exit &amp; pay
                            </button>
                          )}
                          {r.lot?._id && (
                            <Link to={`/lots/${r.lot._id}`} className="btn btn-sm">
                              Lot
                            </Link>
                          )}
                        </div>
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
