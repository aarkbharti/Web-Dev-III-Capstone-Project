const mongoose = require('mongoose');
const Lot = require('../models/Lot');
const Slot = require('../models/Slot');
const Reservation = require('../models/Reservation');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { emitLotAvailabilityChanged } = require('../sockets/socketHandler');

function parseWindowQuery(startQuery, endQuery) {
  const now = new Date();
  const start = startQuery ? new Date(startQuery) : now;
  const end = endQuery
    ? new Date(endQuery)
    : new Date(start.getTime() + 2 * 60 * 60 * 1000);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new AppError('Invalid startTime or endTime filter.', 400);
  }
  if (end <= start) {
    throw new AppError('endTime must be after startTime.', 400);
  }

  return { start, end };
}

const getLots = asyncHandler(async (req, res) => {
  const {
    q,
    city,
    vehicleType,
    amenity,
    maxRate,
    startTime,
    endTime,
    page = 1,
    limit = 12,
  } = req.query;

  const { start, end } = parseWindowQuery(startTime, endTime);

  const matchStage = { isActive: true };
  if (city) {
    matchStage.city = { $regex: new RegExp(city.trim(), 'i') };
  }
  if (amenity) {
    matchStage.amenities = amenity;
  }
  if (maxRate !== undefined && maxRate !== '') {
    const rateNum = Number(maxRate);
    if (!Number.isNaN(rateNum)) {
      matchStage.hourlyRate = { $lte: rateNum };
    }
  }
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    matchStage.$or = [
      { name: regex },
      { address: regex },
      { city: regex },
      { code: regex },
    ];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(50, Math.max(1, Number(limit) || 12));
  const skip = (pageNum - 1) * limitNum;

  const pipeline = [
    { $match: matchStage },
    {
      $lookup: {
        from: 'slots',
        let: { lotId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ['$lot', '$$lotId'] },
              ...(vehicleType ? { vehicleType } : {}),
            },
          },
        ],
        as: 'slots',
      },
    },
    ...(vehicleType ? [{ $match: { 'slots.0': { $exists: true } } }] : []),
    {
      $lookup: {
        from: 'reservations',
        let: { lotId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ['$lot', '$$lotId'] },
              status: { $in: ['reserved', 'active'] },
              startTime: { $lt: end },
              endTime: { $gt: start },
            },
          },
          { $project: { slot: 1, status: 1 } },
        ],
        as: 'overlappingReservations',
      },
    },
    {
      $addFields: {
        totalSlots: { $size: '$slots' },
        maintenanceSlots: {
          $size: {
            $filter: {
              input: '$slots',
              as: 's',
              cond: { $eq: ['$$s.status', 'maintenance'] },
            },
          },
        },
        busySlotIds: {
          $setUnion: [
            {
              $map: {
                input: '$overlappingReservations',
                as: 'r',
                in: '$$r.slot',
              },
            },
            [],
          ],
        },
      },
    },
    {
      $addFields: {
        availableSlots: {
          $size: {
            $filter: {
              input: '$slots',
              as: 's',
              cond: {
                $and: [
                  { $ne: ['$$s.status', 'maintenance'] },
                  { $not: { $in: ['$$s._id', '$busySlotIds'] } },
                ],
              },
            },
          },
        },
      },
    },
    {
      $project: {
        slots: 0,
        overlappingReservations: 0,
        busySlotIds: 0,
        __v: 0,
      },
    },
    { $sort: { availableSlots: -1, createdAt: -1 } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: limitNum }],
        totalCount: [{ $count: 'count' }],
      },
    },
  ];

  const [result] = await Lot.aggregate(pipeline);
  const lots = result?.items || [];
  const total = result?.totalCount?.[0]?.count || 0;

  res.json({
    success: true,
    data: {
      lots,
      window: { startTime: start.toISOString(), endTime: end.toISOString() },
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    },
  });
});

const getLotById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { startTime, endTime } = req.query;
  const { start, end } = parseWindowQuery(startTime, endTime);

  const lot = await Lot.findById(id).populate('manager', 'name email phone');
  if (!lot) {
    throw new AppError('Parking lot not found.', 404);
  }

  const [slots, overlapping] = await Promise.all([
    Slot.find({ lot: id }).sort({ floor: 1, zone: 1, slotNumber: 1 }),
    Reservation.find({
      lot: id,
      status: { $in: ['reserved', 'active'] },
      startTime: { $lt: end },
      endTime: { $gt: start },
    }).select('slot status startTime endTime bookingCode vehicleNumber'),
  ]);

  const busyMap = new Map();
  for (const resv of overlapping) {
    const key = String(resv.slot);
    const existing = busyMap.get(key);
    if (!existing || resv.status === 'active') {
      busyMap.set(key, resv);
    }
  }

  const enrichedSlots = slots.map((slot) => {
    const conflict = busyMap.get(String(slot._id));
    let liveStatus = 'available';
    if (slot.status === 'maintenance') {
      liveStatus = 'maintenance';
    } else if (conflict) {
      liveStatus = conflict.status === 'active' ? 'occupied' : 'reserved';
    } else if (slot.status === 'occupied') {
      liveStatus = 'occupied';
    }

    return {
      ...slot.toJSON(),
      effectiveRate: slot.hourlyRateOverride ?? lot.hourlyRate,
      liveStatus,
      activeWindow: conflict
        ? { startTime: conflict.startTime, endTime: conflict.endTime }
        : null,
    };
  });

  const summary = {
    total: enrichedSlots.length,
    available: enrichedSlots.filter((s) => s.liveStatus === 'available').length,
    reserved: enrichedSlots.filter((s) => s.liveStatus === 'reserved').length,
    occupied: enrichedSlots.filter((s) => s.liveStatus === 'occupied').length,
    maintenance: enrichedSlots.filter((s) => s.liveStatus === 'maintenance').length,
  };

  res.json({
    success: true,
    data: {
      lot,
      slots: enrichedSlots,
      summary,
      window: { startTime: start.toISOString(), endTime: end.toISOString() },
    },
  });
});

const getMyManagedLots = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { manager: req.user._id };

  const lots = await Lot.aggregate([
    { $match: filter },
    {
      $lookup: {
        from: 'slots',
        localField: '_id',
        foreignField: 'lot',
        as: 'slots',
      },
    },
    {
      $lookup: {
        from: 'reservations',
        let: { lotId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ['$lot', '$$lotId'] },
              status: { $in: ['reserved', 'active'] },
            },
          },
          { $count: 'count' },
        ],
        as: 'activeResCount',
      },
    },
    {
      $addFields: {
        totalSlots: { $size: '$slots' },
        occupiedSlots: {
          $size: {
            $filter: {
              input: '$slots',
              as: 's',
              cond: { $eq: ['$$s.status', 'occupied'] },
            },
          },
        },
        maintenanceSlots: {
          $size: {
            $filter: {
              input: '$slots',
              as: 's',
              cond: { $eq: ['$$s.status', 'maintenance'] },
            },
          },
        },
        openReservations: {
          $ifNull: [{ $arrayElemAt: ['$activeResCount.count', 0] }, 0],
        },
      },
    },
    { $project: { slots: 0, activeResCount: 0, __v: 0 } },
    { $sort: { createdAt: -1 } },
  ]);

  res.json({
    success: true,
    data: { lots },
  });
});

const createLot = asyncHandler(async (req, res) => {
  const {
    name,
    code,
    address,
    city,
    description,
    hourlyRate,
    currency,
    is24Hours,
    openTime,
    closeTime,
    floors,
    amenities,
    manager,
  } = req.body;

  const managerId =
    req.user.role === 'admin' && manager && mongoose.Types.ObjectId.isValid(manager)
      ? manager
      : req.user._id;

  const lot = await Lot.create({
    name,
    code,
    address,
    city,
    description,
    hourlyRate,
    currency,
    is24Hours,
    openTime,
    closeTime,
    floors: Array.isArray(floors) && floors.length ? floors : ['G'],
    amenities: Array.isArray(amenities) ? amenities : [],
    manager: managerId,
  });

  emitLotAvailabilityChanged(lot._id, { reason: 'lot_created' });

  res.status(201).json({
    success: true,
    data: { lot },
  });
});

const updateLot = asyncHandler(async (req, res) => {
  const lot = await Lot.findById(req.params.id);
  if (!lot) {
    throw new AppError('Parking lot not found.', 404);
  }

  const isOwner = String(lot.manager) === String(req.user._id);
  if (!isOwner && req.user.role !== 'admin') {
    throw new AppError('You do not have permission to update this parking lot.', 403);
  }

  const allowedFields = [
    'name',
    'address',
    'city',
    'description',
    'hourlyRate',
    'currency',
    'is24Hours',
    'openTime',
    'closeTime',
    'floors',
    'amenities',
    'isActive',
  ];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      lot[field] = req.body[field];
    }
  }

  await lot.save();
  emitLotAvailabilityChanged(lot._id, { reason: 'lot_updated' });

  res.json({
    success: true,
    data: { lot },
  });
});

const deleteLot = asyncHandler(async (req, res) => {
  const lot = await Lot.findById(req.params.id);
  if (!lot) {
    throw new AppError('Parking lot not found.', 404);
  }

  const isOwner = String(lot.manager) === String(req.user._id);
  if (!isOwner && req.user.role !== 'admin') {
    throw new AppError('You do not have permission to delete this parking lot.', 403);
  }

  const openBookings = await Reservation.countDocuments({
    lot: lot._id,
    status: { $in: ['reserved', 'active'] },
  });

  if (openBookings > 0) {
    throw new AppError(
      'Cannot delete a lot with active or reserved bookings. Cancel or complete them first.',
      409
    );
  }

  await Slot.deleteMany({ lot: lot._id });
  await lot.deleteOne();
  emitLotAvailabilityChanged(lot._id, { reason: 'lot_deleted' });

  res.json({
    success: true,
    message: 'Parking lot and its slots deleted.',
  });
});

module.exports = {
  getLots,
  getLotById,
  getMyManagedLots,
  createLot,
  updateLot,
  deleteLot,
};
