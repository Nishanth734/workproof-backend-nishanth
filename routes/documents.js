const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { generateDocument, getLatestDocument } = require('../controllers/documentController');

// POST /api/documents/generate/:id
router.post('/generate/:id', protect, generateDocument);

// GET /api/documents/:id/latest
router.get('/:id/latest', protect, getLatestDocument);

module.exports = router;
