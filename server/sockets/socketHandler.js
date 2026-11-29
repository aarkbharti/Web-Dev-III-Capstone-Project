const { Server } = require('socket.io');
const config = require('../config/env');
const { verifyAccessToken } = require('../utils/tokenUtils');

let ioInstance = null;

function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: config.clientOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      socket.data.user = null;
      return next();
    }
    try {
      const decoded = verifyAccessToken(token);
      socket.data.user = {
        id: decoded.sub,
        role: decoded.role,
        name: decoded.name,
      };
    } catch {
      socket.data.user = null;
    }
    return next();
  });

  ioInstance.on('connection', (socket) => {
    if (socket.data.user?.id) {
      socket.join(`user:${socket.data.user.id}`);
    }

    socket.on('lots:subscribe', () => {
      socket.join('lots:overview');
    });

    socket.on('lots:unsubscribe', () => {
      socket.leave('lots:overview');
    });

    socket.on('lot:join', (lotId) => {
      if (lotId && typeof lotId === 'string') {
        socket.join(`lot:${lotId}`);
      }
    });

    socket.on('lot:leave', (lotId) => {
      if (lotId && typeof lotId === 'string') {
        socket.leave(`lot:${lotId}`);
      }
    });
  });

  return ioInstance;
}

function getIO() {
  return ioInstance;
}

function emitLotAvailabilityChanged(lotId, payload = {}) {
  if (!ioInstance) return;
  const id = String(lotId);
  const event = { lotId: id, timestamp: new Date().toISOString(), ...payload };
  ioInstance.to(`lot:${id}`).emit('lot:availability_changed', event);
  ioInstance.to('lots:overview').emit('lot:availability_changed', event);
}

function emitSlotUpdated(lotId, slot) {
  if (!ioInstance) return;
  const id = String(lotId);
  const event = { lotId: id, slot, timestamp: new Date().toISOString() };
  ioInstance.to(`lot:${id}`).emit('slot:updated', event);
  ioInstance.to('lots:overview').emit('lot:availability_changed', {
    lotId: id,
    reason: 'slot_updated',
    timestamp: event.timestamp,
  });
}

function emitReservationUpdated(reservation, eventType) {
  if (!ioInstance || !reservation) return;
  const lotId = String(reservation.lot?._id || reservation.lot);
  const driverId = String(reservation.driver?._id || reservation.driver);
  const slotId = String(reservation.slot?._id || reservation.slot);

  const payload = {
    eventType,
    reservationId: String(reservation._id),
    bookingCode: reservation.bookingCode,
    lotId,
    slotId,
    status: reservation.status,
    startTime: reservation.startTime,
    endTime: reservation.endTime,
    timestamp: new Date().toISOString(),
  };

  ioInstance.to(`lot:${lotId}`).emit('reservation:updated', payload);
  ioInstance.to('lots:overview').emit('lot:availability_changed', {
    lotId,
    reason: eventType,
    timestamp: payload.timestamp,
  });
  ioInstance.to(`user:${driverId}`).emit('reservation:updated', payload);
}

module.exports = {
  initSocket,
  getIO,
  emitLotAvailabilityChanged,
  emitSlotUpdated,
  emitReservationUpdated,
};
