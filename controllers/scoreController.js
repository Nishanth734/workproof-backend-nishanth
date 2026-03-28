const { createClient } = require('@supabase/supabase-js');
const { calculateWorkProofScore } = require('../utils/scoreEngine');
const { matchSchemes } = require('../utils/schemeRouter');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// POST /api/scores/calculate/:id  (id = worker_id)
const calculateScore = async (req, res) => {
  try {
    const workerId = req.params.id;
    if (req.worker.id !== workerId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    // 1. Get worker profile
    const { data: worker, error: wErr } = await supabase
      .from('workers')
      .select('*')
      .eq('id', workerId)
      .single();

    if (wErr || !worker) {
      return res.status(404).json({ success: false, error: 'Worker not found' });
    }

    // 2. Get latest UPI upload
    const { data: upload, error: uErr } = await supabase
      .from('upi_uploads')
      .select('*')
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (uErr || !upload) {
      return res.status(400).json({
        success: false,
        error: 'No UPI PDF uploaded yet. Please upload a UPI statement first.',
      });
    }

    // 3. Calculate all 5 sub-scores + AI explanations
    const scoreData = await calculateWorkProofScore(worker, upload.parsed_summary);

    // 4. Persist score
    const { data: score, error: sErr } = await supabase
      .from('scores')
      .insert({
        worker_id: workerId,
        upload_id: upload.id,
        income_regularity: scoreData.income_regularity,
        spending_discipline: scoreData.spending_discipline,
        savings_proxy: scoreData.savings_proxy,
        network_trust: scoreData.network_trust,
        reputation: scoreData.reputation,
        total_score: scoreData.total_score,
        grade: scoreData.grade,
        explanation_en: scoreData.explanations.en,
        explanation_hi: scoreData.explanations.hi,
        explanation_ta: scoreData.explanations.ta,
        explanation_te: scoreData.explanations.te,
        explanation_kn: scoreData.explanations.kn,
      })
      .select()
      .single();

    if (sErr) throw sErr;

    // 5. Match schemes and persist
    const schemes = matchSchemes(worker, scoreData.total_score);
    if (schemes.length > 0) {
      const schemeRows = schemes.map((s) => ({
        worker_id: workerId,
        score_id: score.id,
        scheme_name: s.scheme_name,
        scheme_key: s.scheme_key,
        loan_amount: s.loan_amount,
        how_to_apply: s.how_to_apply,
        eligible: true,
      }));
      await supabase.from('scheme_matches').insert(schemeRows);
    }

    return res.status(201).json({
      success: true,
      score: {
        id: score.id,
        total_score: score.total_score,
        grade: score.grade,
        sub_scores: {
          income_regularity: score.income_regularity,
          spending_discipline: score.spending_discipline,
          savings_proxy: score.savings_proxy,
          network_trust: score.network_trust,
          reputation: score.reputation,
        },
        explanation: score[`explanation_${worker.language || 'en'}`] || score.explanation_en,
        matched_schemes: schemes,
        created_at: score.created_at,
      },
    });
  } catch (err) {
    console.error('[scoreController.calculateScore]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// GET /api/scores/:id/latest  (id = worker_id)
const getLatestScore = async (req, res) => {
  try {
    const workerId = req.params.id;
    if (req.worker.id !== workerId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const { data: worker } = await supabase
      .from('workers')
      .select('language')
      .eq('id', workerId)
      .single();

    const lang = worker?.language || 'en';

    const { data: score, error } = await supabase
      .from('scores')
      .select('*')
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!score) {
      return res.status(404).json({ success: false, error: 'No score found. Run /api/scores/calculate/:id first.' });
    }

    const { data: schemes } = await supabase
      .from('scheme_matches')
      .select('*')
      .eq('score_id', score.id);

    return res.json({
      success: true,
      score: {
        id: score.id,
        total_score: score.total_score,
        grade: score.grade,
        sub_scores: {
          income_regularity: score.income_regularity,
          spending_discipline: score.spending_discipline,
          savings_proxy: score.savings_proxy,
          network_trust: score.network_trust,
          reputation: score.reputation,
        },
        explanation: score[`explanation_${lang}`] || score.explanation_en,
        matched_schemes: schemes || [],
        created_at: score.created_at,
      },
    });
  } catch (err) {
    console.error('[scoreController.getLatestScore]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

module.exports = { calculateScore, getLatestScore };
