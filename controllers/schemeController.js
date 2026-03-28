const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// GET /api/schemes/match/:id  (id = worker_id)
const getMatchedSchemes = async (req, res) => {
  try {
    const workerId = req.params.id;
    if (req.worker.id !== workerId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    // Get latest score's scheme matches
    const { data: latestScore, error: sErr } = await supabase
      .from('scores')
      .select('id, total_score, grade')
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (sErr) throw sErr;
    if (!latestScore) {
      return res.status(404).json({
        success: false,
        error: 'No score found. Run /api/scores/calculate/:id first.',
      });
    }

    const { data: schemes, error: mErr } = await supabase
      .from('scheme_matches')
      .select('*')
      .eq('score_id', latestScore.id)
      .eq('eligible', true);

    if (mErr) throw mErr;

    return res.json({
      success: true,
      score_summary: { total_score: latestScore.total_score, grade: latestScore.grade },
      matched_schemes: schemes || [],
      total: (schemes || []).length,
    });
  } catch (err) {
    console.error('[schemeController]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

module.exports = { getMatchedSchemes };
