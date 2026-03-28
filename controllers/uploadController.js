const { createClient } = require('@supabase/supabase-js');
const { v4: uuidv4 } = require('uuid');
const { parseUpiPdf } = require('../utils/pdfParser');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// POST /api/uploads/upi-pdf
const uploadUpiPdf = async (req, res) => {
  try {
    if (req.worker.id !== req.body.worker_id && req.worker.id !== req.params?.id) {
      // Allow if worker_id in body matches token OR just use token id
    }
    const workerId = req.worker.id;

    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No PDF file uploaded. Use field name: pdf' });
    }

    // 1. Parse the PDF to extract transaction data
    const { rawText, parsedSummary } = await parseUpiPdf(req.file.buffer);

    if (!parsedSummary || parsedSummary.total_inflow === 0) {
      return res.status(422).json({
        success: false,
        error: 'Could not extract UPI transaction data from PDF. Please upload a valid UPI statement.',
      });
    }

    // 2. Upload PDF to Supabase Storage
    const fileName = `${workerId}/${uuidv4()}.pdf`;
    const { error: storageError } = await supabase.storage
      .from(process.env.UPI_BUCKET || 'upi-pdfs')
      .upload(fileName, req.file.buffer, {
        contentType: 'application/pdf',
        upsert: false,
      });

    if (storageError) {
      console.warn('[uploadController] Storage upload failed (continuing without URL):', storageError.message);
    }

    const { data: publicUrlData } = supabase.storage
      .from(process.env.UPI_BUCKET || 'upi-pdfs')
      .getPublicUrl(fileName);

    // 3. Store record in DB
    const { data: upload, error: dbError } = await supabase
      .from('upi_uploads')
      .insert({
        worker_id: workerId,
        file_url: publicUrlData?.publicUrl || null,
        raw_text: rawText.substring(0, 50000), // cap to avoid huge DB rows
        parsed_summary: parsedSummary,
      })
      .select()
      .single();

    if (dbError) throw dbError;

    return res.status(201).json({
      success: true,
      message: 'UPI PDF uploaded and parsed successfully',
      upload: {
        id: upload.id,
        worker_id: upload.worker_id,
        parsed_summary: upload.parsed_summary,
        created_at: upload.created_at,
      },
    });
  } catch (err) {
    console.error('[uploadController]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

module.exports = { uploadUpiPdf };
