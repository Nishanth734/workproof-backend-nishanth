const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// ── Helpers ────────────────────────────────────────────────────
const hashAadhaar = (aadhaar) =>
  crypto.createHash('sha256').update(aadhaar.trim()).digest('hex');

const signToken = (worker) =>
  jwt.sign(
    { id: worker.id, aadhaar_hash: worker.aadhaar_hash, phone: worker.phone },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

const VALID_LANGUAGES = ['en', 'hi', 'ta', 'te', 'kn'];

// ── POST /api/workers/register ─────────────────────────────────
const registerWorker = async (req, res) => {
  try {
    const { aadhaar, phone, language = 'en' } = req.body;

    if (!aadhaar || !phone) {
      return res.status(400).json({ success: false, error: 'aadhaar and phone are required' });
    }
    if (!/^\d{12}$/.test(aadhaar.trim())) {
      return res.status(400).json({ success: false, error: 'aadhaar must be exactly 12 digits' });
    }
    if (!/^\d{10}$/.test(phone.trim())) {
      return res.status(400).json({ success: false, error: 'phone must be exactly 10 digits' });
    }
    if (!VALID_LANGUAGES.includes(language)) {
      return res.status(400).json({ success: false, error: `language must be one of: ${VALID_LANGUAGES.join(', ')}` });
    }

    const aadhaar_hash = hashAadhaar(aadhaar);

    // Check duplicate
    const { data: existing } = await supabase
      .from('workers')
      .select('id')
      .eq('aadhaar_hash', aadhaar_hash)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({ success: false, error: 'Worker already registered. Please login.' });
    }

    const { data: worker, error } = await supabase
      .from('workers')
      .insert({ aadhaar_hash, phone: phone.trim(), language })
      .select()
      .single();

    if (error) throw error;

    const token = signToken(worker);
    return res.status(201).json({ success: true, token, worker: sanitize(worker) });
  } catch (err) {
    console.error('[registerWorker]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// ── POST /api/workers/login ────────────────────────────────────
const loginWorker = async (req, res) => {
  try {
    const { aadhaar, phone } = req.body;
    if (!aadhaar || !phone) {
      return res.status(400).json({ success: false, error: 'aadhaar and phone are required' });
    }

    const aadhaar_hash = hashAadhaar(aadhaar);

    const { data: worker, error } = await supabase
      .from('workers')
      .select('*')
      .eq('aadhaar_hash', aadhaar_hash)
      .eq('phone', phone.trim())
      .maybeSingle();

    if (error) throw error;
    if (!worker) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const token = signToken(worker);
    return res.json({ success: true, token, worker: sanitize(worker) });
  } catch (err) {
    console.error('[loginWorker]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// ── GET /api/workers/:id ───────────────────────────────────────
const getWorker = async (req, res) => {
  try {
    if (req.worker.id !== req.params.id) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const { data: worker, error } = await supabase
      .from('workers')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (error || !worker) {
      return res.status(404).json({ success: false, error: 'Worker not found' });
    }

    return res.json({ success: true, worker: sanitize(worker) });
  } catch (err) {
    console.error('[getWorker]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// ── PUT /api/workers/:id ───────────────────────────────────────
const updateWorker = async (req, res) => {
  try {
    if (req.worker.id !== req.params.id) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const allowed = ['name', 'state', 'occupation', 'years_active', 'gig_platform', 'gig_rating', 'language'];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    if (updates.language && !VALID_LANGUAGES.includes(updates.language)) {
      return res.status(400).json({ success: false, error: `language must be one of: ${VALID_LANGUAGES.join(', ')}` });
    }

    const { data: worker, error } = await supabase
      .from('workers')
      .update(updates)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) throw error;

    return res.json({ success: true, worker: sanitize(worker) });
  } catch (err) {
    console.error('[updateWorker]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// Strip aadhaar_hash from public responses
const sanitize = (w) => {
  const { aadhaar_hash, ...rest } = w;
  return rest;
};

module.exports = { registerWorker, loginWorker, getWorker, updateWorker };
