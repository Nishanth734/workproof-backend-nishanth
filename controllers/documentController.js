const { createClient } = require('@supabase/supabase-js');
const { v4: uuidv4 } = require('uuid');
const { generateFinancialPdf } = require('../utils/pdfGenerator');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// POST /api/documents/generate/:id  (id = worker_id)
const generateDocument = async (req, res) => {
  try {
    const workerId = req.params.id;
    if (req.worker.id !== workerId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    // 1. Fetch worker
    const { data: worker, error: wErr } = await supabase
      .from('workers')
      .select('*')
      .eq('id', workerId)
      .single();
    if (wErr || !worker) return res.status(404).json({ success: false, error: 'Worker not found' });

    // 2. Fetch latest score
    const { data: score, error: sErr } = await supabase
      .from('scores')
      .select('*')
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (sErr) throw sErr;
    if (!score) return res.status(400).json({ success: false, error: 'No score found. Calculate score first.' });

    // 3. Fetch latest UPI summary
    const { data: upload } = await supabase
      .from('upi_uploads')
      .select('parsed_summary')
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    // 4. Fetch matched schemes
    const { data: schemes } = await supabase
      .from('scheme_matches')
      .select('*')
      .eq('score_id', score.id)
      .eq('eligible', true);

    const lang = worker.language || 'en';
    const explanation = score[`explanation_${lang}`] || score.explanation_en;

    // 5. Generate PDF buffer
    const pdfBuffer = await generateFinancialPdf({
      worker,
      score,
      parsedSummary: upload?.parsed_summary || {},
      schemes: schemes || [],
      explanation,
      language: lang,
    });

    // 6. Upload to Supabase Storage
    const fileName = `${workerId}/${uuidv4()}.pdf`;
    const { error: storageErr } = await supabase.storage
      .from(process.env.DOCS_BUCKET || 'financial-docs')
      .upload(fileName, pdfBuffer, { contentType: 'application/pdf', upsert: false });

    let fileUrl = null;
    if (!storageErr) {
      const { data: urlData } = supabase.storage
        .from(process.env.DOCS_BUCKET || 'financial-docs')
        .getPublicUrl(fileName);
      fileUrl = urlData?.publicUrl || null;
    } else {
      console.warn('[documentController] Storage upload failed:', storageErr.message);
    }

    // 7. Persist document record
    const { data: doc, error: dErr } = await supabase
      .from('documents')
      .insert({ worker_id: workerId, score_id: score.id, file_url: fileUrl, language: lang })
      .select()
      .single();
    if (dErr) throw dErr;

    // 8. If no storage URL, return PDF directly as download
    if (!fileUrl) {
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="workproof-${workerId}.pdf"`,
      });
      return res.send(pdfBuffer);
    }

    return res.status(201).json({
      success: true,
      document: {
        id: doc.id,
        file_url: doc.file_url,
        language: doc.language,
        created_at: doc.created_at,
      },
    });
  } catch (err) {
    console.error('[documentController.generateDocument]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// GET /api/documents/:id/latest  (id = worker_id)
const getLatestDocument = async (req, res) => {
  try {
    const workerId = req.params.id;
    if (req.worker.id !== workerId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const { data: doc, error } = await supabase
      .from('documents')
      .select('*')
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!doc) return res.status(404).json({ success: false, error: 'No document generated yet.' });

    return res.json({ success: true, document: doc });
  } catch (err) {
    console.error('[documentController.getLatestDocument]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

module.exports = { generateDocument, getLatestDocument };
