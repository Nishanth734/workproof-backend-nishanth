const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  registerWorker,
  loginWorker,
  getWorker,
  updateWorker,
} = require('../controllers/workerController');

// POST /api/workers/register
router.post('/register', registerWorker);

// POST /api/workers/login
router.post('/login', loginWorker);

// GET /api/workers/:id
router.get('/:id', protect, getWorker);

// PUT /api/workers/:id
router.put('/:id', protect, updateWorker);

module.exports = router;
