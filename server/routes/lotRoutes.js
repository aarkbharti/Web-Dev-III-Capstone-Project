const express = require('express');
const lotController = require('../controllers/lotController');
const slotController = require('../controllers/slotController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { validateObjectId } = require('../middleware/validateMiddleware');

const router = express.Router();

router.get('/', lotController.getLots);
router.get(
  '/managed',
  protect,
  authorize('lot_manager', 'admin'),
  lotController.getMyManagedLots
);
router.post('/', protect, authorize('lot_manager', 'admin'), lotController.createLot);

router.get('/:id', validateObjectId('id'), lotController.getLotById);
router.patch(
  '/:id',
  protect,
  authorize('lot_manager', 'admin'),
  validateObjectId('id'),
  lotController.updateLot
);
router.delete(
  '/:id',
  protect,
  authorize('lot_manager', 'admin'),
  validateObjectId('id'),
  lotController.deleteLot
);

// Lot-scoped slot endpoints
router.get('/:lotId/slots', validateObjectId('lotId'), slotController.getLotSlots);
router.post(
  '/:lotId/slots',
  protect,
  authorize('lot_manager', 'admin'),
  validateObjectId('lotId'),
  slotController.createSlot
);
router.post(
  '/:lotId/slots/bulk',
  protect,
  authorize('lot_manager', 'admin'),
  validateObjectId('lotId'),
  slotController.bulkCreateSlots
);

module.exports = router;
