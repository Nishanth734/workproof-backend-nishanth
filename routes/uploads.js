const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect } = require('../middleware/auth');
const { uploadUpiPdf } = require('../controllers/uploadController');

// Store file in memory so we can upload to Supabase Storage
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new Error('Only PDF files are accepted'), false);
    }
    cb(null, true);
  },
});

// POST /api/uploads/upi-pdf
router.post('/upi-pdf', protect, upload.single('pdf'), uploadUpiPdf);

module.exports = router;
