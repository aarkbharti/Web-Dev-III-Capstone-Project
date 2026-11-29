import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import SlotGrid from '../components/SlotGrid';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import {
  formatAmenity,
  formatDurationMinutes,
  formatMoney,
  formatVehicleType,
  toLocalDateTimeInput,
} from '../utils/formatters';

function getInitialWindow(searchParams) {
  const qsStart = searchParams.get('startTime');
  const qsEnd = searchParams.get('endTime');
  const start = qsStart ? new Date(qsStart) : new Date(Date.now() + 5 * 60 * 1000);
  const end = qsEnd
    ? new Date(qsEnd)
    : new Date(start.getTime() + 2 * 60 * 60 * 1000);

  return {
    startTime: toLocalDateTimeInput(
      Number.isNaN(start.getTime()) ? new Date(Date.now() + 5 * 60 * 1000) : start
    ),
    endTime: toLocalDateTimeInput(
      Number.isNaN(end.getTime()) ? new Date(Date.now() + 125 * 60 * 1000) : end
    ),
  };
}

export default function LotDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated } = useAuth();
  const { socket } = useSocket();
  const { addToast } = useToast();

  const initialWindow = getInitialWindow(searchParams);
  const [startTime, setStartTime] = useState(initialWindow.startTime);
  const [endTime, setEndTime] = useState(initialWindow.endTime);
  const [vehicleNumber, setVehicleNumber] = useState(user?.defaultVehicleNumber || '');

  const [lot, setLot] = useState(null);
  const [slots, setSlots] = useState([]);
  const [summary, setSummary] = useState(null);
  const [activeFloor, setActiveFloor] = useState('ALL');
  const [vehicleFilter, setVehicleFilter] = useState('ALL');
  const [selectedSlotId, setSelectedSlotId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [bookingError, setBookingError] = useState('');

  useEffect(() => {
    if (user?.defaultVehicleNumber && !vehicleNumber) {
      setVehicleNumber(user.defaultVehicleNumber);
    }
  }, [user?.defaultVehicleNumber, vehicleNumber]);

  const loadLot = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams({
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
      });
      const res = await apiRequest(`/api/lots/${id}?${params.toString()}`, {
        auth: false,
      });
      setLot(res.data.lot);
      setSlots(res.data.slots);
      setSummary(res.data.summary);

      setSelectedSlotId((prev) => {
        if (!prev) return null;
        const stillAvailable = res.data.slots.find(
          (s) => s._id === prev && s.liveStatus === 'available'
        );
        return stillAvailable ? prev : null;
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, startTime, endTime]);

  const loadLotRef = useRef(loadLot);
  useEffect(() => {
    loadLotRef.current = loadLot;
  }, [loadLot]);

  useEffect(() => {
    loadLot();
  }, [loadLot]);

  useEffect(() => {
    if (!socket || !id) return undefined;
    socket.emit('lot:join', id);

    const handleLiveUpdate = () => {
      loadLotRef.current();
    };

    socket.on('reservation:updated', handleLiveUpdate);
    socket.on('slot:updated', handleLiveUpdate);
    socket.on('lot:availability_changed', handleLiveUpdate);

    return () => {
      socket.emit('lot:leave', id);
      socket.off('reservation:updated', handleLiveUpdate);
      socket.off('slot:updated', handleLiveUpdate);
      socket.off('lot:availability_changed', handleLiveUpdate);
    };
  }, [socket, id]);

  const selectedSlot = useMemo(
    () => slots.find((s) => s._id === selectedSlotId) || null,
    [slots, selectedSlotId]
  );

  const floors = useMemo(() => {
    const set = new Set(slots.map((s) => s.floor));
    return ['ALL', ...Array.from(set)];
  }, [slots]);

  const estimate = useMemo(() => {
    if (!selectedSlot || !startTime || !endTime) return null;
    const s = new Date(startTime).getTime();
    const e = new Date(endTime).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return null;
    const mins = Math.max(1, Math.ceil((e - s) / 60000));
    const billedHours = Math.max(1, Math.ceil(mins / 15) / 4);
    const amount = Math.round(billedHours * selectedSlot.effectiveRate * 100) / 100;
    return { mins, billedHours, amount };
  }, [selectedSlot, startTime, endTime]);

  const handleReserve = async (e) => {
    e.preventDefault();
    setBookingError('');

    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
      return;
    }

    if (!selectedSlot) {
      setBookingError('Select an available parking bay first.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/api/reservations', {
        method: 'POST',
        body: {
          lotId: lot._id,
          slotId: selectedSlot._id,
          vehicleNumber,
          vehicleType: selectedSlot.vehicleType,
          startTime: new Date(startTime).toISOString(),
          endTime: new Date(endTime).toISOString(),
        },
      });
      addToast(
        `Reserved ${selectedSlot.slotNumber} (${res.data.reservation.bookingCode})`,
        'success'
      );
      navigate('/bookings');
    } catch (err) {
      setBookingError(err.message);
      loadLot();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="container">
        <div className="panel empty-state">Loading lot layout...</div>
      </div>
    );
  }

  if (error || !lot) {
    return (
      <div className="container">
        <div className="panel panel-pad">
          <div className="error-banner">{error || 'Parking lot not found.'}</div>
          <Link to="/" className="btn" style={{ marginTop: 12 }}>
            Back to lots
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <div style={{ marginBottom: 12 }}>
        <Link to="/" style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
          ← All lots
        </Link>
      </div>

      <div className="page-header">
        <div>
          <h1 className="page-title">{lot.name}</h1>
          <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 2 }}>
            {lot.address}, {lot.city} · <span className="mono">{lot.code}</span>
            {lot.description ? ` · ${lot.description}` : ''}
          </div>
        </div>

        <div className="tag-row">
          <span className="rate-tag">{formatMoney(lot.hourlyRate, lot.currency)}/hr</span>
          {(lot.amenities || []).map((a) => (
            <span key={a} className="tag">
              {formatAmenity(a)}
            </span>
          ))}
        </div>
      </div>

      <div className="lot-detail-layout">
        <div className="panel">
          <div className="legend-bar">
            <div className="legend-items">
              <span className="legend-item">
                <span className="legend-swatch swatch-available" />
                Available ({summary?.available ?? 0})
              </span>
              <span className="legend-item">
                <span className="legend-swatch swatch-reserved" />
                Reserved ({summary?.reserved ?? 0})
              </span>
              <span className="legend-item">
                <span className="legend-swatch swatch-occupied" />
                Occupied ({summary?.occupied ?? 0})
              </span>
              <span className="legend-item">
                <span className="legend-swatch swatch-maintenance" />
                Maintenance ({summary?.maintenance ?? 0})
              </span>
            </div>

            <div className="tabs-row">
              {floors.map((floor) => (
                <button
                  key={floor}
                  type="button"
                  className={`tab-btn ${activeFloor === floor ? 'active' : ''}`}
                  onClick={() => setActiveFloor(floor)}
                >
                  {floor === 'ALL' ? 'All floors' : `Floor ${floor}`}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              padding: '10px 16px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div className="tabs-row">
              {['ALL', 'car', 'ev', 'bike', 'accessible'].map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`tab-btn ${vehicleFilter === type ? 'active' : ''}`}
                  onClick={() => setVehicleFilter(type)}
                >
                  {type === 'ALL' ? 'All types' : formatVehicleType(type)}
                </button>
              ))}
            </div>

            <span className="tnum" style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              {summary?.total ?? 0} total bays
            </span>
          </div>

          <SlotGrid
            slots={slots}
            currency={lot.currency}
            selectedSlotId={selectedSlotId}
            onSelectSlot={(slot) => {
              setSelectedSlotId(slot._id);
              setBookingError('');
            }}
            activeFloor={activeFloor}
            vehicleFilter={vehicleFilter}
          />
        </div>

        <aside className="panel panel-pad sticky-panel">
          <h2 className="panel-title" style={{ marginBottom: 14 }}>
            Reserve Bay
          </h2>

          <form className="form-stack" onSubmit={handleReserve}>
            <label className="field">
              <span className="field-label">Arrive</span>
              <input
                className="input"
                type="datetime-local"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Leave</span>
              <input
                className="input"
                type="datetime-local"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">License plate</span>
              <input
                className="input mono"
                type="text"
                placeholder="CA 7TRK 492"
                required
                minLength={3}
                maxLength={18}
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
              />
            </label>

            <div className="summary-box">
              <div className="summary-line">
                <span style={{ color: 'var(--ink-secondary)' }}>Selected bay</span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  {selectedSlot
                    ? `${selectedSlot.slotNumber} (${formatVehicleType(
                        selectedSlot.vehicleType
                      )})`
                    : 'Click a green bay'}
                </span>
              </div>

              {selectedSlot && (
                <>
                  <div className="summary-line">
                    <span style={{ color: 'var(--ink-secondary)' }}>Rate</span>
                    <span className="mono">
                      {formatMoney(selectedSlot.effectiveRate, lot.currency)}/hr
                    </span>
                  </div>
                  <div className="summary-line">
                    <span style={{ color: 'var(--ink-secondary)' }}>Duration</span>
                    <span className="tnum">
                      {estimate ? formatDurationMinutes(estimate.mins) : 'Invalid range'}
                    </span>
                  </div>
                  <div className="summary-line summary-total">
                    <span>Estimated fee</span>
                    <span className="mono">
                      {estimate
                        ? formatMoney(estimate.amount, lot.currency)
                        : '—'}
                    </span>
                  </div>
                </>
              )}
            </div>

            {bookingError && <div className="error-banner">{bookingError}</div>}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !selectedSlot || !estimate}
            >
              {!isAuthenticated
                ? 'Sign in to reserve'
                : submitting
                ? 'Reserving...'
                : 'Confirm reservation'}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
