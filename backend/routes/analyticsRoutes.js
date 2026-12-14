const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const unifiedAnalyticsController = require('../controllers/unifiedAnalyticsController');

router.use(auth);

router.get('/overview', unifiedAnalyticsController.getUnifiedAnalytics);

module.exports = router;
