const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { calculateScore, getLatestScore } = require('../controllers/scoreController');

// POST /api/scores/calculate/:id
router.post('/calculate/:id', protect, calculateScore);

// GET /api/scores/:id/latest
router.get('/:id/latest', protect, getLatestScore);

module.exports = router;
