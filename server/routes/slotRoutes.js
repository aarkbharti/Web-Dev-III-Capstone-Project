const express = require('express');
const slotController = require('../controllers/slotController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { validateObjectId } = require('../middleware/validateMiddleware');

const router = express.Router();

router.patch(
  '/:id',
  protect,
  authorize('lot_manager', 'admin'),
  validateObjectId('id'),
  slotController.updateSlot
);
router.delete(
  '/:id',
  protect,
  authorize('lot_manager', 'admin'),
  validateObjectId('id'),
  slotController.deleteSlot
);

module.exports = router;
