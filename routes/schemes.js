const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { getMatchedSchemes } = require('../controllers/schemeController');

// GET /api/schemes/match/:id
router.get('/match/:id', protect, getMatchedSchemes);

module.exports = router;
