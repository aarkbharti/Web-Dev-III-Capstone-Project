const express = require('express');
const adminController = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { validateObjectId } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));

router.get('/overview', adminController.getPlatformOverview);
router.get('/users', adminController.getUsers);
router.patch('/users/:id', validateObjectId('id'), adminController.updateUser);

module.exports = router;
