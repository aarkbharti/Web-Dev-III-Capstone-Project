import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import {
  formatAmenity,
  formatDateTime,
  formatMoney,
  formatVehicleType,
} from '../utils/formatters';

const ALL_AMENITIES = [
  'covered',
  'ev_charging',
  'cctv',
  'security_24_7',
  'accessible',
  'valet',
];

const EMPTY_LOT = {
  name: '',
  code: '',
  address: '',
  city: '',
  description: '',
  hourlyRate: '4.00',
  currency: 'USD',
  is24Hours: true,
  openTime: '06:00',
  closeTime: '22:00',
  floorsText: 'G',
  amenities: ['cctv'],
};

export default function ManagerLotsPage() {
  const { socket } = useSocket();
  const { addToast } = useToast();

  const [lots, setLots] = useState([]);
  const [selectedLotId, setSelectedLotId] = useState(null);
  const [creatingLot, setCreatingLot] = useState(false);
  const [activeTab, setActiveTab] = useState('slots');

  const [slots, setSlots] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatus, setBookingStatus] = useState('ALL');

  const [newLot, setNewLot] = useState(EMPTY_LOT);
  const [editLot, setEditLot] = useState(null);

  const [slotMode, setSlotMode] = useState('single');
  const [singleSlot, setSingleSlot] = useState({
    slotNumber: '',
    floor: 'G',
    zone: 'A',
    vehicleType: 'car',
    hourlyRateOverride: '',
  });
  const [bulkSlot, setBulkSlot] = useState({
    prefix: 'A',
    startNumber: '1',
    count: '6',
    floor: 'G',
    zone: 'A',
    vehicleType: 'car',
    hourlyRateOverride: '',
  });

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadManagedLots = useCallback(async (keepId) => {
    try {
      const res = await apiRequest('/api/lots/managed');
      const list = res.data.lots || [];
      setLots(list);
      if (list.length > 0) {
        setSelectedLotId((prev) => {
          const target = keepId || prev;
          return list.some((l) => l._id === target) ? target : list[0]._id;
        });
      } else {
        setSelectedLotId(null);
      }
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadManagedLots();
  }, [loadManagedLots]);

  const selectedLot = lots.find((l) => l._id === selectedLotId) || null;

  useEffect(() => {
    if (selectedLot) {
      setEditLot({
        name: selectedLot.name,
        address: selectedLot.address,
        city: selectedLot.city,
        description: selectedLot.description || '',
        hourlyRate: String(selectedLot.hourlyRate),
        currency: selectedLot.currency || 'USD',
        is24Hours: Boolean(selectedLot.is24Hours),
        openTime: selectedLot.openTime || '00:00',
        closeTime: selectedLot.closeTime || '23:59',
        floorsText: (selectedLot.floors || ['G']).join(', '),
        amenities: selectedLot.amenities || [],
        isActive: Boolean(selectedLot.isActive),
      });
    }
  }, [selectedLot]);

  const loadLotDetails = useCallback(async () => {
    if (!selectedLotId) return;
    try {
      const params = new URLSearchParams();
      if (bookingStatus !== 'ALL') params.set('status', bookingStatus);
      if (bookingSearch.trim()) params.set('q', bookingSearch.trim());

      const [slotsRes, bookingsRes] = await Promise.all([
        apiRequest(`/api/lots/${selectedLotId}/slots`),
        apiRequest(`/api/reservations/lot/${selectedLotId}?${params.toString()}`),
      ]);
      setSlots(slotsRes.data.slots || []);
      setBookings(bookingsRes.data.reservations || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }, [selectedLotId, bookingStatus, bookingSearch, addToast]);

  useEffect(() => {
    if (selectedLotId && !creatingLot) {
      loadLotDetails();
    }
  }, [selectedLotId, creatingLot, loadLotDetails]);

  useEffect(() => {
    if (!socket || !selectedLotId) return undefined;
    socket.emit('lot:join', selectedLotId);
    const refresh = () => {
      loadLotDetails();
      loadManagedLots(selectedLotId);
    };
    socket.on('reservation:updated', refresh);
    socket.on('slot:updated', refresh);
    return () => {
      socket.emit('lot:leave', selectedLotId);
      socket.off('reservation:updated', refresh);
      socket.off('slot:updated', refresh);
    };
  }, [socket, selectedLotId, loadLotDetails, loadManagedLots]);

  const toggleAmenity = (setter, amenity) => {
    setter((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(amenity)
        ? prev.amenities.filter((a) => a !== amenity)
        : [...prev.amenities, amenity],
    }));
  };

  const handleCreateLot = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const floors = newLot.floorsText
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const res = await apiRequest('/api/lots', {
        method: 'POST',
        body: {
          name: newLot.name,
          code: newLot.code.toUpperCase(),
          address: newLot.address,
          city: newLot.city,
          description: newLot.description,
          hourlyRate: Number(newLot.hourlyRate),
          currency: newLot.currency,
          is24Hours: newLot.is24Hours,
          openTime: newLot.openTime,
          closeTime: newLot.closeTime,
          floors: floors.length ? floors : ['G'],
          amenities: newLot.amenities,
        },
      });
      addToast(`Created lot ${res.data.lot.name}`, 'success');
      setNewLot(EMPTY_LOT);
      setCreatingLot(false);
      await loadManagedLots(res.data.lot._id);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateLot = async (e) => {
    e.preventDefault();
    if (!selectedLotId || !editLot) return;
    setBusy(true);
    try {
      const floors = editLot.floorsText
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await apiRequest(`/api/lots/${selectedLotId}`, {
        method: 'PATCH',
        body: {
          name: editLot.name,
          address: editLot.address,
          city: editLot.city,
          description: editLot.description,
          hourlyRate: Number(editLot.hourlyRate),
          currency: editLot.currency,
          is24Hours: editLot.is24Hours,
          openTime: editLot.openTime,
          closeTime: editLot.closeTime,
          floors: floors.length ? floors : ['G'],
          amenities: editLot.amenities,
          isActive: editLot.isActive,
        },
      });
      addToast('Lot settings saved', 'success');
      await loadManagedLots(selectedLotId);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLot = async () => {
    if (!selectedLot) return;
    if (!window.confirm(`Delete ${selectedLot.name} and all its bays?`)) return;
    setBusy(true);
    try {
      await apiRequest(`/api/lots/${selectedLot._id}`, { method: 'DELETE' });
      addToast('Parking lot deleted', 'info');
      await loadManagedLots();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSingleSlot = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest(`/api/lots/${selectedLotId}/slots`, {
        method: 'POST',
        body: {
          ...singleSlot,
          hourlyRateOverride:
            singleSlot.hourlyRateOverride === ''
              ? null
              : Number(singleSlot.hourlyRateOverride),
        },
      });
      addToast(`Added bay ${singleSlot.slotNumber.toUpperCase()}`, 'success');
      setSingleSlot((p) => ({ ...p, slotNumber: '' }));
      await Promise.all([loadLotDetails(), loadManagedLots(selectedLotId)]);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkCreateSlots = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest(`/api/lots/${selectedLotId}/slots/bulk`, {
        method: 'POST',
        body: {
          ...bulkSlot,
          startNumber: Number(bulkSlot.startNumber),
          count: Number(bulkSlot.count),
          hourlyRateOverride:
            bulkSlot.hourlyRateOverride === ''
              ? null
              : Number(bulkSlot.hourlyRateOverride),
        },
      });
      addToast(`Generated ${res.data.count} bays`, 'success');
      await Promise.all([loadLotDetails(), loadManagedLots(selectedLotId)]);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleSlotMaintenance = async (slot) => {
    const nextStatus = slot.status === 'maintenance' ? 'available' : 'maintenance';
    try {
      await apiRequest(`/api/slots/${slot._id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      addToast(`Bay ${slot.slotNumber} set to ${nextStatus}`, 'info');
      await Promise.all([loadLotDetails(), loadManagedLots(selectedLotId)]);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleDeleteSlot = async (slot) => {
    try {
      await apiRequest(`/api/slots/${slot._id}`, { method: 'DELETE' });
      addToast(`Deleted bay ${slot.slotNumber}`, 'info');
      await Promise.all([loadLotDetails(), loadManagedLots(selectedLotId)]);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const runBookingAction = async (id, action) => {
    try {
      const res = await apiRequest(`/api/reservations/${id}/${action}`, {
        method: 'PATCH',
        body: action === 'cancel' ? { reason: 'Cancelled by lot manager' } : undefined,
      });
      if (action === 'check-out' && res.data.receipt) {
        addToast(
          `Exit recorded · Fee ${formatMoney(
            res.data.receipt.finalFee,
            res.data.receipt.currency
          )}`,
          'success'
        );
      } else {
        addToast(`Booking ${action.replace('-', ' ')} complete`, 'success');
      }
      await Promise.all([loadLotDetails(), loadManagedLots(selectedLotId)]);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="container">
        <div className="panel empty-state">Loading lots...</div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="page-header">
        <h1 className="page-title">Manage Lots</h1>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setCreatingLot((prev) => !prev)}
        >
          {creatingLot ? 'Back to workspace' : '+ New lot'}
        </button>
      </div>

      <div className="manager-layout">
        <aside className="panel" style={{ overflow: 'hidden' }}>
          <div className="panel-header">
            <h2 className="panel-title">Your Locations ({lots.length})</h2>
          </div>

          {lots.length === 0 ? (
            <div className="empty-state">No lots yet. Create one to start.</div>
          ) : (
            <div>
              {lots.map((l) => (
                <button
                  key={l._id}
                  type="button"
                  className={`lot-list-item ${
                    !creatingLot && selectedLotId === l._id ? 'active' : ''
                  }`}
                  onClick={() => {
                    setCreatingLot(false);
                    setSelectedLotId(l._id);
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{l.name}</span>
                    {!l.isActive && <span className="tag">Paused</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    <span className="mono">{l.code}</span> · {l.totalSlots} bays ·{' '}
                    {l.openReservations} active/reserved
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>

        <section className="panel panel-pad">
          {creatingLot || !selectedLot ? (
            <form className="form-stack" onSubmit={handleCreateLot}>
              <h2 className="panel-title">New Parking Lot</h2>

              <div className="form-grid">
                <label className="field">
                  <span className="field-label">Lot name</span>
                  <input
                    className="input"
                    required
                    value={newLot.name}
                    onChange={(e) => setNewLot((p) => ({ ...p, name: e.target.value }))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Code (e.g. LOT-DT-04)</span>
                  <input
                    className="input mono"
                    required
                    value={newLot.code}
                    onChange={(e) =>
                      setNewLot((p) => ({ ...p, code: e.target.value.toUpperCase() }))
                    }
                  />
                </label>

                <label className="field">
                  <span className="field-label">Street address</span>
                  <input
                    className="input"
                    required
                    value={newLot.address}
                    onChange={(e) =>
                      setNewLot((p) => ({ ...p, address: e.target.value }))
                    }
                  />
                </label>

                <label className="field">
                  <span className="field-label">City</span>
                  <input
                    className="input"
                    required
                    value={newLot.city}
                    onChange={(e) => setNewLot((p) => ({ ...p, city: e.target.value }))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Hourly rate</span>
                  <input
                    className="input mono"
                    type="number"
                    step="0.25"
                    min="0.5"
                    required
                    value={newLot.hourlyRate}
                    onChange={(e) =>
                      setNewLot((p) => ({ ...p, hourlyRate: e.target.value }))
                    }
                  />
                </label>

                <label className="field">
                  <span className="field-label">Floors (comma-separated)</span>
                  <input
                    className="input mono"
                    required
                    value={newLot.floorsText}
                    onChange={(e) =>
                      setNewLot((p) => ({ ...p, floorsText: e.target.value }))
                    }
                  />
                </label>
              </div>

              <label className="field">
                <span className="field-label">Gate / access note</span>
                <input
                  className="input"
                  value={newLot.description}
                  onChange={(e) =>
                    setNewLot((p) => ({ ...p, description: e.target.value }))
                  }
                />
              </label>

              <div className="field">
                <span className="field-label">Amenities</span>
                <div className="tag-row">
                  {ALL_AMENITIES.map((a) => (
                    <button
                      key={a}
                      type="button"
                      className={`tab-btn ${
                        newLot.amenities.includes(a) ? 'active' : ''
                      }`}
                      onClick={() => toggleAmenity(setNewLot, a)}
                    >
                      {formatAmenity(a)}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Creating...' : 'Create lot'}
                </button>
                {lots.length > 0 && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setCreatingLot(false)}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  paddingBottom: 14,
                  borderBottom: '1px solid var(--border)',
                  marginBottom: 16,
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>{selectedLot.name}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                    {selectedLot.address}, {selectedLot.city} ·{' '}
                    <span className="mono">
                      {formatMoney(selectedLot.hourlyRate, selectedLot.currency)}/hr
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div className="tabs-row">
                    {[
                      ['slots', `Bays (${slots.length})`],
                      ['bookings', 'Gate Operations'],
                      ['settings', 'Settings'],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`tab-btn ${activeTab === key ? 'active' : ''}`}
                        onClick={() => setActiveTab(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <Link to={`/lots/${selectedLot._id}`} className="btn btn-sm">
                    Public grid
                  </Link>
                </div>
              </div>

              {activeTab === 'slots' && (
                <div className="form-stack">
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 12,
                      }}
                    >
                      <span className="panel-title">Add Parking Bays</span>
                      <div className="tabs-row">
                        <button
                          type="button"
                          className={`tab-btn ${slotMode === 'single' ? 'active' : ''}`}
                          onClick={() => setSlotMode('single')}
                        >
                          Single bay
                        </button>
                        <button
                          type="button"
                          className={`tab-btn ${slotMode === 'bulk' ? 'active' : ''}`}
                          onClick={() => setSlotMode('bulk')}
                        >
                          Bulk generate
                        </button>
                      </div>
                    </div>

                    {slotMode === 'single' ? (
                      <form onSubmit={handleCreateSingleSlot} className="slot-form-grid">
                        <label className="field">
                          <span className="field-label">Bay ID</span>
                          <input
                            className="input mono"
                            placeholder="A-09"
                            required
                            value={singleSlot.slotNumber}
                            onChange={(e) =>
                              setSingleSlot((p) => ({
                                ...p,
                                slotNumber: e.target.value.toUpperCase(),
                              }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Floor</span>
                          <input
                            className="input mono"
                            required
                            value={singleSlot.floor}
                            onChange={(e) =>
                              setSingleSlot((p) => ({
                                ...p,
                                floor: e.target.value.toUpperCase(),
                              }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Zone</span>
                          <input
                            className="input mono"
                            required
                            value={singleSlot.zone}
                            onChange={(e) =>
                              setSingleSlot((p) => ({
                                ...p,
                                zone: e.target.value.toUpperCase(),
                              }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Type</span>
                          <select
                            className="select"
                            value={singleSlot.vehicleType}
                            onChange={(e) =>
                              setSingleSlot((p) => ({
                                ...p,
                                vehicleType: e.target.value,
                              }))
                            }
                          >
                            <option value="car">Car</option>
                            <option value="ev">EV</option>
                            <option value="bike">Bike</option>
                            <option value="accessible">Accessible</option>
                          </select>
                        </label>
                        <label className="field">
                          <span className="field-label">Rate override</span>
                          <input
                            className="input mono"
                            type="number"
                            step="0.25"
                            min="0.5"
                            placeholder="Lot rate"
                            value={singleSlot.hourlyRateOverride}
                            onChange={(e) =>
                              setSingleSlot((p) => ({
                                ...p,
                                hourlyRateOverride: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                          Add bay
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleBulkCreateSlots} className="slot-bulk-grid">
                        <label className="field">
                          <span className="field-label">Prefix</span>
                          <input
                            className="input mono"
                            required
                            value={bulkSlot.prefix}
                            onChange={(e) =>
                              setBulkSlot((p) => ({
                                ...p,
                                prefix: e.target.value.toUpperCase(),
                              }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Start #</span>
                          <input
                            className="input mono"
                            type="number"
                            min="1"
                            required
                            value={bulkSlot.startNumber}
                            onChange={(e) =>
                              setBulkSlot((p) => ({ ...p, startNumber: e.target.value }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Count</span>
                          <input
                            className="input mono"
                            type="number"
                            min="1"
                            max="50"
                            required
                            value={bulkSlot.count}
                            onChange={(e) =>
                              setBulkSlot((p) => ({ ...p, count: e.target.value }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Floor</span>
                          <input
                            className="input mono"
                            required
                            value={bulkSlot.floor}
                            onChange={(e) =>
                              setBulkSlot((p) => ({
                                ...p,
                                floor: e.target.value.toUpperCase(),
                              }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Zone</span>
                          <input
                            className="input mono"
                            required
                            value={bulkSlot.zone}
                            onChange={(e) =>
                              setBulkSlot((p) => ({
                                ...p,
                                zone: e.target.value.toUpperCase(),
                              }))
                            }
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Type</span>
                          <select
                            className="select"
                            value={bulkSlot.vehicleType}
                            onChange={(e) =>
                              setBulkSlot((p) => ({
                                ...p,
                                vehicleType: e.target.value,
                              }))
                            }
                          >
                            <option value="car">Car</option>
                            <option value="ev">EV</option>
                            <option value="bike">Bike</option>
                            <option value="accessible">Accessible</option>
                          </select>
                        </label>
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                          Generate
                        </button>
                      </form>
                    )}
                  </div>

                  <div className="table-wrap panel">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Bay</th>
                          <th>Floor / Zone</th>
                          <th>Type</th>
                          <th>Rate</th>
                          <th>Status</th>
                          <th style={{ textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {slots.map((slot) => (
                          <tr key={slot._id}>
                            <td className="mono" style={{ fontWeight: 600 }}>
                              {slot.slotNumber}
                            </td>
                            <td className="mono">
                              {slot.floor} / {slot.zone}
                            </td>
                            <td>{formatVehicleType(slot.vehicleType)}</td>
                            <td className="mono">
                              {formatMoney(
                                slot.hourlyRateOverride ?? selectedLot.hourlyRate,
                                selectedLot.currency
                              )}
                              /hr
                            </td>
                            <td>
                              <StatusBadge status={slot.status} context="lot" />
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div
                                style={{
                                  display: 'inline-flex',
                                  gap: 6,
                                  justifyContent: 'flex-end',
                                }}
                              >
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={slot.status === 'occupied'}
                                  onClick={() => toggleSlotMaintenance(slot)}
                                >
                                  {slot.status === 'maintenance'
                                    ? 'Mark available'
                                    : 'Maintenance'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={slot.status === 'occupied'}
                                  onClick={() => handleDeleteSlot(slot)}
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'bookings' && (
                <div className="form-stack">
                  <div
                    style={{
                      display: 'flex',
                      gap: 10,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div className="tabs-row">
                      {['ALL', 'reserved', 'active', 'completed', 'cancelled'].map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`tab-btn ${bookingStatus === s ? 'active' : ''}`}
                          onClick={() => setBookingStatus(s)}
                        >
                          {s === 'ALL' ? 'All' : s[0].toUpperCase() + s.slice(1)}
                        </button>
                      ))}
                    </div>
                    <input
                      className="input"
                      style={{ maxWidth: 240 }}
                      placeholder="Search code or plate..."
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                    />
                  </div>

                  <div className="table-wrap panel">
                    {bookings.length === 0 ? (
                      <div className="empty-state">No reservations match filter.</div>
                    ) : (
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Code</th>
                            <th>Driver &amp; Plate</th>
                            <th>Bay</th>
                            <th>Window</th>
                            <th>Status</th>
                            <th>Fee</th>
                            <th style={{ textAlign: 'right' }}>Gate Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bookings.map((b) => (
                            <tr key={b._id}>
                              <td className="mono" style={{ fontWeight: 600 }}>
                                {b.bookingCode}
                              </td>
                              <td>
                                <div>{b.driver?.name || 'Driver'}</div>
                                <div
                                  className="mono"
                                  style={{ fontSize: 12, color: 'var(--ink-secondary)' }}
                                >
                                  {b.vehicleNumber}
                                </div>
                              </td>
                              <td className="mono">{b.slot?.slotNumber || '—'}</td>
                              <td className="tnum" style={{ fontSize: 12 }}>
                                <div>{formatDateTime(b.startTime)}</div>
                                <div style={{ color: 'var(--ink-secondary)' }}>
                                  to {formatDateTime(b.endTime)}
                                </div>
                              </td>
                              <td>
                                <StatusBadge status={b.status} />
                              </td>
                              <td className="mono">
                                {b.status === 'completed'
                                  ? formatMoney(b.finalFee, selectedLot.currency)
                                  : `Est. ${formatMoney(
                                      b.estimatedFee,
                                      selectedLot.currency
                                    )}`}
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                <div
                                  style={{
                                    display: 'inline-flex',
                                    gap: 6,
                                    justifyContent: 'flex-end',
                                  }}
                                >
                                  {b.status === 'reserved' && (
                                    <>
                                      <button
                                        type="button"
                                        className="btn btn-success btn-sm"
                                        onClick={() => runBookingAction(b._id, 'check-in')}
                                      >
                                        Check in
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-danger btn-sm"
                                        onClick={() => runBookingAction(b._id, 'cancel')}
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  )}
                                  {b.status === 'active' && (
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => runBookingAction(b._id, 'check-out')}
                                    >
                                      Exit &amp; pay
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'settings' && editLot && (
                <form className="form-stack" onSubmit={handleUpdateLot}>
                  <div className="form-grid">
                    <label className="field">
                      <span className="field-label">Lot name</span>
                      <input
                        className="input"
                        required
                        value={editLot.name}
                        onChange={(e) =>
                          setEditLot((p) => ({ ...p, name: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Hourly rate</span>
                      <input
                        className="input mono"
                        type="number"
                        step="0.25"
                        min="0.5"
                        required
                        value={editLot.hourlyRate}
                        onChange={(e) =>
                          setEditLot((p) => ({ ...p, hourlyRate: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Address</span>
                      <input
                        className="input"
                        required
                        value={editLot.address}
                        onChange={(e) =>
                          setEditLot((p) => ({ ...p, address: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">City</span>
                      <input
                        className="input"
                        required
                        value={editLot.city}
                        onChange={(e) =>
                          setEditLot((p) => ({ ...p, city: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Floors</span>
                      <input
                        className="input mono"
                        required
                        value={editLot.floorsText}
                        onChange={(e) =>
                          setEditLot((p) => ({ ...p, floorsText: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Status</span>
                      <select
                        className="select"
                        value={editLot.isActive ? 'active' : 'paused'}
                        onChange={(e) =>
                          setEditLot((p) => ({
                            ...p,
                            isActive: e.target.value === 'active',
                          }))
                        }
                      >
                        <option value="active">Active (Open for booking)</option>
                        <option value="paused">Paused (Hidden from search)</option>
                      </select>
                    </label>
                  </div>

                  <label className="field">
                    <span className="field-label">Gate / access note</span>
                    <input
                      className="input"
                      value={editLot.description}
                      onChange={(e) =>
                        setEditLot((p) => ({ ...p, description: e.target.value }))
                      }
                    />
                  </label>

                  <div className="field">
                    <span className="field-label">Amenities</span>
                    <div className="tag-row">
                      {ALL_AMENITIES.map((a) => (
                        <button
                          key={a}
                          type="button"
                          className={`tab-btn ${
                            editLot.amenities.includes(a) ? 'active' : ''
                          }`}
                          onClick={() => toggleAmenity(setEditLot, a)}
                        >
                          {formatAmenity(a)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingTop: 8,
                    }}
                  >
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      Save changes
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busy}
                      onClick={handleDeleteLot}
                    >
                      Delete lot
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
