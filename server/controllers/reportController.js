const mongoose = require('mongoose');
const Lot = require('../models/Lot');
const Reservation = require('../models/Reservation');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

function parseDateRange(fromQuery, toQuery) {
  const to = toQuery ? new Date(toQuery) : new Date();
  const from = fromQuery
    ? new Date(fromQuery)
    : new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new AppError('Invalid from or to date parameter.', 400);
  }
  return { from, to };
}

async function resolveScopedLotIds(user, lotIdParam) {
  const filter = user.role === 'admin' ? {} : { manager: user._id };
  if (lotIdParam) {
    if (!mongoose.Types.ObjectId.isValid(lotIdParam)) {
      throw new AppError('Invalid lotId parameter.', 400);
    }
    filter._id = new mongoose.Types.ObjectId(lotIdParam);
  }

  const lots = await Lot.find(filter).select('_id');
  return lots.map((l) => l._id);
}

const getOccupancyReport = asyncHandler(async (req, res) => {
  const { lotId, from, to } = req.query;
  const range = parseDateRange(from, to);
  const lotIds = await resolveScopedLotIds(req.user, lotId);

  if (lotIds.length === 0) {
    return res.json({
      success: true,
      data: {
        summary: {
          totalLots: 0,
          totalSlots: 0,
          availableNow: 0,
          occupiedNow: 0,
          reservedNow: 0,
          maintenanceSlots: 0,
          occupancyRatePercent: 0,
        },
        lots: [],
      },
    });
  }

  const now = new Date();

  const lotsOccupancy = await Lot.aggregate([
    { $match: { _id: { $in: lotIds } } },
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
              startTime: { $lte: now },
              endTime: { $gte: now },
            },
          },
        ],
        as: 'currentBookings',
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
              createdAt: { $gte: range.from, $lte: range.to },
            },
          },
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
            },
          },
        ],
        as: 'rangeStatusCounts',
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
        physicalOccupiedCount: {
          $size: {
            $filter: {
              input: '$slots',
              as: 's',
              cond: { $eq: ['$$s.status', 'occupied'] },
            },
          },
        },
        activeReservationSlotIds: {
          $setUnion: [
            {
              $map: {
                input: {
                  $filter: {
                    input: '$currentBookings',
                    as: 'b',
                    cond: { $eq: ['$$b.status', 'active'] },
                  },
                },
                as: 'b',
                in: '$$b.slot',
              },
            },
            [],
          ],
        },
        reservedWindowSlotIds: {
          $setUnion: [
            {
              $map: {
                input: {
                  $filter: {
                    input: '$currentBookings',
                    as: 'b',
                    cond: { $eq: ['$$b.status', 'reserved'] },
                  },
                },
                as: 'b',
                in: '$$b.slot',
              },
            },
            [],
          ],
        },
      },
    },
    {
      $addFields: {
        occupiedNow: {
          $max: ['$physicalOccupiedCount', { $size: '$activeReservationSlotIds' }],
        },
        reservedNow: { $size: '$reservedWindowSlotIds' },
        operationalSlots: {
          $max: [0, { $subtract: ['$totalSlots', '$maintenanceSlots'] }],
        },
      },
    },
    {
      $addFields: {
        busyNow: { $min: ['$operationalSlots', { $add: ['$occupiedNow', '$reservedNow'] }] },
      },
    },
    {
      $addFields: {
        availableNow: { $max: [0, { $subtract: ['$operationalSlots', '$busyNow'] }] },
        occupancyRatePercent: {
          $cond: [
            { $gt: ['$operationalSlots', 0] },
            {
              $round: [
                { $multiply: [{ $divide: ['$busyNow', '$operationalSlots'] }, 100] },
                1,
              ],
            },
            0,
          ],
        },
      },
    },
    {
      $project: {
        lotId: '$_id',
        name: 1,
        code: 1,
        city: 1,
        totalSlots: 1,
        maintenanceSlots: 1,
        occupiedNow: 1,
        reservedNow: 1,
        availableNow: 1,
        occupancyRatePercent: 1,
        rangeStatusCounts: 1,
      },
    },
    { $sort: { occupancyRatePercent: -1, name: 1 } },
  ]);

  const totals = lotsOccupancy.reduce(
    (acc, item) => {
      acc.totalLots += 1;
      acc.totalSlots += item.totalSlots;
      acc.availableNow += item.availableNow;
      acc.occupiedNow += item.occupiedNow;
      acc.reservedNow += item.reservedNow;
      acc.maintenanceSlots += item.maintenanceSlots;
      return acc;
    },
    {
      totalLots: 0,
      totalSlots: 0,
      availableNow: 0,
      occupiedNow: 0,
      reservedNow: 0,
      maintenanceSlots: 0,
    }
  );

  const operationalTotal = Math.max(0, totals.totalSlots - totals.maintenanceSlots);
  const busyTotal = Math.min(operationalTotal, totals.occupiedNow + totals.reservedNow);
  totals.occupancyRatePercent =
    operationalTotal > 0 ? Math.round((busyTotal / operationalTotal) * 1000) / 10 : 0;

  return res.json({
    success: true,
    data: {
      summary: totals,
      lots: lotsOccupancy,
      range: { from: range.from.toISOString(), to: range.to.toISOString() },
    },
  });
});

const getRevenueReport = asyncHandler(async (req, res) => {
  const { lotId, from, to } = req.query;
  const range = parseDateRange(from, to);
  const lotIds = await resolveScopedLotIds(req.user, lotId);

  if (lotIds.length === 0) {
    return res.json({
      success: true,
      data: {
        summary: {
          totalRevenue: 0,
          completedBookings: 0,
          avgFee: 0,
          avgDurationMinutes: 0,
          totalBilledHours: 0,
        },
        byLot: [],
        byDay: [],
        byVehicleType: [],
      },
    });
  }

  const matchStage = {
    lot: { $in: lotIds },
    status: 'completed',
    actualExitTime: { $gte: range.from, $lte: range.to },
  };

  const [aggregated] = await Reservation.aggregate([
    { $match: matchStage },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalRevenue: { $sum: { $ifNull: ['$finalFee', 0] } },
              completedBookings: { $sum: 1 },
              avgFee: { $avg: { $ifNull: ['$finalFee', 0] } },
              avgDurationMinutes: { $avg: { $ifNull: ['$durationMinutes', 0] } },
              totalBilledHours: { $sum: { $ifNull: ['$billedHours', 0] } },
            },
          },
          {
            $project: {
              _id: 0,
              totalRevenue: { $round: ['$totalRevenue', 2] },
              completedBookings: 1,
              avgFee: { $round: ['$avgFee', 2] },
              avgDurationMinutes: { $round: ['$avgDurationMinutes', 0] },
              totalBilledHours: { $round: ['$totalBilledHours', 2] },
            },
          },
        ],
        byLot: [
          {
            $group: {
              _id: '$lot',
              revenue: { $sum: { $ifNull: ['$finalFee', 0] } },
              bookings: { $sum: 1 },
              billedHours: { $sum: { $ifNull: ['$billedHours', 0] } },
            },
          },
          {
            $lookup: {
              from: 'lots',
              localField: '_id',
              foreignField: '_id',
              as: 'lotDoc',
            },
          },
          { $unwind: '$lotDoc' },
          {
            $project: {
              lotId: '$_id',
              name: '$lotDoc.name',
              code: '$lotDoc.code',
              city: '$lotDoc.city',
              currency: '$lotDoc.currency',
              revenue: { $round: ['$revenue', 2] },
              bookings: 1,
              billedHours: { $round: ['$billedHours', 2] },
            },
          },
          { $sort: { revenue: -1 } },
        ],
        byDay: [
          {
            $group: {
              _id: {
                $dateToString: { format: '%Y-%m-%d', date: '$actualExitTime' },
              },
              revenue: { $sum: { $ifNull: ['$finalFee', 0] } },
              bookings: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              date: '$_id',
              revenue: { $round: ['$revenue', 2] },
              bookings: 1,
            },
          },
          { $sort: { date: 1 } },
        ],
        byVehicleType: [
          {
            $group: {
              _id: '$vehicleType',
              revenue: { $sum: { $ifNull: ['$finalFee', 0] } },
              bookings: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              vehicleType: '$_id',
              revenue: { $round: ['$revenue', 2] },
              bookings: 1,
            },
          },
          { $sort: { revenue: -1 } },
        ],
      },
    },
  ]);

  const emptySummary = {
    totalRevenue: 0,
    completedBookings: 0,
    avgFee: 0,
    avgDurationMinutes: 0,
    totalBilledHours: 0,
  };

  return res.json({
    success: true,
    data: {
      summary: aggregated?.summary?.[0] || emptySummary,
      byLot: aggregated?.byLot || [],
      byDay: aggregated?.byDay || [],
      byVehicleType: aggregated?.byVehicleType || [],
      range: { from: range.from.toISOString(), to: range.to.toISOString() },
    },
  });
});

module.exports = {
  getOccupancyReport,
  getRevenueReport,
};
