const express = require('express');
const reservationController = require('../controllers/reservationController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { validateObjectId } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router.post(
  '/',
  authorize('driver', 'lot_manager', 'admin'),
  reservationController.createReservation
);
router.get('/my', reservationController.getMyReservations);
router.get(
  '/lot/:lotId',
  authorize('lot_manager', 'admin'),
  validateObjectId('lotId'),
  reservationController.getLotReservations
);

router.get('/:id', validateObjectId('id'), reservationController.getReservationById);
router.patch(
  '/:id/check-in',
  validateObjectId('id'),
  reservationController.checkInReservation
);
router.patch(
  '/:id/check-out',
  validateObjectId('id'),
  reservationController.checkOutReservation
);
router.patch(
  '/:id/cancel',
  validateObjectId('id'),
  reservationController.cancelReservation
);

module.exports = router;
