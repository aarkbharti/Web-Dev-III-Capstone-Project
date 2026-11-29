const Lot = require('../models/Lot');
const Slot = require('../models/Slot');
const Reservation = require('../models/Reservation');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { emitSlotUpdated, emitLotAvailabilityChanged } = require('../sockets/socketHandler');

async function verifyLotAccess(lotId, user) {
  const lot = await Lot.findById(lotId);
  if (!lot) {
    throw new AppError('Parking lot not found.', 404);
  }
  const isOwner = String(lot.manager) === String(user._id);
  if (!isOwner && user.role !== 'admin') {
    throw new AppError('You do not manage this parking lot.', 403);
  }
  return lot;
}

const getLotSlots = asyncHandler(async (req, res) => {
  const { lotId } = req.params;
  const slots = await Slot.find({ lot: lotId }).sort({ floor: 1, zone: 1, slotNumber: 1 });
  res.json({
    success: true,
    data: { slots },
  });
});

const createSlot = asyncHandler(async (req, res) => {
  const { lotId } = req.params;
  const lot = await verifyLotAccess(lotId, req.user);

  const { slotNumber, floor, zone, vehicleType, hourlyRateOverride, status, notes } =
    req.body;

  const slot = await Slot.create({
    lot: lot._id,
    slotNumber,
    floor: floor || lot.floors?.[0] || 'G',
    zone: zone || 'A',
    vehicleType: vehicleType || 'car',
    hourlyRateOverride:
      hourlyRateOverride === '' || hourlyRateOverride === undefined
        ? null
        : Number(hourlyRateOverride),
    status: status || 'available',
    notes: notes || '',
  });

  if (slot.floor && !lot.floors.includes(slot.floor)) {
    lot.floors.push(slot.floor);
    await lot.save();
  }

  emitSlotUpdated(lot._id, slot);

  res.status(201).json({
    success: true,
    data: { slot },
  });
});

const bulkCreateSlots = asyncHandler(async (req, res) => {
  const { lotId } = req.params;
  const lot = await verifyLotAccess(lotId, req.user);

  const {
    prefix = 'A',
    startNumber = 1,
    count = 6,
    floor = 'G',
    zone = 'A',
    vehicleType = 'car',
    hourlyRateOverride = null,
  } = req.body;

  const parsedCount = Number(count);
  const parsedStart = Number(startNumber);
  if (Number.isNaN(parsedCount) || parsedCount < 1 || parsedCount > 50) {
    throw new AppError('count must be between 1 and 50.', 400);
  }
  if (Number.isNaN(parsedStart) || parsedStart < 1) {
    throw new AppError('startNumber must be at least 1.', 400);
  }

  const cleanPrefix = String(prefix).trim().toUpperCase();
  const cleanFloor = String(floor).trim().toUpperCase();
  const cleanZone = String(zone).trim().toUpperCase();

  const docs = [];
  for (let i = 0; i < parsedCount; i += 1) {
    const num = String(parsedStart + i).padStart(2, '0');
    docs.push({
      lot: lot._id,
      slotNumber: `${cleanPrefix}-${num}`,
      floor: cleanFloor,
      zone: cleanZone,
      vehicleType,
      hourlyRateOverride:
        hourlyRateOverride === '' || hourlyRateOverride === null
          ? null
          : Number(hourlyRateOverride),
      status: 'available',
    });
  }

  const created = await Slot.insertMany(docs);

  if (cleanFloor && !lot.floors.includes(cleanFloor)) {
    lot.floors.push(cleanFloor);
    await lot.save();
  }

  emitLotAvailabilityChanged(lot._id, {
    reason: 'slots_bulk_created',
    count: created.length,
  });

  res.status(201).json({
    success: true,
    data: { slots: created, count: created.length },
  });
});

const updateSlot = asyncHandler(async (req, res) => {
  const slot = await Slot.findById(req.params.id);
  if (!slot) {
    throw new AppError('Parking slot not found.', 404);
  }

  await verifyLotAccess(slot.lot, req.user);

  if (req.body.status === 'maintenance') {
    const activeBooking = await Reservation.findOne({
      slot: slot._id,
      status: 'active',
    });
    if (activeBooking) {
      throw new AppError(
        'Cannot put an occupied slot into maintenance until the vehicle exits.',
        409
      );
    }
  }

  const allowed = ['slotNumber', 'floor', 'zone', 'vehicleType', 'status', 'notes'];
  for (const field of allowed) {
    if (req.body[field] !== undefined) {
      slot[field] = req.body[field];
    }
  }
  if (req.body.hourlyRateOverride !== undefined) {
    slot.hourlyRateOverride =
      req.body.hourlyRateOverride === '' || req.body.hourlyRateOverride === null
        ? null
        : Number(req.body.hourlyRateOverride);
  }

  await slot.save();
  emitSlotUpdated(slot.lot, slot);

  res.json({
    success: true,
    data: { slot },
  });
});

const deleteSlot = asyncHandler(async (req, res) => {
  const slot = await Slot.findById(req.params.id);
  if (!slot) {
    throw new AppError('Parking slot not found.', 404);
  }

  await verifyLotAccess(slot.lot, req.user);

  const openBookings = await Reservation.countDocuments({
    slot: slot._id,
    status: { $in: ['reserved', 'active'] },
  });
  if (openBookings > 0) {
    throw new AppError(
      'Cannot delete slot with active or reserved bookings.',
      409
    );
  }

  const lotId = slot.lot;
  await slot.deleteOne();
  emitLotAvailabilityChanged(lotId, { reason: 'slot_deleted' });

  res.json({
    success: true,
    message: 'Parking slot deleted.',
  });
});

module.exports = {
  getLotSlots,
  createSlot,
  bulkCreateSlots,
  updateSlot,
  deleteSlot,
};
