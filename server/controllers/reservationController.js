const Lot = require('../models/Lot');
const Slot = require('../models/Slot');
const Reservation = require('../models/Reservation');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { calculateParkingFee } = require('../utils/feeCalculator');
const { generateBookingCode } = require('../utils/tokenUtils');
const { withSlotLock } = require('../utils/slotLock');
const { emitReservationUpdated, emitSlotUpdated } = require('../sockets/socketHandler');

async function ensureReservationAccess(reservation, user) {
  const isDriver = String(reservation.driver) === String(user._id);
  if (isDriver || user.role === 'admin') {
    return true;
  }
  if (user.role === 'lot_manager') {
    const lot = await Lot.findById(reservation.lot).select('manager');
    if (lot && String(lot.manager) === String(user._id)) {
      return true;
    }
  }
  return false;
}

const createReservation = asyncHandler(async (req, res) => {
  const { lotId, slotId, vehicleNumber, vehicleType, startTime, endTime } = req.body;

  if (!lotId || !slotId || !vehicleNumber || !startTime || !endTime) {
    throw new AppError(
      'lotId, slotId, vehicleNumber, startTime, and endTime are required.',
      400
    );
  }

  const parsedStart = new Date(startTime);
  const parsedEnd = new Date(endTime);
  if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
    throw new AppError('Invalid startTime or endTime timestamp.', 400);
  }
  if (parsedEnd <= parsedStart) {
    throw new AppError('endTime must be after startTime.', 400);
  }

  const now = Date.now();
  if (parsedStart.getTime() < now - 10 * 60 * 1000) {
    throw new AppError('Reservation startTime cannot be in the past.', 400);
  }
  const durationMs = parsedEnd.getTime() - parsedStart.getTime();
  if (durationMs < 15 * 60 * 1000) {
    throw new AppError('Minimum reservation duration is 15 minutes.', 400);
  }
  if (durationMs > 30 * 24 * 60 * 60 * 1000) {
    throw new AppError('Maximum reservation duration is 30 days.', 400);
  }

  const reservation = await withSlotLock(slotId, async () => {
    const [lot, slot] = await Promise.all([Lot.findById(lotId), Slot.findById(slotId)]);

    if (!lot || !lot.isActive) {
      throw new AppError('Parking lot is unavailable or not found.', 404);
    }
    if (!slot || String(slot.lot) !== String(lot._id)) {
      throw new AppError('Parking slot not found in this lot.', 404);
    }
    if (slot.status === 'maintenance') {
      throw new AppError(`Slot ${slot.slotNumber} is currently under maintenance.`, 409);
    }

    const conflict = await Reservation.findOne({
      slot: slot._id,
      status: { $in: ['reserved', 'active'] },
      startTime: { $lt: parsedEnd },
      endTime: { $gt: parsedStart },
    });

    if (conflict) {
      throw new AppError(
        `Slot ${slot.slotNumber} is already reserved between ${conflict.startTime.toISOString()} and ${conflict.endTime.toISOString()}.`,
        409
      );
    }

    const hourlyRate = slot.hourlyRateOverride ?? lot.hourlyRate;
    const estimate = calculateParkingFee(parsedStart, parsedEnd, hourlyRate);

    const created = await Reservation.create({
      bookingCode: generateBookingCode(),
      driver: req.user._id,
      lot: lot._id,
      slot: slot._id,
      vehicleNumber: String(vehicleNumber).trim().toUpperCase(),
      vehicleType: vehicleType || slot.vehicleType || 'car',
      startTime: parsedStart,
      endTime: parsedEnd,
      hourlyRate,
      estimatedFee: estimate.amount,
      status: 'reserved',
      paymentStatus: 'pending',
    });

    return created;
  });

  const populated = await Reservation.findById(reservation._id)
    .populate('lot', 'name code address city hourlyRate currency')
    .populate('slot', 'slotNumber floor zone vehicleType')
    .populate('driver', 'name email phone');

  emitReservationUpdated(populated, 'created');

  res.status(201).json({
    success: true,
    data: { reservation: populated },
  });
});

const getMyReservations = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  const filter = { driver: req.user._id };
  if (status && ['reserved', 'active', 'completed', 'cancelled'].includes(status)) {
    filter.status = status;
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(50, Math.max(1, Number(limit) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [reservations, total] = await Promise.all([
    Reservation.find(filter)
      .populate('lot', 'name code address city currency')
      .populate('slot', 'slotNumber floor zone vehicleType')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum),
    Reservation.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      reservations,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    },
  });
});

const getLotReservations = asyncHandler(async (req, res) => {
  const { lotId } = req.params;
  const { status, q, page = 1, limit = 30 } = req.query;

  const lot = await Lot.findById(lotId);
  if (!lot) {
    throw new AppError('Parking lot not found.', 404);
  }

  const isOwner = String(lot.manager) === String(req.user._id);
  if (!isOwner && req.user.role !== 'admin') {
    throw new AppError('You do not have permission to view this lot’s bookings.', 403);
  }

  const filter = { lot: lotId };
  if (status && ['reserved', 'active', 'completed', 'cancelled'].includes(status)) {
    filter.status = status;
  }
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ bookingCode: regex }, { vehicleNumber: regex }];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 30));
  const skip = (pageNum - 1) * limitNum;

  const [reservations, total] = await Promise.all([
    Reservation.find(filter)
      .populate('slot', 'slotNumber floor zone vehicleType')
      .populate('driver', 'name email phone')
      .sort({ startTime: -1 })
      .skip(skip)
      .limit(limitNum),
    Reservation.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      reservations,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    },
  });
});

const getReservationById = asyncHandler(async (req, res) => {
  const reservation = await Reservation.findById(req.params.id)
    .populate('lot', 'name code address city currency')
    .populate('slot', 'slotNumber floor zone vehicleType')
    .populate('driver', 'name email phone');

  if (!reservation) {
    throw new AppError('Reservation not found.', 404);
  }

  const allowed = await ensureReservationAccess(
    { ...reservation.toObject(), driver: reservation.driver._id, lot: reservation.lot._id },
    req.user
  );
  if (!allowed) {
    throw new AppError('You are not authorized to view this reservation.', 403);
  }

  res.json({
    success: true,
    data: { reservation },
  });
});

const checkInReservation = asyncHandler(async (req, res) => {
  const reservation = await Reservation.findById(req.params.id);
  if (!reservation) {
    throw new AppError('Reservation not found.', 404);
  }

  const allowed = await ensureReservationAccess(reservation, req.user);
  if (!allowed) {
    throw new AppError('You are not authorized to check in this reservation.', 403);
  }

  if (reservation.status !== 'reserved') {
    throw new AppError(
      `Cannot check in a reservation with status '${reservation.status}'.`,
      400
    );
  }

  const slot = await withSlotLock(reservation.slot, async () => {
    const targetSlot = await Slot.findById(reservation.slot);
    if (!targetSlot) {
      throw new AppError('Associated parking slot no longer exists.', 404);
    }
    if (targetSlot.status === 'maintenance') {
      throw new AppError('Slot is currently under maintenance.', 409);
    }

    const otherActive = await Reservation.findOne({
      _id: { $ne: reservation._id },
      slot: reservation.slot,
      status: 'active',
    });
    if (otherActive) {
      throw new AppError(
        `Slot ${targetSlot.slotNumber} is still occupied by booking ${otherActive.bookingCode}.`,
        409
      );
    }

    reservation.status = 'active';
    reservation.actualEntryTime = new Date();
    await reservation.save();

    targetSlot.status = 'occupied';
    await targetSlot.save();

    return targetSlot;
  });

  const populated = await Reservation.findById(reservation._id)
    .populate('lot', 'name code address city currency')
    .populate('slot', 'slotNumber floor zone vehicleType status')
    .populate('driver', 'name email phone');

  emitSlotUpdated(reservation.lot, slot);
  emitReservationUpdated(populated, 'checked_in');

  res.json({
    success: true,
    data: { reservation: populated },
  });
});

const checkOutReservation = asyncHandler(async (req, res) => {
  const reservation = await Reservation.findById(req.params.id);
  if (!reservation) {
    throw new AppError('Reservation not found.', 404);
  }

  const allowed = await ensureReservationAccess(reservation, req.user);
  if (!allowed) {
    throw new AppError('You are not authorized to complete exit for this reservation.', 403);
  }

  if (reservation.status !== 'active') {
    throw new AppError(
      'Only an active (checked-in) reservation can be checked out.',
      400
    );
  }

  const exitTime = new Date();
  const entryTime = reservation.actualEntryTime || reservation.startTime;
  const feeBreakdown = calculateParkingFee(entryTime, exitTime, reservation.hourlyRate);

  reservation.actualExitTime = exitTime;
  reservation.durationMinutes = feeBreakdown.durationMinutes;
  reservation.billedHours = feeBreakdown.billedHours;
  reservation.finalFee = feeBreakdown.amount;
  reservation.status = 'completed';
  reservation.paymentStatus = 'paid';
  await reservation.save();

  const slot = await Slot.findById(reservation.slot);
  if (slot && slot.status !== 'maintenance') {
    slot.status = 'available';
    await slot.save();
    emitSlotUpdated(reservation.lot, slot);
  }

  const populated = await Reservation.findById(reservation._id)
    .populate('lot', 'name code address city currency')
    .populate('slot', 'slotNumber floor zone vehicleType status')
    .populate('driver', 'name email phone');

  emitReservationUpdated(populated, 'completed');

  res.json({
    success: true,
    data: {
      reservation: populated,
      receipt: {
        bookingCode: populated.bookingCode,
        entryTime: populated.actualEntryTime,
        exitTime: populated.actualExitTime,
        durationMinutes: populated.durationMinutes,
        billedHours: populated.billedHours,
        hourlyRate: populated.hourlyRate,
        finalFee: populated.finalFee,
        currency: populated.lot?.currency || 'USD',
      },
    },
  });
});

const cancelReservation = asyncHandler(async (req, res) => {
  const reservation = await Reservation.findById(req.params.id);
  if (!reservation) {
    throw new AppError('Reservation not found.', 404);
  }

  const allowed = await ensureReservationAccess(reservation, req.user);
  if (!allowed) {
    throw new AppError('You are not authorized to cancel this reservation.', 403);
  }

  if (reservation.status !== 'reserved') {
    throw new AppError(
      `Only reserved bookings can be cancelled (current status: ${reservation.status}).`,
      400
    );
  }

  reservation.status = 'cancelled';
  reservation.cancelledAt = new Date();
  reservation.cancellationReason = req.body.reason || 'Cancelled by user';
  reservation.paymentStatus = 'waived';
  await reservation.save();

  const populated = await Reservation.findById(reservation._id)
    .populate('lot', 'name code address city currency')
    .populate('slot', 'slotNumber floor zone vehicleType')
    .populate('driver', 'name email phone');

  emitReservationUpdated(populated, 'cancelled');

  res.json({
    success: true,
    data: { reservation: populated },
  });
});

module.exports = {
  createReservation,
  getMyReservations,
  getLotReservations,
  getReservationById,
  checkInReservation,
  checkOutReservation,
  cancelReservation,
};
