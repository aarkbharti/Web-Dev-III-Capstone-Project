const User = require('../models/User');
const Lot = require('../models/Lot');
const Slot = require('../models/Slot');
const Reservation = require('../models/Reservation');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const getPlatformOverview = asyncHandler(async (_req, res) => {
  const [usersByRole, totalLots, totalSlots, reservationStats] = await Promise.all([
    User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 } } },
      { $project: { _id: 0, role: '$_id', count: 1 } },
    ]),
    Lot.countDocuments(),
    Slot.countDocuments(),
    Reservation.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          revenue: { $sum: { $ifNull: ['$finalFee', 0] } },
        },
      },
    ]),
  ]);

  const roleCounts = usersByRole.reduce((acc, r) => {
    acc[r.role] = r.count;
    return acc;
  }, {});

  const statusBreakdown = reservationStats.reduce((acc, item) => {
    acc[item._id] = item.count;
    return acc;
  }, {});

  const totalRevenue = reservationStats.reduce((sum, item) => sum + item.revenue, 0);

  res.json({
    success: true,
    data: {
      usersByRole: roleCounts,
      totalLots,
      totalSlots,
      reservationsByStatus: statusBreakdown,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
    },
  });
});

const getUsers = asyncHandler(async (req, res) => {
  const { role, q, page = 1, limit = 25 } = req.query;
  const filter = {};
  if (role && ['driver', 'lot_manager', 'admin'].includes(role)) {
    filter.role = role;
  }
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 25));
  const skip = (pageNum - 1) * limitNum;

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
    User.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      users,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    },
  });
});

const updateUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { role, isActive } = req.body;

  if (String(id) === String(req.user._id)) {
    if (isActive === false || (role && role !== 'admin')) {
      throw new AppError('Administrators cannot demote or deactivate themselves.', 400);
    }
  }

  const user = await User.findById(id);
  if (!user) {
    throw new AppError('User not found.', 404);
  }

  if (role !== undefined) {
    if (!['driver', 'lot_manager', 'admin'].includes(role)) {
      throw new AppError('Invalid role specified.', 400);
    }
    user.role = role;
  }
  if (isActive !== undefined) {
    user.isActive = Boolean(isActive);
  }

  await user.save();

  res.json({
    success: true,
    data: { user },
  });
});

module.exports = {
  getPlatformOverview,
  getUsers,
  updateUser,
};
