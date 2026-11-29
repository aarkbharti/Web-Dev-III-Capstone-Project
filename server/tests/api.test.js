const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { io: ioClient } = require('socket.io-client');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'memory';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_123';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_123';

const app = require('../app');
const { connectDB, disconnectDB } = require('../config/db');
const { initSocket } = require('../sockets/socketHandler');
const { seedDatabase } = require('../seed/seedData');

let server;
let baseUrl;

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, data: json };
}

test.before(async () => {
  await connectDB();
  await seedDatabase({ force: true });
  server = http.createServer(app);
  initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
});

test('Auth: register driver, login, refresh token rotation, logout revocation', async () => {
  // Public admin signup must be blocked (403)
  const adminAttempt = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Fake Admin',
      email: 'fakeadmin@test.com',
      password: 'password123',
      role: 'admin',
    },
  });
  assert.equal(adminAttempt.status, 403);

  // Register new driver
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Test Driver',
      email: 'newdriver@test.com',
      password: 'password123',
      role: 'driver',
      defaultVehicleNumber: 'NY 102 ABC',
    },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.data.accessToken);
  assert.ok(reg.data.data.refreshToken);
  assert.equal(reg.data.data.user.password, undefined);

  // Login with same credentials
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'newdriver@test.com', password: 'password123' },
  });
  assert.equal(login.status, 200);
  const { accessToken, refreshToken } = login.data.data;

  // Protected /me endpoint
  const me = await api('/api/auth/me', { token: accessToken });
  assert.equal(me.status, 200);
  assert.equal(me.data.data.user.email, 'newdriver@test.com');

  // Refresh token rotation
  const refreshed = await api('/api/auth/refresh', {
    method: 'POST',
    body: { refreshToken },
  });
  assert.equal(refreshed.status, 200);
  const newRefreshToken = refreshed.data.data.refreshToken;
  assert.notEqual(newRefreshToken, refreshToken);

  // Reusing old rotated refresh token must fail
  const reuseOld = await api('/api/auth/refresh', {
    method: 'POST',
    body: { refreshToken },
  });
  assert.equal(reuseOld.status, 401);

  // Logout revokes current refresh token
  const logout = await api('/api/auth/logout', {
    method: 'POST',
    body: { refreshToken: newRefreshToken },
  });
  assert.equal(logout.status, 200);

  const afterLogout = await api('/api/auth/refresh', {
    method: 'POST',
    body: { refreshToken: newRefreshToken },
  });
  assert.equal(afterLogout.status, 401);
});

test('RBAC: driver blocked from manager & admin routes, manager scoped properly', async () => {
  const driverLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'driver@parkeasy.app', password: 'password123' },
  });
  const driverToken = driverLogin.data.data.accessToken;

  const createLotDenied = await api('/api/lots', {
    method: 'POST',
    token: driverToken,
    body: {
      name: 'Unauthorized Lot',
      code: 'LOT-UNAUTH',
      address: '100 Main St',
      city: 'Austin',
      hourlyRate: 4,
    },
  });
  assert.equal(createLotDenied.status, 403);

  const reportDenied = await api('/api/reports/revenue', { token: driverToken });
  assert.equal(reportDenied.status, 403);

  const managerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'manager@parkeasy.app', password: 'password123' },
  });
  const managerToken = managerLogin.data.data.accessToken;

  const adminDeniedForManager = await api('/api/admin/users', { token: managerToken });
  assert.equal(adminDeniedForManager.status, 403);
});

test('Lot & Slot CRUD + Reservation overlap prevention + Live Socket.IO + Check-in/Exit Fee', async () => {
  const managerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'manager@parkeasy.app', password: 'password123' },
  });
  const managerToken = managerLogin.data.data.accessToken;

  const driverLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'driver@parkeasy.app', password: 'password123' },
  });
  const driverToken = driverLogin.data.data.accessToken;

  // Manager creates a new lot + bulk slots
  const lotRes = await api('/api/lots', {
    method: 'POST',
    token: managerToken,
    body: {
      name: 'Civic Center Lot',
      code: 'LOT-CC-99',
      address: '500 Grove St',
      city: 'San Francisco',
      hourlyRate: 5.0,
      floors: ['G'],
      amenities: ['cctv', 'ev_charging'],
    },
  });
  assert.equal(lotRes.status, 201);
  const lotId = lotRes.data.data.lot._id;

  const bulkSlots = await api(`/api/lots/${lotId}/slots/bulk`, {
    method: 'POST',
    token: managerToken,
    body: {
      prefix: 'C',
      startNumber: 1,
      count: 4,
      floor: 'G',
      zone: 'A',
      vehicleType: 'car',
    },
  });
  assert.equal(bulkSlots.status, 201);
  assert.equal(bulkSlots.data.data.count, 4);

  // Duplicate slot number rejected with 409 via unique compound index
  const dupSlot = await api(`/api/lots/${lotId}/slots`, {
    method: 'POST',
    token: managerToken,
    body: {
      slotNumber: 'C-01',
      floor: 'G',
      zone: 'A',
      vehicleType: 'car',
    },
  });
  assert.equal(dupSlot.status, 409);

  const slotId = bulkSlots.data.data.slots[0]._id;

  // Connect Socket.IO client & join lot room
  const socket = ioClient(baseUrl, {
    auth: { token: driverToken },
    transports: ['websocket'],
  });

  await new Promise((resolve) => socket.on('connect', resolve));
  socket.emit('lot:join', lotId);
  await new Promise((r) => setTimeout(r, 80));

  const receivedEvents = [];
  socket.on('reservation:updated', (evt) => receivedEvents.push(evt));

  const startTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const endTime = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  // Driver books C-01
  const booking = await api('/api/reservations', {
    method: 'POST',
    token: driverToken,
    body: {
      lotId,
      slotId,
      vehicleNumber: 'CA 9TST 001',
      startTime,
      endTime,
    },
  });
  assert.equal(booking.status, 201);
  const reservationId = booking.data.data.reservation._id;
  assert.equal(booking.data.data.reservation.estimatedFee, 10);

  // Wait briefly for Socket.IO delivery
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(
    receivedEvents.some(
      (e) => e.reservationId === reservationId && e.eventType === 'created'
    ),
    'Expected live Socket.IO reservation:updated event for created booking'
  );

  // Overlapping reservation on same slot must fail with 409 Conflict
  const overlapStart = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const overlapEnd = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  const overlap = await api('/api/reservations', {
    method: 'POST',
    token: driverToken,
    body: {
      lotId,
      slotId,
      vehicleNumber: 'CA 9TST 002',
      startTime: overlapStart,
      endTime: overlapEnd,
    },
  });
  assert.equal(overlap.status, 409);

  // Non-overlapping later slot succeeds
  const laterStart = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  const laterEnd = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
  const nonOverlap = await api('/api/reservations', {
    method: 'POST',
    token: driverToken,
    body: {
      lotId,
      slotId,
      vehicleNumber: 'CA 9TST 003',
      startTime: laterStart,
      endTime: laterEnd,
    },
  });
  assert.equal(nonOverlap.status, 201);

  // Check in and check out first booking -> calculates finalFee on exit
  const checkIn = await api(`/api/reservations/${reservationId}/check-in`, {
    method: 'PATCH',
    token: driverToken,
  });
  assert.equal(checkIn.status, 200);
  assert.equal(checkIn.data.data.reservation.status, 'active');

  const checkOut = await api(`/api/reservations/${reservationId}/check-out`, {
    method: 'PATCH',
    token: driverToken,
  });
  assert.equal(checkOut.status, 200);
  assert.equal(checkOut.data.data.reservation.status, 'completed');
  assert.equal(checkOut.data.data.reservation.paymentStatus, 'paid');
  assert.equal(checkOut.data.data.receipt.finalFee, 5); // 1h minimum * $5/hr

  socket.disconnect();
});

test('Aggregation reports: occupancy & revenue pipelines + admin overview', async () => {
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@parkeasy.app', password: 'password123' },
  });
  const adminToken = adminLogin.data.data.accessToken;

  const occupancy = await api('/api/reports/occupancy', { token: adminToken });
  assert.equal(occupancy.status, 200);
  assert.ok(occupancy.data.data.summary.totalSlots > 0);
  assert.ok(Array.isArray(occupancy.data.data.lots));

  const revenue = await api('/api/reports/revenue', { token: adminToken });
  assert.equal(revenue.status, 200);
  assert.ok(revenue.data.data.summary.totalRevenue > 0);
  assert.ok(revenue.data.data.byLot.length > 0);
  assert.ok(revenue.data.data.byDay.length > 0);

  const overview = await api('/api/admin/overview', { token: adminToken });
  assert.equal(overview.status, 200);
  assert.ok(overview.data.data.totalLots >= 3);
});

test('Concurrency lock, maintenance guard, cancellation, and error status codes', async () => {
  const managerLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'manager@parkeasy.app', password: 'password123' },
  });
  const managerToken = managerLogin.data.data.accessToken;

  const driverLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'driver@parkeasy.app', password: 'password123' },
  });
  const driverToken = driverLogin.data.data.accessToken;

  // Invalid ObjectId returns 400
  const badId = await api('/api/lots/not-a-valid-id');
  assert.equal(badId.status, 400);

  // Grab Market Street Garage and pick an available car slot
  const lotsRes = await api('/api/lots?q=Market Street');
  const lot = lotsRes.data.data.lots[0];
  const detailRes = await api(`/api/lots/${lot._id}`);
  const freeSlot = detailRes.data.data.slots.find((s) => s.liveStatus === 'available');
  assert.ok(freeSlot);

  const startTime = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
  const endTime = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

  // Simultaneous double-booking race: exactly one succeeds (201), one conflicts (409)
  const [r1, r2] = await Promise.all([
    api('/api/reservations', {
      method: 'POST',
      token: driverToken,
      body: {
        lotId: lot._id,
        slotId: freeSlot._id,
        vehicleNumber: 'CA RACE 1',
        startTime,
        endTime,
      },
    }),
    api('/api/reservations', {
      method: 'POST',
      token: driverToken,
      body: {
        lotId: lot._id,
        slotId: freeSlot._id,
        vehicleNumber: 'CA RACE 2',
        startTime,
        endTime,
      },
    }),
  ]);

  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  const winner = r1.status === 201 ? r1.data.data.reservation : r2.data.data.reservation;

  // Cancel restores slot availability for same window
  const cancelRes = await api(`/api/reservations/${winner._id}/cancel`, {
    method: 'PATCH',
    token: driverToken,
    body: { reason: 'Testing cancellation' },
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.data.reservation.status, 'cancelled');

  // Re-booking same window now succeeds
  const rebook = await api('/api/reservations', {
    method: 'POST',
    token: driverToken,
    body: {
      lotId: lot._id,
      slotId: freeSlot._id,
      vehicleNumber: 'CA REBOOK 1',
      startTime,
      endTime,
    },
  });
  assert.equal(rebook.status, 201);

  // Check in, then verify maintenance toggle is blocked (409) while occupied
  await api(`/api/reservations/${rebook.data.data.reservation._id}/check-in`, {
    method: 'PATCH',
    token: driverToken,
  });

  const maintBlocked = await api(`/api/slots/${freeSlot._id}`, {
    method: 'PATCH',
    token: managerToken,
    body: { status: 'maintenance' },
  });
  assert.equal(maintBlocked.status, 409);

  // Check out frees bay cleanly
  const checkOut = await api(`/api/reservations/${rebook.data.data.reservation._id}/check-out`, {
    method: 'PATCH',
    token: driverToken,
  });
  assert.equal(checkOut.status, 200);
});
