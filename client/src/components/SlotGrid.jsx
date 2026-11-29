import { formatDateTime, formatMoney, formatVehicleType } from '../utils/formatters';

export default function SlotGrid({
  slots,
  currency = 'USD',
  selectedSlotId,
  onSelectSlot,
  activeFloor = 'ALL',
  vehicleFilter = 'ALL',
}) {
  const filtered = slots.filter((slot) => {
    if (activeFloor !== 'ALL' && slot.floor !== activeFloor) return false;
    if (vehicleFilter !== 'ALL' && slot.vehicleType !== vehicleFilter) return false;
    return true;
  });

  if (filtered.length === 0) {
    return (
      <div className="empty-state">
        No slots match the selected floor or vehicle filter.
      </div>
    );
  }

  // Group slots by Floor -> Zone cleanly
  const grouped = filtered.reduce((acc, slot) => {
    const key = `Floor ${slot.floor} · Zone ${slot.zone}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(slot);
    return acc;
  }, {});

  return (
    <div className="lot-canvas">
      {Object.entries(grouped).map(([groupLabel, groupSlots]) => {
        const openCount = groupSlots.filter((s) => s.liveStatus === 'available').length;
        return (
          <section key={groupLabel} className="zone-block">
            <div className="zone-title">
              <span>{groupLabel}</span>
              <span className="tnum">
                {openCount} / {groupSlots.length} open
              </span>
            </div>

            <div className="slots-grid">
              {groupSlots.map((slot) => {
                const isAvailable = slot.liveStatus === 'available';
                const isSelected = selectedSlotId === slot._id;
                const titleInfo = slot.activeWindow
                  ? `${slot.liveStatus} (${formatDateTime(
                      slot.activeWindow.startTime
                    )} – ${formatDateTime(slot.activeWindow.endTime)})`
                  : slot.notes || slot.liveStatus;

                return (
                  <button
                    key={slot._id}
                    type="button"
                    disabled={!isAvailable}
                    title={titleInfo}
                    onClick={() => isAvailable && onSelectSlot(slot)}
                    className={`bay-tile ${slot.liveStatus} ${
                      isSelected ? 'selected' : ''
                    }`}
                  >
                    <div className="bay-top">
                      <span className="bay-id">{slot.slotNumber}</span>
                      <span className="bay-type">
                        {formatVehicleType(slot.vehicleType)}
                      </span>
                    </div>

                    <div className="bay-bottom">
                      <span className="bay-state-label">{slot.liveStatus}</span>
                      <span className="mono">
                        {formatMoney(slot.effectiveRate, currency)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
