const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('../utils/tokenUtils');

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function issueAuthTokens(user, tokenToReplaceHash = null) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const newTokenHash = hashToken(refreshToken);
  const now = new Date();

  const existingTokens = (user.refreshTokens || []).filter(
    (entry) => entry.expiresAt > now && entry.tokenHash !== tokenToReplaceHash
  );

  // Keep at most 5 active sessions per user
  const trimmed = existingTokens.slice(-4);
  trimmed.push({
    tokenHash: newTokenHash,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });

  user.refreshTokens = trimmed;
  await user.save({ validateBeforeSave: false });

  return { accessToken, refreshToken };
}

const register = asyncHandler(async (req, res) => {
  const { name, email, password, role, phone, defaultVehicleNumber } = req.body;

  if (!name || !email || !password) {
    throw new AppError('Name, email, and password are required.', 400);
  }

  const normalizedRole = role || 'driver';
  if (!['driver', 'lot_manager'].includes(normalizedRole)) {
    throw new AppError(
      'Public registration only allows driver or lot_manager roles.',
      403
    );
  }

  const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const user = await User.create({
    name,
    email,
    password,
    role: normalizedRole,
    phone: phone || '',
    defaultVehicleNumber: defaultVehicleNumber || '',
  });

  const tokens = await issueAuthTokens(user);

  res.status(201).json({
    success: true,
    data: {
      user: user.toJSON(),
      ...tokens,
    },
  });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new AppError('Email and password are required.', 400);
  }

  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select(
    '+password +refreshTokens'
  );

  if (!user || !(await user.comparePassword(password))) {
    throw new AppError('Invalid email or password.', 401);
  }

  if (!user.isActive) {
    throw new AppError('This account has been deactivated.', 403);
  }

  const tokens = await issueAuthTokens(user);

  res.json({
    success: true,
    data: {
      user: user.toJSON(),
      ...tokens,
    },
  });
});

const refresh = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    throw new AppError('Refresh token is required.', 400);
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError('Invalid or expired refresh token.', 401);
  }

  const incomingHash = hashToken(refreshToken);
  const user = await User.findById(decoded.sub).select('+refreshTokens');
  if (!user) {
    throw new AppError('User not found.', 401);
  }
  if (!user.isActive) {
    throw new AppError('Account is deactivated.', 403);
  }

  const matched = (user.refreshTokens || []).find(
    (entry) => entry.tokenHash === incomingHash && entry.expiresAt > new Date()
  );
  if (!matched) {
    throw new AppError('Refresh token has been revoked or expired.', 401);
  }

  const tokens = await issueAuthTokens(user, incomingHash);

  res.json({
    success: true,
    data: {
      user: user.toJSON(),
      ...tokens,
    },
  });
});

const logout = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;

  if (refreshToken) {
    try {
      const decoded = verifyRefreshToken(refreshToken);
      const tokenHash = hashToken(refreshToken);
      await User.updateOne(
        { _id: decoded.sub },
        { $pull: { refreshTokens: { tokenHash } } }
      );
    } catch {
      // Ignore expired/invalid tokens during logout
    }
  }

  res.json({
    success: true,
    message: 'Logged out successfully.',
  });
});

const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: { user: req.user },
  });
});

const updateMe = asyncHandler(async (req, res) => {
  const { name, phone, defaultVehicleNumber } = req.body;

  if (name !== undefined) req.user.name = name;
  if (phone !== undefined) req.user.phone = phone;
  if (defaultVehicleNumber !== undefined) {
    req.user.defaultVehicleNumber = defaultVehicleNumber;
  }

  await req.user.save();

  res.json({
    success: true,
    data: { user: req.user },
  });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  getMe,
  updateMe,
};
